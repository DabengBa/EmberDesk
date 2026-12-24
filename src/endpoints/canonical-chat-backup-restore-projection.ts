import type { DatabaseSync } from 'node:sqlite';
import type { CanonicalChatSessionRowSnapshot } from './canonical-chat-backup-restore-types.ts';

import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { sync as writeFileAtomicSync } from 'write-file-atomic';

import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import type { CanonicalChatLocator } from './canonical-chat-read-service.ts';
import { recordCanonicalChatProjectionRepair, resolveCanonicalChatProjectionRepair } from './canonical-chat-store.ts';
import { resolveCanonicalChatProjectionPath } from './canonical-chat-projection-path.ts';
import { recordImportLedgerEntry, removeImportLedgerEntry } from '../canonical-import-ledger.ts';

import type { BackupView, Directories, ChatRecord, ErrorView } from './canonical-chat-backup-restore-validation.ts';
import { toSafeString } from '../object-utils.ts';

function recordRestoreProjectionFailure(db: DatabaseSync, {
    record,
    restoreId,
    operation,
    error,
    nowMs,
}: { record: CanonicalChatLocator & { id: string }; restoreId: string; operation: string; error: unknown; nowMs: number }) {
    recordCanonicalChatProjectionRepair(db, {
        repairKey: restoreProjectionRepairKey(restoreId, record, operation),
        sessionId: operation === 'delete' ? null : record.id,
        locator: {
            ownerType: record.ownerType,
            ownerId: record.ownerId,
            sourcePath: record.sourcePath,
        },
        operation,
        reason: 'restore_projection_failed',
        details: {
            message: toSafeString((error as ErrorView)?.message ?? error ?? ''),
        },
        nowMs,
    });
}

function restoreProjectionRepairKey(restoreId: string, record: CanonicalChatLocator, operation: string) {
    const deletePrefix = operation === 'delete' ? 'delete:' : '';
    return `chat-restore:${restoreId}:${deletePrefix}${record.ownerType}:${record.ownerId}:${encodeURIComponent(record.sourcePath)}`;
}

function resolveProjectionRepair(db: DatabaseSync, restoreId: string, record: CanonicalChatLocator, operation: string, nowMs: number) {
    return resolveCanonicalChatProjectionRepair(db, {
        repairKey: restoreProjectionRepairKey(restoreId, record, operation),
        resolvedAtMs: nowMs,
    });
}

export function projectRestoredSessions(db: DatabaseSync, {
    directories,
    previousSessions,
    stagedRecords,
    restoreId,
    nowMs,
}: { directories: Directories; previousSessions: CanonicalChatSessionRowSnapshot[]; stagedRecords: ChatRecord[]; restoreId: string; nowMs: number }) {
    const restoredPaths = new Set(stagedRecords.map(record => `${record.ownerType}\0${record.ownerId}\0${record.sourcePath}`));
    const failures = [];

    for (const record of stagedRecords) {
        try {
            withCanonicalTransaction(db, txn => {
                const current = txn.prepare(`SELECT source_jsonl FROM chat_sessions
                    WHERE owner_type = ? AND owner_id = ? AND source_path = ?`)
                    .get(record.ownerType, record.ownerId, record.sourcePath);
                if (!current) throw new Error('restore_projection_authority_missing');
                const targetPath = resolveCanonicalChatProjectionPath({
                    directories,
                    ownerType: record.ownerType,
                    ownerId: record.ownerId,
                    sourcePath: record.sourcePath,
                });
                fs.mkdirSync(path.dirname(targetPath), { recursive: true });
                writeFileAtomicSync(targetPath, current.source_jsonl as string, 'utf8');
                recordImportLedgerEntry(txn, {
                    sliceKey: 'chats',
                    sourcePath: record.sourcePath,
                    contentHash: crypto.createHash('sha256').update(current.source_jsonl as string).digest('hex'),
                    origin: 'projection',
                    nowMs,
                });
                resolveProjectionRepair(txn, restoreId, record, 'restore', nowMs);
            });
        } catch (error) {
            failures.push({ operation: 'restore', sourcePath: record.sourcePath });
            recordRestoreProjectionFailure(db, { record, restoreId, operation: 'restore', error, nowMs });
        }
    }

    for (const session of previousSessions) {
        const identity = `${String(session.owner_type)}\0${String(session.owner_id)}\0${String(session.source_path)}`;
        if (restoredPaths.has(identity)) {
            continue;
        }
        const record = {
            id: String(session.id),
            ownerType: String(session.owner_type) as CanonicalChatLocator['ownerType'],
            ownerId: String(session.owner_id),
            sourcePath: String(session.source_path),
        };
        try {
            withCanonicalTransaction(db, txn => {
                const current = txn.prepare(`SELECT 1 FROM chat_sessions
                    WHERE owner_type = ? AND owner_id = ? AND source_path = ?`)
                    .get(record.ownerType, record.ownerId, record.sourcePath);
                if (current) {
                    resolveProjectionRepair(txn, restoreId, record, 'delete', nowMs);
                    return;
                }
                const targetPath = resolveCanonicalChatProjectionPath({
                    directories,
                    ownerType: record.ownerType,
                    ownerId: record.ownerId,
                    sourcePath: record.sourcePath,
                });
                fs.rmSync(targetPath, { force: true });
                removeImportLedgerEntry(txn, { sliceKey: 'chats', sourcePath: record.sourcePath });
                resolveProjectionRepair(txn, restoreId, record, 'delete', nowMs);
            });
        } catch (error) {
            failures.push({ operation: 'delete', sourcePath: record.sourcePath });
            recordRestoreProjectionFailure(db, { record, restoreId, operation: 'delete', error, nowMs });
        }
    }
    return failures;
}

export function restoreProjectionRepairs(db: DatabaseSync, repairs: BackupView['projectionRepairs'], nowMs: number) {
    for (const repair of repairs ?? []) {
        recordCanonicalChatProjectionRepair(db, {
            repairKey: String(repair.repairKey),
            sessionId: repair.sessionId == null ? null : toSafeString(repair.sessionId),
            locator: {
                ownerType: String(repair.ownerType) as CanonicalChatLocator['ownerType'],
                ownerId: String(repair.ownerId),
                sourcePath: String(repair.sourcePath),
            },
            operation: String(repair.operation),
            reason: String(repair.reason),
            details: repair.details ?? {},
            nowMs,
        });
    }
}

export function insertStagedChatRecord(db: DatabaseSync, record: ChatRecord) {
    db.prepare(`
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
        record.id,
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

    const insertMessage = db.prepare(`
        INSERT INTO chat_messages (
            id,
            session_id,
            message_order,
            identity_key,
            payload_json,
            created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertAttachment = db.prepare(`
        INSERT INTO chat_attachment_refs (message_id, blob_id, role, compatibility_json)
        VALUES (?, ?, ?, ?)
    `);

    for (const message of record.messages) {
        insertMessage.run(
            message.id,
            record.id,
            message.order,
            message.identityKey,
            message.payloadJson,
            message.createdAtMs,
        );
        for (const attachment of message.attachments) {
            insertAttachment.run(
                message.id,
                attachment.blobId,
                attachment.role,
                JSON.stringify(attachment.compatibility),
            );
        }
    }
}
