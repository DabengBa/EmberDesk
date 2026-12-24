import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { CanonicalChatLocator } from './canonical-chat-read-service.ts';

import crypto from 'node:crypto';
import { toSafeString } from '../object-utils.ts';

// SQLite rows and opaque payload views describe existing data, not validation.
export type ChatSessionRow = { id: string; owner_type: string; owner_id: string; source_key: string; source_path: string; source_jsonl: string; header_payload_json: string; concurrency_token: string | null; created_at_ms: number };
export type MessageView = { id?: unknown; mesid?: unknown; extra?: { id?: unknown }; name?: unknown; send_date?: unknown };
type Attachment = { blobId: string; role: string; compatibility: { path: string; fieldPath: (string | number)[] } };
export type ChatRecord = CanonicalChatLocator & { id: string; sourceKey: string; displayName: string; headerPayloadJson: string; sourceJsonl: string; sourceMtimeMs: number; sourceSizeBytes: number; createdAtMs: number; updatedAtMs: number; messages: { id: string; order: number; identityKey: string; payloadJson: string; createdAtMs: number | null; attachments: Attachment[] }[] };
export type Operation = { id: string; fingerprint: string };
export type WriteResult = { id: string; status?: string; sourceJsonl?: string; version?: string | null };
export type ReplayResult = (WriteResult & { replayed: true }) | { status: 'operation_mismatch' };
export type PersistResult = WriteResult | ReplayResult | { status: 'conflict' | 'suppressed' };
export type PersistOptions = { onPersist?: ((db: DatabaseSync, result: WriteResult) => void) | null; operation?: Operation | null };
export type Condition = { projection?: boolean; create?: boolean; version?: string };

export function hashIdentity(...parts: unknown[]) {
    const hash = crypto.createHash('sha256');
    for (const part of parts) {
        hash.update(String(part));
        hash.update('\u0000');
    }
    return hash.digest('hex');
}

export function parsePayloadObject(payload: unknown, fieldName: string): MessageView {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error(`Canonical chat ${fieldName} must be an object.`);
    }
    return payload as MessageView;
}

export function getMessageIdentityBase(message: MessageView, payloadJson: string) {
    return message.id
        ?? message.mesid
        ?? message?.extra?.id
        ?? hashIdentity(message.name ?? '', message.send_date ?? '', payloadJson);
}

export function listStringLeaves(value: unknown, fieldPath: (string | number)[] = []): { value: string; fieldPath: (string | number)[] }[] {
    if (typeof value === 'string') {
        return [{ value, fieldPath }];
    }
    if (Array.isArray(value)) {
        return value.flatMap((entry, index) => listStringLeaves(entry, [...fieldPath, index]));
    }
    if (!value || typeof value !== 'object') {
        return [];
    }
    return Object.entries(value).flatMap(([key, entry]) => listStringLeaves(entry, [...fieldPath, key]));
}

export function getManagedMediaByCompatibilityPath(db: DatabaseSync): Map<string, string> {
    try {
        return new Map(db.prepare(`
            SELECT compatibility_path, blob_id
            FROM media_references
            WHERE deleted_at_ms IS NULL
        `).all().map(row => [row.compatibility_path as string, row.blob_id as string]));
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: media_references')) {
            return new Map();
        }
        throw error;
    }
}

export function getSessionBySourceKey(db: DatabaseSync, { ownerType, ownerId, sourceKey }: Pick<ChatRecord, 'ownerType' | 'ownerId' | 'sourceKey'>): ChatSessionRow | null {
    return db.prepare(`
        SELECT *
        FROM chat_sessions
        WHERE owner_type = ? AND owner_id = ? AND source_key = ?
    `).get(ownerType, ownerId, sourceKey) as ChatSessionRow | undefined ?? null;
}

function getGroupSessionBySourceJsonl(db: DatabaseSync, { sourceJsonl }: Pick<ChatRecord, 'sourceJsonl'>): ChatSessionRow | null {
    const matches = db.prepare(`
        SELECT *
        FROM chat_sessions
        WHERE owner_type = 'group' AND source_jsonl = ?
    `).all(sourceJsonl);
    return matches.length === 1 ? matches[0] as ChatSessionRow : null;
}

export function getCanonicalChatSession(db: DatabaseSync, { ownerType, ownerId, sourcePath }: CanonicalChatLocator): ChatSessionRow | null {
    return db.prepare(`
        SELECT *
        FROM chat_sessions
        WHERE owner_type = ? AND owner_id = ? AND source_path = ?
    `).get(ownerType, ownerId, sourcePath) as ChatSessionRow | undefined ?? null;
}

