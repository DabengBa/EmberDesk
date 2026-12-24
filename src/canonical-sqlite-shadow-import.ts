import path from 'node:path';
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';

import { withCanonicalTransaction } from './canonical-sqlite.ts';
import { runCanonicalMigrations } from './canonical-sqlite-migrations.ts';
import { recordImportLedgerEntry } from './canonical-import-ledger.ts';
import {
    countEntriesByStatus,
    getStoredCanonicalRow,
    listCharacterAvatarFiles,
    buildCanonicalCharacterRecord,
    buildCanonicalChatStatsRecord,
    isSameCharacterRecord,
    isSameChatStatsRecord,
    upsertCanonicalCharacter,
    summarizeImportResult,
} from './canonical-sqlite-shadow-import-records.ts';
import type { AuditResult, ImportEntry, ImportOptions } from './canonical-sqlite-shadow-import-records.ts';
import { toSafeString } from './object-utils.ts';

export { auditCanonicalShadowImport } from './canonical-sqlite-shadow-import-audit.ts';

function normalizePersistedAuditState(row: Record<string, SQLOutputValue> | null | undefined) {
    if (!row) {
        return {
            ok: false,
            blocking: true,
            reason: 'audit_not_run',
            status: 'missing',
            driftCount: 0,
            errorCount: 0,
            entryCount: 0,
            auditedAtMs: null,
            details: {},
        };
    }

    let details = {};
    try {
        details = JSON.parse(String(row.details_json ?? '{}'));
    } catch {
        details = {};
    }

    return {
        ok: !row.blocking,
        blocking: Boolean(row.blocking),
        reason: row.reason ? String(row.reason) : null,
        status: String(row.status),
        driftCount: Number(row.drift_count ?? 0),
        errorCount: Number(row.error_count ?? 0),
        entryCount: Number(row.entry_count ?? 0),
        auditedAtMs: Number(row.audited_at_ms ?? 0),
        details,
    };
}

export function getPersistedCanonicalAuditStatus(db: DatabaseSync, { scope = 'character_metadata_and_chat_stats' } = {}) {
    let row: Record<string, SQLOutputValue> | null | undefined = null;
    try {
        row = db.prepare(`
            SELECT
                audit_scope,
                status,
                reason,
                blocking,
                drift_count,
                error_count,
                entry_count,
                audited_at_ms,
                details_json
            FROM canonical_audit_state
            WHERE audit_scope = ?
        `).get(scope);
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: canonical_audit_state')) {
            return normalizePersistedAuditState(null);
        }
        throw error;
    }

    return normalizePersistedAuditState(row);
}

export function persistCanonicalAuditStatus(db: DatabaseSync, auditResult: AuditResult, { scope = 'character_metadata_and_chat_stats', auditedAtMs = Date.now() } = {}) {
    return withCanonicalTransaction(db, (txn: DatabaseSync) => persistCanonicalAuditStatusInTransaction(txn, auditResult, { scope, auditedAtMs }));
}

export function persistCanonicalAuditStatusInTransaction(db: DatabaseSync, auditResult: AuditResult, { scope = 'character_metadata_and_chat_stats', auditedAtMs = Date.now() } = {}) {
    const driftCount = countEntriesByStatus(auditResult.entries ?? [], 'drift');
    const errorCount = countEntriesByStatus(auditResult.entries ?? [], 'error');
    const persistedState = {
        status: auditResult.blocking ? 'drift' : 'clean',
        reason: auditResult.blocking ? (auditResult.reason ?? 'audit_drift_blocked') : null,
        blocking: auditResult.blocking ? 1 : 0,
        driftCount,
        errorCount,
        entryCount: Array.isArray(auditResult.entries) ? auditResult.entries.length : 0,
        auditedAtMs,
        details: {
            handle: auditResult.handle ?? null,
            migrationStatus: auditResult.migrationStatus ?? null,
            hasDrift: !!auditResult.hasDrift,
            avatarBlobMissing: auditResult.avatarBlobMissing ?? null,
        },
    };

    db.prepare(`
            INSERT INTO canonical_audit_state (
                audit_scope,
                status,
                reason,
                blocking,
                drift_count,
                error_count,
                entry_count,
                audited_at_ms,
                details_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(audit_scope) DO UPDATE SET
                status = excluded.status,
                reason = excluded.reason,
                blocking = excluded.blocking,
                drift_count = excluded.drift_count,
                error_count = excluded.error_count,
                entry_count = excluded.entry_count,
                audited_at_ms = excluded.audited_at_ms,
                details_json = excluded.details_json
        `).run(
        scope,
        persistedState.status,
        persistedState.reason,
        persistedState.blocking,
        persistedState.driftCount,
        persistedState.errorCount,
        persistedState.entryCount,
        persistedState.auditedAtMs,
        JSON.stringify(persistedState.details),
    );

    return {
        ok: !persistedState.blocking,
        blocking: Boolean(persistedState.blocking),
        reason: persistedState.reason,
        status: persistedState.status,
        driftCount: persistedState.driftCount,
        errorCount: persistedState.errorCount,
        entryCount: persistedState.entryCount,
        auditedAtMs: persistedState.auditedAtMs,
        details: persistedState.details,
    };
}

