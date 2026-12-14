import type { DatabaseSync } from 'node:sqlite';
import type { CanonicalChatLocator } from './canonical-chat-read-service.ts';

import crypto from 'node:crypto';
import path from 'node:path';

import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import { ChatGenerationBusyError, assertNoActiveChatGenerations, isChatGenerationActive } from '../server-generation-lock.ts';
import type {
    ChatRecord,
    ChatSessionRow,
    Condition,
    PersistOptions,
    PersistResult,
    ReplayResult,
    WriteResult,
} from './canonical-chat-store-core.ts';
import {
    getCanonicalChatOperation,
    getCanonicalChatSession,
    getExistingMessageIds,
    getExistingSession,
    getSessionBySourceKey,
    hasCanonicalChatProjectionTombstone,
    hasMatchingAttachmentSnapshot,
    hashIdentity,
    recordCanonicalChatOperation,
    requireChatVersion,
} from './canonical-chat-store-core.ts';

/** Writes canonical session rows and their message/attachment graph. */
export function persistCanonicalChatSession(db: DatabaseSync, record: ChatRecord, { onPersist = null, condition = null, operation = null }: PersistOptions & { condition?: Condition | null } = {}): PersistResult {
    return withCanonicalTransaction(db, txn => persistCanonicalChatSessionInTransaction(txn, record, { onPersist, condition, operation }));
}

export function upsertCanonicalChatSession(db: DatabaseSync, record: ChatRecord, { onPersist = null }: PersistOptions = {}): PersistResult {
    return persistCanonicalChatSession(db, record, { onPersist });
}

/** Passive projection import must never recreate a deleted or moved session. */
export function importCanonicalChatProjection(db: DatabaseSync, record: ChatRecord): PersistResult {
    return persistCanonicalChatSession(db, record, { condition: { projection: true } });
}

/** Create only if no matching session exists. Does not expose an HTTP API. */
export function createCanonicalChatSession(db: DatabaseSync, record: ChatRecord, { onPersist = null, operation = null }: PersistOptions = {}): PersistResult {
    return persistCanonicalChatSession(db, record, { onPersist, operation, condition: { create: true } });
}

/** Compare the version at the exact locator and write in one SQLite transaction. */
export function saveCanonicalChatSessionIfCurrent(db: DatabaseSync, record: ChatRecord, version: unknown, { onPersist = null, operation = null }: PersistOptions = {}): PersistResult {
    requireChatVersion(version);
    return persistCanonicalChatSession(db, record, { onPersist, operation, condition: { version } });
}

function resolveCreateIdentity(txnDb: DatabaseSync, record: ChatRecord) {
    // A moved session may still own the old path-derived identity.
    if (getSessionBySourceKey(txnDb, record) || txnDb.prepare('SELECT 1 FROM chat_sessions WHERE id = ?').get(record.id)) {
        const sourceKey = crypto.randomBytes(32).toString('hex');
        return {
            ...record,
            sourceKey,
            id: `chat-session-${sourceKey}`,
            messages: record.messages.map(message => ({
                ...message,
                id: `chat-message-${hashIdentity(sourceKey, message.identityKey)}`,
            })),
        };
    }
    return record;
}