export function getExistingSession(db: DatabaseSync, record: ChatRecord) {
    return getSessionBySourceKey(db, record)
        ?? getCanonicalChatSession(db, record)
        ?? (record.ownerType === 'group' ? getGroupSessionBySourceJsonl(db, record) : null);
}

export function listCanonicalChatSessions(db: DatabaseSync) {
    return db.prepare('SELECT * FROM chat_sessions ORDER BY owner_type ASC, owner_id ASC, source_path ASC').all();
}

/**
 * Derives character chat stats from canonical sessions. Source of truth once
 * chats projection is 'off' and no JSONL files are written.
 */
export function calculateCanonicalCharacterChatStats(db: DatabaseSync, ownerId: string) {
    const row = db.prepare(`
        SELECT COUNT(*) AS chat_count,
            COALESCE(SUM(source_size_bytes), 0) AS chat_size_bytes,
            COALESCE(MAX(source_mtime_ms), 0) AS date_last_chat_ms
        FROM chat_sessions
        WHERE owner_type = 'character' AND owner_id = ?
    `).get(String(ownerId ?? ''));
    return {
        chatCount: Number(row?.chat_count ?? 0),
        chatSize: Number(row?.chat_size_bytes ?? 0),
        dateLastChat: Number(row?.date_last_chat_ms ?? 0),
    };
}

/** Updates existing active characters inside the caller's session transaction. */
export function syncCanonicalCharacterChatStats(db: DatabaseSync, locator: CanonicalChatLocator, nowMs: number) {
    if (locator.ownerType !== 'character') return;
    const stats = calculateCanonicalCharacterChatStats(db, locator.ownerId);
    db.prepare(`
        INSERT INTO character_chat_stats (
            character_id, chat_count, chat_size_bytes, date_last_chat_ms, stats_updated_at_ms
        )
        SELECT id, ?, ?, ?, ? FROM characters
        WHERE avatar_filename = ? AND deleted_at_ms IS NULL
        ON CONFLICT(character_id) DO UPDATE SET
            chat_count = excluded.chat_count,
            chat_size_bytes = excluded.chat_size_bytes,
            date_last_chat_ms = excluded.date_last_chat_ms,
            stats_updated_at_ms = excluded.stats_updated_at_ms
    `).run(stats.chatCount, stats.chatSize, stats.dateLastChat, nowMs, `${locator.ownerId}.png`);
}

export function serializeCanonicalChatSession(db: DatabaseSync, sessionId: SQLInputValue) {
    const session = db.prepare('SELECT source_jsonl FROM chat_sessions WHERE id = ?').get(sessionId);
    return session?.source_jsonl ?? null;
}

export function getExistingMessageIds(db: DatabaseSync, sessionId: string) {
    return new Map(db.prepare(`
        SELECT id, identity_key
        FROM chat_messages
        WHERE session_id = ?
    `).all(sessionId).map(message => [message.identity_key as string, message.id as string]));
}

function getAttachmentSnapshot(db: DatabaseSync, sessionId: string) {
    return db.prepare(`
        SELECT message.identity_key, reference.blob_id, reference.role, reference.compatibility_json
        FROM chat_attachment_refs AS reference
        JOIN chat_messages AS message ON message.id = reference.message_id
        WHERE message.session_id = ?
        ORDER BY message.identity_key ASC, reference.blob_id ASC, reference.role ASC, reference.compatibility_json ASC
    `).all(sessionId);
}

function getExpectedAttachmentSnapshot(record: ChatRecord) {
    return record.messages.flatMap(message => message.attachments.map(attachment => ({
        identity_key: message.identityKey,
        blob_id: attachment.blobId,
        role: attachment.role,
        compatibility_json: JSON.stringify(attachment.compatibility),
    }))).sort((left, right) => (
        left.identity_key.localeCompare(right.identity_key)
        || left.blob_id.localeCompare(right.blob_id)
        || left.role.localeCompare(right.role)
        || left.compatibility_json.localeCompare(right.compatibility_json)
    ));
}

export function hasMatchingAttachmentSnapshot(db: DatabaseSync, sessionId: string, record: ChatRecord) {
    return JSON.stringify(getAttachmentSnapshot(db, sessionId))
        === JSON.stringify(getExpectedAttachmentSnapshot(record));
}

export function requireChatVersion(version: unknown): asserts version is string {
    if (typeof version !== 'string' || version.length === 0) {
        throw new TypeError('Canonical chat version must be a non-empty string.');
    }
}

export function hasCanonicalChatProjectionTombstone(db: DatabaseSync, { ownerType, ownerId, sourcePath }: CanonicalChatLocator) {
    return Boolean(db.prepare(`
        SELECT 1 FROM chat_projection_tombstones
        WHERE owner_type = ? AND owner_id = ? AND source_path = ?
    `).get(ownerType, ownerId, sourcePath));
}

