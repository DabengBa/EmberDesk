import type { DatabaseSync } from 'node:sqlite';

export type RestoreStatusOptions = {
    restoreId: string; manifestVersion: number; backupCreatedAtMs?: number | null;
    status: string; reasonCode?: string | null; details?: object; commitState?: string;
    claim?: boolean; nowMs: number; finishedAtMs?: number | null;
};

export function ensureRestoreJournalTable(db: DatabaseSync) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS chat_restore_operations (
            restore_id TEXT PRIMARY KEY,
            manifest_version INTEGER NOT NULL,
            backup_created_at_ms INTEGER,
            status TEXT NOT NULL,
            reason_code TEXT,
            details_json TEXT NOT NULL DEFAULT '{}',
            created_at_ms INTEGER NOT NULL,
            updated_at_ms INTEGER NOT NULL,
            finished_at_ms INTEGER
        );
    `);
}

export function writeRestoreStatus(db: DatabaseSync, {
    restoreId,
    manifestVersion,
    backupCreatedAtMs = null,
    status,
    reasonCode = null,
    details = {},
    commitState = 'unknown',
    claim = false,
    nowMs,
    finishedAtMs = null,
}: RestoreStatusOptions) {
    ensureRestoreJournalTable(db);
    return db.prepare(`
        INSERT INTO chat_restore_operations (
            restore_id,
            manifest_version,
            backup_created_at_ms,
            status,
            reason_code,
            details_json,
            created_at_ms,
            updated_at_ms,
            finished_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(restore_id) ${claim ? 'DO NOTHING' : `DO UPDATE SET
            manifest_version = excluded.manifest_version,
            backup_created_at_ms = excluded.backup_created_at_ms,
            status = excluded.status,
            reason_code = excluded.reason_code,
            details_json = excluded.details_json,
            updated_at_ms = excluded.updated_at_ms,
            finished_at_ms = excluded.finished_at_ms`}
    `).run(
        restoreId,
        manifestVersion,
        backupCreatedAtMs,
        status,
        reasonCode,
        JSON.stringify({ ...details, commitState }),
        Number(nowMs),
        Number(nowMs),
        finishedAtMs == null ? null : Number(finishedAtMs),
    );
}