function writeCanonicalSessionRow(txnDb: DatabaseSync, record: ChatRecord, id: string, existing: ChatSessionRow | null) {
    if (existing) {
        txnDb.prepare(`
            UPDATE chat_sessions
            SET
                source_key = ?,
                owner_id = ?,
                source_path = ?,
                display_name = ?,
                header_payload_json = ?,
                source_jsonl = ?,
                source_mtime_ms = ?,
                source_size_bytes = ?,
                updated_at_ms = ?
            WHERE id = ?
        `).run(
            record.sourceKey,
            record.ownerId,
            record.sourcePath,
            record.displayName,
            record.headerPayloadJson,
            record.sourceJsonl,
            record.sourceMtimeMs,
            record.sourceSizeBytes,
            record.updatedAtMs,
            id,
        );
    } else {
        txnDb.prepare(`
            INSERT INTO chat_sessions (
                id,
                owner_type,
                owner_id,
                source_key,
                source_path,
                display_name,
                header_payload_json,
                source_jsonl,
                source_mtime_ms,
                source_size_bytes,
                created_at_ms,
                updated_at_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            id,
            record.ownerType,
            record.ownerId,
            record.sourceKey,
            record.sourcePath,
            record.displayName,
            record.headerPayloadJson,
            record.sourceJsonl,
            record.sourceMtimeMs,
            record.sourceSizeBytes,
            record.createdAtMs,
            record.updatedAtMs,
        );
    }
}

function writeCanonicalSessionMessages(txnDb: DatabaseSync, record: ChatRecord, id: string, existingMessageIds: Map<string, string>) {
    txnDb.prepare('DELETE FROM chat_messages WHERE session_id = ?').run(id);
    const insertMessage = txnDb.prepare(`
        INSERT INTO chat_messages (
            id,
            session_id,
            message_order,
            identity_key,
            payload_json,
            created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertAttachment = txnDb.prepare(`
        INSERT INTO chat_attachment_refs (message_id, blob_id, role, compatibility_json)
        VALUES (?, ?, ?, ?)
    `);
    for (const message of record.messages) {
        const messageId = existingMessageIds.get(message.identityKey) ?? message.id;
        insertMessage.run(
            messageId,
            id,
            message.order,
            message.identityKey,
            message.payloadJson,
            message.createdAtMs,
        );
        for (const attachment of message.attachments) {
            insertAttachment.run(
                messageId,
                attachment.blobId,
                attachment.role,
                JSON.stringify(attachment.compatibility),
            );
        }
    }
}

/** Reuse session persistence when the caller owns the enclosing chat transaction. */
export function persistCanonicalChatSessionInTransaction(txnDb: DatabaseSync, record: ChatRecord, { onPersist = null, condition = null, operation = null }: PersistOptions & { condition?: Condition | null } = {}): PersistResult {
    const replay = operation && getCanonicalChatOperation(txnDb, operation);
    if (replay) return replay;
    if (condition?.projection && hasCanonicalChatProjectionTombstone(txnDb, record)) {
        return { status: 'suppressed' };
    }
    let existing = getExistingSession(txnDb, record) as ChatSessionRow | null;
    if (condition?.create && !getCanonicalChatSession(txnDb, record)) {
        record = resolveCreateIdentity(txnDb, record);
        existing = null;
    }
    if (condition && !condition.projection) {
        const atLocator = getCanonicalChatSession(txnDb, record);
        if (condition.create
            ? Boolean(existing || atLocator)
            : !atLocator || existing?.id !== atLocator.id || atLocator.concurrency_token !== condition.version) {
            return { status: 'conflict' };
        }
    }
    if (existing && isChatGenerationActive(txnDb, existing.id)) {
        if (condition?.projection) return { status: 'suppressed' };
        throw new ChatGenerationBusyError();
    }
    const sourceUnchanged = existing?.source_jsonl === record.sourceJsonl;
    const attachmentSnapshotMatches = existing
        ? hasMatchingAttachmentSnapshot(txnDb, existing.id, record)
        : false;
    const id = existing?.id ?? record.id;
    // A matching source JSONL implies an existing row: the record value is a string.
    if (sourceUnchanged && (existing as ChatSessionRow).source_path === record.sourcePath && attachmentSnapshotMatches) {
        const result: WriteResult = { id, status: 'unchanged' };
        if (condition && !condition.projection) result.version = (existing as ChatSessionRow).concurrency_token;
        onPersist?.(txnDb, result);
        recordCanonicalChatOperation(txnDb, operation, result);
        return result;
    }
    const existingMessageIds = existing ? getExistingMessageIds(txnDb, id) : new Map<string, string>();
    writeCanonicalSessionRow(txnDb, record, id, existing);
    if (sourceUnchanged && attachmentSnapshotMatches) {
        const result: WriteResult = { id, status: existing ? 'updated' : 'imported' };
        // This transaction has just inserted or updated the row at this locator.
        if (condition && !condition.projection) result.version = (getCanonicalChatSession(txnDb, record) as ChatSessionRow).concurrency_token;
        onPersist?.(txnDb, result);
        recordCanonicalChatOperation(txnDb, operation, result);
        return result;
    }
    writeCanonicalSessionMessages(txnDb, record, id, existingMessageIds);
    const result: WriteResult = { id, status: existing ? 'updated' : 'imported' };
    if (condition && !condition.projection) result.version = (getCanonicalChatSession(txnDb, record) as ChatSessionRow).concurrency_token;
    onPersist?.(txnDb, result);
    recordCanonicalChatOperation(txnDb, operation, result);
    return result;
}

export function renameCanonicalChatSession(db: DatabaseSync, {
    locator,
    nextLocator,
    nowMs = Date.now(),
    onPersist = null,
    version = null,
    operation = null,
}: PersistOptions & { locator: CanonicalChatLocator; nextLocator: CanonicalChatLocator; nowMs?: number; version?: string | null }): WriteResult | ReplayResult | { status: 'conflict' } | null {
    return withCanonicalTransaction(db, (txnDb: DatabaseSync) => {
        const replay = operation && getCanonicalChatOperation(txnDb, operation);
        if (replay) return replay;
        const session = getCanonicalChatSession(txnDb, locator);
        if (version !== null && (!session || session.concurrency_token !== version)) return { status: 'conflict' };
        if (!session) return null;
        if (isChatGenerationActive(txnDb, session.id)) throw new ChatGenerationBusyError();
        if (getCanonicalChatSession(txnDb, nextLocator)) {
            if (version !== null) return { status: 'conflict' };
            throw new Error('Canonical chat rename destination already exists.');
        }
        txnDb.prepare(`
            UPDATE chat_sessions
            SET
                owner_id = ?,
                source_path = ?,
                display_name = ?,
                updated_at_ms = ?
            WHERE id = ?
        `).run(
            nextLocator.ownerId,
            nextLocator.sourcePath,
            path.posix.parse(String(nextLocator.sourcePath)).name,
            Number(nowMs),
            session.id,
        );
        const result: WriteResult = { id: session.id, sourceJsonl: session.source_jsonl };
        if (version !== null) result.version = (getCanonicalChatSession(txnDb, nextLocator) as ChatSessionRow).concurrency_token;
        onPersist?.(txnDb, result);
        recordCanonicalChatOperation(txnDb, operation, result);
        return result;
    });
}

function removeCanonicalChatSession(db: DatabaseSync, locator: CanonicalChatLocator, { onPersist = null, version = null, operation = null }: PersistOptions & { version?: string | null } = {}): WriteResult | ReplayResult | { status: 'conflict' } | null {
    return withCanonicalTransaction(db, (txnDb: DatabaseSync) => {
        const replay = operation && getCanonicalChatOperation(txnDb, operation);
        if (replay) return replay;
        const session = getCanonicalChatSession(txnDb, locator);
        if (version !== null && (!session || session.concurrency_token !== version)) {
            return { status: 'conflict' };
        }
        if (!session) return null;
        if (isChatGenerationActive(txnDb, session.id)) throw new ChatGenerationBusyError();
        txnDb.prepare('DELETE FROM chat_sessions WHERE id = ?').run(session.id);
        const result: WriteResult = { id: session.id, sourceJsonl: session.source_jsonl };
        if (version !== null) result.status = 'deleted';
        onPersist?.(txnDb, result);
        recordCanonicalChatOperation(txnDb, operation, result);
        return result;
    });
}

export function deleteCanonicalChatSession(db: DatabaseSync, locator: CanonicalChatLocator, { onPersist = null }: PersistOptions = {}): WriteResult | ReplayResult | { status: 'conflict' } | null {
    return removeCanonicalChatSession(db, locator, { onPersist });
}

/** Compare the version at the exact locator and delete in one SQLite transaction. */
export function deleteCanonicalChatSessionIfCurrent(db: DatabaseSync, locator: CanonicalChatLocator, version: unknown, { onPersist = null, operation = null }: PersistOptions = {}): WriteResult | ReplayResult | { status: 'conflict' } | null {
    requireChatVersion(version);
    return removeCanonicalChatSession(db, locator, { onPersist, version, operation });
}

/**
 * Moves every canonical chat session owned by one character to a new owner.
 * Mirrors the legacy `chats/<old>/ → chats/<new>/` directory copy on rename.
 * Runs inside the caller's transaction.
 * @param {import('better-sqlite3').Database} db Canonical database (txn handle)
 * @param {object} options Options
 * @param {string} options.oldOwnerId Previous character internal name
 * @param {string} options.newOwnerId New character internal name
 * @param {number} options.nowMs Update timestamp
 * @returns {number} Number of retargeted sessions
 */
export function retargetCanonicalChatSessionsOwner(db: DatabaseSync, { oldOwnerId, newOwnerId, nowMs = Date.now() }: { oldOwnerId: string; newOwnerId: string; nowMs?: number }) {
    assertNoActiveChatGenerations(db, oldOwnerId);
    const sessions = db.prepare(`
        SELECT id, source_path
        FROM chat_sessions
        WHERE owner_type = 'character' AND owner_id = ?
    `).all(String(oldOwnerId ?? ''));
    if (sessions.length === 0) {
        return 0;
    }
    const oldPrefix = `chats/${oldOwnerId}/`;
    const newPrefix = `chats/${newOwnerId}/`;
    const update = db.prepare(`
        UPDATE chat_sessions
        SET owner_id = ?, source_path = ?, updated_at_ms = ?
        WHERE id = ?
    `);
    for (const session of sessions) {
        const sourcePath = String(session.source_path ?? '');
        const nextSourcePath = sourcePath.startsWith(oldPrefix)
            ? newPrefix + sourcePath.slice(oldPrefix.length)
            : sourcePath;
        update.run(String(newOwnerId), nextSourcePath, Number(nowMs), session.id);
    }
    return sessions.length;
}

/**
 * Deletes every canonical chat session owned by one character (messages
 * cascade). Runs inside the caller's transaction.
 * @param {import('better-sqlite3').Database} db Canonical database (txn handle)
 * @param {string} ownerId Character internal name
 * @returns {number} Number of deleted sessions
 */
export function deleteCanonicalChatSessionsForOwner(db: DatabaseSync, ownerId: string) {
    assertNoActiveChatGenerations(db, ownerId);
    return Number(db.prepare(`
        DELETE FROM chat_sessions
        WHERE owner_type = 'character' AND owner_id = ?
    `).run(String(ownerId ?? '')).changes ?? 0);
}
