import type { DatabaseSync } from 'node:sqlite';
import type { CanonicalChatLocator } from './canonical-chat-read-service.ts';

import crypto from 'node:crypto';

import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import { assertNoActiveChatGenerations, ChatGenerationBusyError } from '../server-generation-lock.ts';
import { getCanonicalMigrationStatus } from '../canonical-sqlite-migrations.ts';
import { invalidateCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { auditCanonicalChatShadowImport } from '../canonical-chat-shadow-import.ts';
import { listCanonicalChatSessions, listOpenCanonicalChatProjectionRepairs, recordCanonicalChatProjectionRepair, serializeCanonicalChatSession } from './canonical-chat-store.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';

import { CANONICAL_CHAT_ATTACHMENT_MANIFEST_VERSION, CANONICAL_CHAT_BACKUP_MANIFEST_VERSION, RESTORE_ID_PATTERN } from './canonical-chat-backup-restore-types.ts';
/** @public Re-exported by the compatibility service. */
export { CANONICAL_CHAT_ATTACHMENT_MANIFEST_VERSION, CANONICAL_CHAT_BACKUP_MANIFEST_VERSION } from './canonical-chat-backup-restore-types.ts';
import { listAttachmentManifestEntries, stageBackupSessions, validateAttachmentManifest, validateBackupShape } from './canonical-chat-backup-restore-validation.ts';
import { ensureRestoreJournalTable, writeRestoreStatus } from './canonical-chat-backup-restore-journal.ts';
import { insertStagedChatRecord, projectRestoredSessions, restoreProjectionRepairs } from './canonical-chat-backup-restore-projection.ts';
import type { BackupView, Directories, ErrorView } from './canonical-chat-backup-restore-validation.ts';
import type { CanonicalChatSessionRowSnapshot } from './canonical-chat-backup-restore-types.ts';
import { toSafeString } from '../object-utils.ts';

export function getCanonicalChatRestoreVersion(db: DatabaseSync) {
    const rows = db.prepare('SELECT owner_type, owner_id, source_path, concurrency_token FROM chat_sessions ORDER BY owner_type, owner_id, source_path').all();
    return crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}

function createBackupSessionRows(db: DatabaseSync) {
    return listCanonicalChatSessions(db).map(session => ({
        ownerType: String(session.owner_type),
        ownerId: String(session.owner_id),
        sourcePath: String(session.source_path),
        sourceMtimeMs: Number(session.source_mtime_ms),
        jsonl: serializeCanonicalChatSession(db, String(session.id)),
    }));
}

function getCanonicalChatDatabaseRevision(db: DatabaseSync) {
    const row = db.prepare(`
        SELECT
            COUNT(*) AS session_count,
            COALESCE(MAX(updated_at_ms), 0) AS max_updated_at_ms
        FROM chat_sessions
    `).get();
    return {
        sessionCount: Number(row?.session_count ?? 0),
        maxUpdatedAtMs: Number(row?.max_updated_at_ms ?? 0),
        version: getCanonicalChatRestoreVersion(db),
    };
}

function missingRestoreStatus(restoreId: string | null | undefined) {
    return {
        ...(restoreId == null ? {} : { restoreId: String(restoreId) }),
        status: 'none',
        reasonCode: null,
        details: {},
        commitState: 'unknown',
        updatedAtMs: null,
        finishedAtMs: null,
    };
}

export function createCanonicalChatBackup({
    db,
    createdAtMs = Date.now(),
}: { db: DatabaseSync; createdAtMs?: number }) {
    db.exec('SAVEPOINT canonical_chat_backup');
    try {
        const projectionRepairs = listOpenCanonicalChatProjectionRepairs(db);
        const attachmentEntries = listAttachmentManifestEntries(db);
        const backup = {
            manifestVersion: CANONICAL_CHAT_BACKUP_MANIFEST_VERSION,
            createdAtMs: Number(createdAtMs),
            schemaVersion: getCanonicalMigrationStatus(db).currentVersion,
            databaseRevision: getCanonicalChatDatabaseRevision(db),
            projectionState: {
                openRepairCount: projectionRepairs.length,
                repairKeys: projectionRepairs.map(repair => repair.repairKey),
            },
            attachmentManifest: {
                version: CANONICAL_CHAT_ATTACHMENT_MANIFEST_VERSION,
                entries: attachmentEntries,
            },
            sessions: createBackupSessionRows(db),
            projectionRepairs,
            tombstones: db.prepare('SELECT owner_type, owner_id, source_path FROM chat_projection_tombstones ORDER BY owner_type, owner_id, source_path').all(),
            operationResults: db.prepare('SELECT operation_id, fingerprint, result_json FROM chat_operation_results ORDER BY operation_id').all(),
        };
        db.exec('RELEASE canonical_chat_backup');
        return backup;
    } catch (error) {
        db.exec('ROLLBACK TO canonical_chat_backup');
        db.exec('RELEASE canonical_chat_backup');
        throw error;
    }
}

export function getCanonicalChatRestoreStatus(db: DatabaseSync, restoreId: string | null = null) {
    try {
        ensureRestoreJournalTable(db);
        const query = `
            SELECT
                restore_id,
                status,
                reason_code,
                details_json,
                updated_at_ms,
                finished_at_ms
            FROM chat_restore_operations
        `;
        const row = restoreId == null
            ? db.prepare(`${query} ORDER BY updated_at_ms DESC, restore_id DESC LIMIT 1`).get()
            : db.prepare(`${query} WHERE restore_id = ?`).get(String(restoreId));
        if (!row) {
            return missingRestoreStatus(restoreId);
        }
        let details: { commitState?: string } = {};
        try {
            details = JSON.parse(String(row.details_json ?? '{}'));
        } catch {
            details = {};
        }
        const commitState = RESTORE_ID_PATTERN.test(String(row.restore_id))
            && ['committed', 'not_committed', 'unknown'].includes(details?.commitState as string) ? details.commitState : 'unknown';
        return {
            restoreId: String(row.restore_id),
            status: String(row.status),
            reasonCode: row.reason_code == null ? null : String(row.reason_code),
            details: { ...details, commitState },
            commitState,
            updatedAtMs: Number(row.updated_at_ms),
            finishedAtMs: row.finished_at_ms == null ? null : Number(row.finished_at_ms),
        };
    } catch {
        return missingRestoreStatus(restoreId);
    }
}

export async function restoreCanonicalChatBackup({
    db,
    backup: inputBackup,
    handle,
    directories,
    nowMs = Date.now(),
    restoreId = `chat-restore-${crypto.randomUUID()}`,
    expectedVersion,
}: { db: DatabaseSync; backup: unknown; handle: string; directories: Directories; nowMs?: number; restoreId?: string; expectedVersion?: string }) {
    const backup = inputBackup as BackupView;
    if (typeof restoreId !== 'string' || !RESTORE_ID_PATTERN.test(restoreId)) {
        return { ok: false, status: 'blocked', reasonCode: 'invalid_restore_id', restoreId, commitState: 'not_committed' };
    }
    if (typeof expectedVersion !== 'string' || !/^[0-9a-f]{64}$/.test(expectedVersion)) {
        return { ok: false, status: 'blocked', reasonCode: 'restore_version_required', restoreId, commitState: 'not_committed' };
    }
    const manifestVersion = Number(backup?.manifestVersion ?? null);
    let commitState = 'not_committed';
    let claimed = false;

    function recordFailure(reasonCode: string, details: object) {
        writeRestoreStatus(db, {
            restoreId,
            manifestVersion: backup.manifestVersion,
            backupCreatedAtMs: backup.createdAtMs,
            status: 'failed',
            commitState,
            reasonCode,
            details,
            nowMs,
            finishedAtMs: nowMs,
        });
        return { ok: false, status: 'failed', reasonCode, restoreId, commitState };
    }

    try {
        const claimResult = writeRestoreStatus(db, {
            restoreId,
            manifestVersion: Number.isFinite(manifestVersion) ? manifestVersion : CANONICAL_CHAT_BACKUP_MANIFEST_VERSION,
            backupCreatedAtMs: backup?.createdAtMs ?? null,
            status: 'validating',
            commitState,
            claim: true,
            nowMs,
        });
        if (claimResult.changes === 0) {
            return { ok: false, status: 'blocked', reasonCode: 'restore_id_in_use', restoreId, commitState: 'unknown' };
        }
        claimed = true;

        const shape = validateBackupShape(backup, CANONICAL_CHAT_ATTACHMENT_MANIFEST_VERSION, CANONICAL_CHAT_BACKUP_MANIFEST_VERSION);
        if (!shape.ok) {
            writeRestoreStatus(db, {
                restoreId,
                manifestVersion: CANONICAL_CHAT_BACKUP_MANIFEST_VERSION,
                backupCreatedAtMs: backup?.createdAtMs ?? null,
                status: 'blocked',
                commitState,
                reasonCode: shape.reasonCode,
                nowMs,
                finishedAtMs: nowMs,
            });
            return { ok: false, status: 'blocked', reasonCode: shape.reasonCode, restoreId, commitState };
        }

        const attachmentValidation = validateAttachmentManifest(db, backup.attachmentManifest);
        if (!attachmentValidation.ok) {
            writeRestoreStatus(db, {
                restoreId,
                manifestVersion: backup.manifestVersion,
                backupCreatedAtMs: backup.createdAtMs,
                status: 'blocked',
                commitState,
                reasonCode: attachmentValidation.reasonCode,
                details: attachmentValidation.details ?? {},
                nowMs,
                finishedAtMs: nowMs,
            });
            return {
                ok: false,
                status: 'blocked',
                reasonCode: attachmentValidation.reasonCode,
                restoreId,
                commitState,
            };
        }

        let stagedRecords;
        try {
            stagedRecords = stageBackupSessions(db, backup, directories, nowMs);
        } catch (error) {
            writeRestoreStatus(db, {
                restoreId,
                manifestVersion: backup.manifestVersion,
                backupCreatedAtMs: backup.createdAtMs,
                status: 'blocked',
                commitState,
                reasonCode: 'invalid_backup_session',
                details: {
                    message: toSafeString((error as ErrorView)?.message ?? error ?? ''),
                },
                nowMs,
                finishedAtMs: nowMs,
            });
            return {
                ok: false,
                status: 'blocked',
                reasonCode: 'invalid_backup_session',
                restoreId,
                commitState,
            };
        }

        const previous = { sessions: undefined as CanonicalChatSessionRowSnapshot[] | undefined };
        writeRestoreStatus(db, {
            restoreId,
            manifestVersion: backup.manifestVersion,
            backupCreatedAtMs: backup.createdAtMs,
            status: 'restoring',
            commitState: 'unknown',
            nowMs,
        });
        commitState = 'unknown';
        withCanonicalTransaction(db, (txnDb: DatabaseSync) => {
            assertNoActiveChatGenerations(txnDb);
            if (getCanonicalChatRestoreVersion(txnDb) !== expectedVersion) {
                const error: Error & { code?: string } = new Error('chat_conflict');
                error.code = 'CHAT_RESTORE_CONFLICT';
                throw error;
            }
            const existingOperation = txnDb.prepare('SELECT fingerprint, result_json FROM chat_operation_results WHERE operation_id = ?');
            const insertOperation = txnDb.prepare('INSERT OR IGNORE INTO chat_operation_results (operation_id, fingerprint, result_json) VALUES (?, ?, ?)');
            for (const row of Number(backup.manifestVersion) === 2 ? backup.operationResults : []) {
                const existing = existingOperation.get(row.operation_id);
                if (existing && (existing.fingerprint !== row.fingerprint || existing.result_json !== row.result_json)) {
                    const error: Error & { code?: string } = new Error('chat_operation_conflict');
                    error.code = 'CHAT_RESTORE_OPERATION_CONFLICT';
                    throw error;
                }
                insertOperation.run(row.operation_id, row.fingerprint, row.result_json);
            }
            const insertTombstone = txnDb.prepare('INSERT OR IGNORE INTO chat_projection_tombstones (owner_type, owner_id, source_path) VALUES (?, ?, ?)');
            for (const row of Number(backup.manifestVersion) === 2 ? backup.tombstones : []) {
                insertTombstone.run(row.owner_type, row.owner_id, row.source_path);
            }
            previous.sessions = listCanonicalChatSessions(txnDb);
            txnDb.prepare('DELETE FROM chat_projection_repairs').run();
            txnDb.prepare('DELETE FROM chat_sessions').run();
            for (const record of stagedRecords) {
                insertStagedChatRecord(txnDb, record);
                recordCanonicalChatProjectionRepair(txnDb, {
                    repairKey: `chat-restore:${restoreId}:${record.ownerType}:${record.ownerId}:${encodeURIComponent(record.sourcePath)}`,
                    sessionId: record.id,
                    locator: { ownerType: record.ownerType, ownerId: record.ownerId, sourcePath: record.sourcePath },
                    operation: 'restore', reason: 'restore_projection_pending', details: {}, nowMs,
                });
            }
            const restored = new Set(stagedRecords.map(record => `${record.ownerType}\0${record.ownerId}\0${record.sourcePath}`));
            for (const session of previous.sessions) {
                const ownerType = String(session.owner_type) as CanonicalChatLocator['ownerType'], ownerId = String(session.owner_id), sourcePath = String(session.source_path);
                if (restored.has(`${ownerType}\0${ownerId}\0${sourcePath}`)) continue;
                recordCanonicalChatProjectionRepair(txnDb, {
                    repairKey: `chat-restore:${restoreId}:delete:${ownerType}:${ownerId}:${encodeURIComponent(sourcePath)}`,
                    sessionId: null, locator: { ownerType, ownerId, sourcePath }, operation: 'delete',
                    reason: 'restore_projection_pending', details: {}, nowMs,
                });
            }
            restoreProjectionRepairs(txnDb, backup.projectionRepairs, nowMs);
            writeRestoreStatus(txnDb, {
                restoreId, manifestVersion: backup.manifestVersion, backupCreatedAtMs: backup.createdAtMs,
                status: 'restoring', commitState: 'committed', nowMs,
            });
        });
        commitState = 'committed';
        const projectionFailures = projectRestoredSessions(db, {
            directories,
            // The synchronous transaction assigns this before it can return successfully.
            previousSessions: previous.sessions as CanonicalChatSessionRowSnapshot[],
            stagedRecords,
            restoreId,
            nowMs,
        });
        if (projectionFailures.length > 0) {
            invalidateCanonicalAuditStatus(db, {
                scope: 'chats',
                handle,
                reason: 'audit_stale_after_chat_restore_projection_failure',
                source: 'canonical_chat_backup_restore',
            });
            return recordFailure('restore_projection_failed', { projectionFailures });
        }
        // JS's default empty options object omits the required fields from inference.
        const audit = await (auditCanonicalChatShadowImport as (options: { handle: string; directories: Directories; db: DatabaseSync; auditedAtMs: number; projection: string }) => ReturnType<typeof auditCanonicalChatShadowImport>)({
            handle,
            directories,
            db,
            auditedAtMs: nowMs,
            projection: getCanonicalStorageSlice('chats').getProjectionMode(),
        });
        if (!audit.ok) {
            return recordFailure('restore_audit_failed', {
                reason: audit.reason,
                entryCount: audit.entries.length,
            });
        }
        writeRestoreStatus(db, {
            restoreId,
            manifestVersion: backup.manifestVersion,
            backupCreatedAtMs: backup.createdAtMs,
            status: 'restored',
            commitState,
            nowMs,
            finishedAtMs: nowMs,
        });
        return { ok: true, status: 'restored', reasonCode: null, restoreId, commitState };
    } catch (error) {
        if (error instanceof ChatGenerationBusyError || (error as ErrorView)?.code === 'CHAT_RESTORE_CONFLICT' || (error as ErrorView)?.code === 'CHAT_RESTORE_OPERATION_CONFLICT') {
            const reasonCode = error instanceof ChatGenerationBusyError ? 'chat_generation_busy'
                : (error as ErrorView)?.code === 'CHAT_RESTORE_OPERATION_CONFLICT' ? 'chat_operation_conflict' : 'chat_conflict';
            writeRestoreStatus(db, { restoreId, manifestVersion, backupCreatedAtMs: backup?.createdAtMs ?? null,
                status: 'blocked', commitState: 'not_committed', reasonCode, nowMs, finishedAtMs: nowMs });
            return { ok: false, status: 'blocked', reasonCode, restoreId, commitState: 'not_committed' };
        }
        let journalWritten = true;
        try {
            if (!claimed) throw error;
            recordFailure('restore_failed', { message: toSafeString((error as ErrorView)?.message ?? error ?? '') });
        } catch {
            journalWritten = false;
        }
        return {
            ok: false,
            status: 'failed',
            reasonCode: 'restore_failed',
            restoreId,
            commitState,
            journalWritten,
        };
    }
}