export function invalidateCanonicalAuditStatus(db: DatabaseSync, {
    scope = 'character_metadata_and_chat_stats',
    auditedAtMs = Date.now(),
    reason = 'projection_stale',
    source = null,
    handle = null,
}: { scope?: string; auditedAtMs?: number; reason?: string; source?: string | null; handle?: string | null } = {}) {
    return persistCanonicalAuditStatus(db, {
        ok: false,
        handle,
        hasDrift: false,
        blocking: true,
        reason,
        migrationStatus: null,
        entries: [],
        invalidatedBy: source,
    }, {
        scope,
        auditedAtMs,
    });
}

export async function runCanonicalShadowImport({
    handle,
    directories,
    featureFlags,
    manager,
    buildSnapshotRow,
    nowMs = Date.now(),
}: ImportOptions) {
    if (!featureFlags?.enabled) {
        return summarizeImportResult({
            handle,
            skipped: true,
            reason: 'canonical_storage_disabled',
            entries: [],
        });
    }

    if (!featureFlags?.shadowImport) {
        return summarizeImportResult({
            handle,
            skipped: true,
            reason: 'shadow_import_disabled',
            entries: [],
        });
    }

    const db = manager.open({
        handle,
        directories,
        featureFlags: {
            enabled: true,
            strict: !!featureFlags.strict,
        },
    });
    if (!db) {
        return summarizeImportResult({
            handle,
            skipped: false,
            reason: 'canonical_storage_unavailable',
            entries: [],
        });
    }

    const migrationStatus = runCanonicalMigrations(db, {
        strict: !!featureFlags.strict,
        nowMs,
    });
    if (!migrationStatus.ok) {
        return summarizeImportResult({
            handle,
            skipped: false,
            reason: 'migration_blocked',
            entries: [],
            migrationStatus,
        });
    }

    const entries: ImportEntry[] = [];
    for (const avatarFilename of listCharacterAvatarFiles(directories)) {
        const storedRow = getStoredCanonicalRow(db, avatarFilename);
        try {
            const snapshotRow = await buildSnapshotRow(avatarFilename, directories);
            const recordFileImport = () => {
                if (snapshotRow.sourceHash) {
                    recordImportLedgerEntry(db, {
                        sliceKey: 'characters',
                        sourcePath: path.relative(directories.root, path.join(directories.characters, avatarFilename)),
                        contentHash: snapshotRow.sourceHash,
                        origin: 'import',
                        nowMs,
                    });
                }
            };

            const characterRecord = buildCanonicalCharacterRecord(snapshotRow, storedRow?.id);
            const chatStatsRecord = buildCanonicalChatStatsRecord(directories, snapshotRow, characterRecord.id, nowMs, db);

            if (isSameCharacterRecord(storedRow, characterRecord) && isSameChatStatsRecord(storedRow, chatStatsRecord)) {
                recordFileImport();
                entries.push({
                    avatar_filename: avatarFilename,
                    character_id: characterRecord.id,
                    status: 'unchanged',
                });
                continue;
            }

            upsertCanonicalCharacter(db, characterRecord, chatStatsRecord);
            recordFileImport();
            entries.push({
                avatar_filename: avatarFilename,
                character_id: characterRecord.id,
                status: storedRow ? 'updated' : 'imported',
            });
        } catch (error) {
            entries.push({
                avatar_filename: avatarFilename,
                character_id: storedRow?.id ?? null,
                status: 'error',
                errorMessage: toSafeString((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''),
            });
        }
    }

    return summarizeImportResult({
        handle,
        entries,
        migrationStatus,
    });
}
