import type { DatabaseSync } from 'node:sqlite';
import { getCanonicalMigrationStatus } from './canonical-sqlite-migrations.ts';
import { persistCanonicalAuditStatus } from './canonical-sqlite-shadow-import.ts';
import { toSafeString } from './object-utils.ts';

type MigrationStatus = ReturnType<typeof getCanonicalMigrationStatus>;

export function migrationAuditFailure(handle: string, migrationStatus: MigrationStatus) {
    if (!migrationStatus.ok || migrationStatus.currentVersion !== migrationStatus.targetVersion) {
        return {
            ok: false,
            handle,
            hasDrift: false,
            blocking: true,
            reason: migrationStatus.ok ? 'migration_not_applied' : 'migration_blocked',
            migrationStatus,
            entries: [],
        };
    }
    return null;
}

export function auditProjectionlessSlice(db: DatabaseSync, handle: string, auditedAtMs: number, scope: string, table: 'preset_documents' | 'settings_documents') {
    const migrationStatus = getCanonicalMigrationStatus(db);
    const migrationFailure = migrationAuditFailure(handle, migrationStatus);
    if (migrationFailure) return migrationFailure;

    try {
        db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get();
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes(`no such table: ${table}`)) {
            return {
                ok: false,
                handle,
                hasDrift: false,
                blocking: true,
                reason: 'migration_not_applied',
                migrationStatus,
                entries: [],
            };
        }
        throw error;
    }

    const result = {
        ok: true,
        handle,
        hasDrift: false,
        blocking: false,
        reason: null,
        migrationStatus,
        entries: [],
    };
    persistCanonicalAuditStatus(db, result, { scope, auditedAtMs });
    return result;
}