export function getCanonicalChatOperation(db: DatabaseSync, operation: Operation): ReplayResult | null {
    const row = db.prepare('SELECT fingerprint, result_json FROM chat_operation_results WHERE operation_id = ?').get(operation.id);
    if (!row) return null;
    if (row.fingerprint !== operation.fingerprint) return { status: 'operation_mismatch' };
    // The operation table contains results previously serialized by this module.
    return { ...JSON.parse(row.result_json as string) as WriteResult, replayed: true };
}

export function recordCanonicalChatOperation(db: DatabaseSync, operation: Operation | null, result: WriteResult) {
    if (operation) db.prepare('INSERT INTO chat_operation_results (operation_id, fingerprint, result_json) VALUES (?, ?, ?)')
        .run(operation.id, operation.fingerprint, JSON.stringify(result));
}

export function getCanonicalChatMessagePayloads(db: DatabaseSync, sessionId: string) {
    return db.prepare(`
        SELECT id, message_order, payload_json
        FROM chat_messages
        WHERE session_id = ?
        ORDER BY message_order ASC
    `).all(sessionId).map(row => ({
        id: row.id,
        order: Number(row.message_order),
        payloadJson: String(row.payload_json),
    }));
}

const PROJECTION_REPAIR_COLUMNS = `repair_key,
            session_id,
            owner_type,
            owner_id,
            source_path,
            operation,
            reason,
            details_json,
            created_at_ms,
            updated_at_ms,
            last_attempt_at_ms,
            resolved_at_ms`;

export function recordCanonicalChatProjectionRepair(db: DatabaseSync, {
    repairKey,
    sessionId = null,
    locator,
    operation,
    reason,
    details = {},
    nowMs = Date.now(),
}: { repairKey: string; sessionId?: SQLInputValue; locator: CanonicalChatLocator; operation: string; reason: string; details?: unknown; nowMs?: number }) {
    db.prepare(`
        INSERT INTO chat_projection_repairs (
            ${PROJECTION_REPAIR_COLUMNS}
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
        ON CONFLICT(repair_key) DO UPDATE SET
            session_id = excluded.session_id,
            owner_type = excluded.owner_type,
            owner_id = excluded.owner_id,
            source_path = excluded.source_path,
            operation = excluded.operation,
            reason = excluded.reason,
            details_json = excluded.details_json,
            updated_at_ms = excluded.updated_at_ms,
            resolved_at_ms = NULL
    `).run(
        repairKey,
        sessionId,
        locator.ownerType,
        locator.ownerId,
        locator.sourcePath,
        operation,
        reason,
        JSON.stringify(details),
        Number(nowMs),
        Number(nowMs),
    );
}

export function listOpenCanonicalChatProjectionRepairs(db: DatabaseSync) {
    try {
        return db.prepare(`
            SELECT
                ${PROJECTION_REPAIR_COLUMNS}
            FROM chat_projection_repairs
            WHERE resolved_at_ms IS NULL
            ORDER BY created_at_ms ASC, repair_key ASC
        `).all().map(row => {
            let details = {};
            try {
                details = JSON.parse(String(row.details_json ?? '{}'));
            } catch {
                details = {};
            }
            return {
                repairKey: String(row.repair_key),
                sessionId: row.session_id == null ? null : String(row.session_id),
                ownerType: String(row.owner_type),
                ownerId: String(row.owner_id),
                sourcePath: String(row.source_path),
                operation: String(row.operation),
                reason: String(row.reason),
                details,
                createdAtMs: Number(row.created_at_ms),
                updatedAtMs: Number(row.updated_at_ms),
                lastAttemptAtMs: row.last_attempt_at_ms == null ? null : Number(row.last_attempt_at_ms),
                resolvedAtMs: row.resolved_at_ms == null ? null : Number(row.resolved_at_ms),
            };
        });
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: chat_projection_repairs')) {
            return [];
        }
        throw error;
    }
}

export function resolveCanonicalChatProjectionRepair(db: DatabaseSync, {
    repairKey,
    resolvedAtMs = Date.now(),
}: { repairKey: string; resolvedAtMs?: number }) {
    return db.prepare(`
        UPDATE chat_projection_repairs
        SET resolved_at_ms = ?,
            updated_at_ms = ?,
            last_attempt_at_ms = ?
        WHERE repair_key = ?
            AND resolved_at_ms IS NULL
    `).run(
        Number(resolvedAtMs),
        Number(resolvedAtMs),
        Number(resolvedAtMs),
        repairKey,
    );
}
