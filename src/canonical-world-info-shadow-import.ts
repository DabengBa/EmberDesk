import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
    recordImportLedgerEntry,
} from './canonical-import-ledger.ts';
import { runCanonicalMigrations } from './canonical-sqlite-migrations.ts';
import { withCanonicalTransaction } from './canonical-sqlite.ts';
import {
    moveWorldFileToLocalQuarantine,
    resolveWorldProjectionPath,
} from './canonical-world-info-projection.ts';
import {
    getCanonicalWorldInfoBook,
    upsertCanonicalWorldInfoBookInTransaction,
} from './endpoints/world-info-store.ts';

import { getWorldNameFromFilename, listWorldInfoJsonFiles, readWorldInfoProjection, stableJson } from './canonical-world-info-shadow-import-audit.ts';
import { toSafeString } from './object-utils.ts';
export { auditCanonicalWorldInfoShadowImport } from './canonical-world-info-shadow-import-audit.ts';

export const WORLD_INFO_AUDIT_SCOPE = 'world_info';

type Directories = { root: string; worlds: string; storage: string };
type MigrationStatus = ReturnType<typeof runCanonicalMigrations>;
type ImportEntry = { world_name: string; status: string; sourceHash?: string; errorMessage?: string };
type ImportOptions = { handle: string; directories: Directories; featureFlags: { enabled?: boolean; shadowImport?: boolean; strict?: boolean } | null | undefined; manager: { open(options: { handle: string; directories: Directories; featureFlags: { enabled: boolean; strict: boolean } }): DatabaseSync | null }; nowMs?: number };

function summarizeImportResult({ handle, skipped = false, reason = null, entries, migrationStatus = null }: { handle: string; skipped?: boolean; reason?: string | null; entries: ImportEntry[]; migrationStatus?: MigrationStatus | null }) {
    const importedCount = entries.filter(entry => entry.status === 'imported').length;
    const updatedCount = entries.filter(entry => entry.status === 'updated').length;
    const unchangedCount = entries.filter(entry => entry.status === 'unchanged').length;
    const failedCount = entries.filter(entry => entry.status === 'error').length;
    return {
        ok: skipped || (failedCount === 0 && reason === null && !(migrationStatus && migrationStatus.ok === false)),
        handle,
        skipped,
        reason,
        importedCount,
        updatedCount,
        unchangedCount,
        failedCount,
        migrationStatus,
        entries,
    };
}

export async function runCanonicalWorldInfoShadowImport({
    handle,
    directories,
    featureFlags,
    manager,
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
            reason: 'migration_blocked',
            entries: [],
            migrationStatus,
        });
    }

    const entries: ImportEntry[] = [];
    for (const filename of listWorldInfoJsonFiles(directories)) {
        const worldName = getWorldNameFromFilename(filename);
        try {
            const canonicalFilename = `${worldName}.json`;
            const legacyFilename = filename !== canonicalFilename && path.extname(filename).toLowerCase() === '.json'
                && filename.slice(0, -path.extname(filename).length) === worldName ? filename : null;
            const entry: ImportEntry = withCanonicalTransaction(db, (txn: DatabaseSync) => {
                const resolved = resolveWorldProjectionPath(txn, directories, worldName, { legacyFilename });
                if (legacyFilename && fs.readdirSync(directories.worlds).includes(canonicalFilename)) throw new Error('world_projection_filename_alias');
                if (!legacyFilename && path.basename(resolved.target) !== filename) throw new Error('world_projection_filename_alias');
                const projection = readWorldInfoProjection(directories, filename);
                const sourcePath = path.relative(directories.root, resolved.target);

                const existing = getCanonicalWorldInfoBook(txn, worldName);
                const intent = txn.prepare('SELECT * FROM world_info_projection_repairs WHERE repair_key = ? OR (world_name = ? AND resolved_at_ms IS NULL)').all(resolved.key, worldName);
                const deleted = txn.prepare('SELECT deleted_at_ms FROM world_books WHERE name = ?').get(worldName)?.deleted_at_ms != null;
                const conflictingIntent = intent.some(row => row.resolved_at_ms == null || row.repair_key !== resolved.key);
                if (deleted || conflictingIntent || (intent.length && !existing)) {
                    throw new Error('world_projection_import_blocked');
                }
                // A missing audit or ledger entry cannot establish that a differing
                // file predates canonical authority; fail closed even at bootstrap.
                if (existing && stableJson(existing) !== stableJson(projection.payload)) {
                    throw new Error('world_projection_import_blocked');
                }
                if (!(existing && stableJson(existing) === stableJson(projection.payload))) {
                    upsertCanonicalWorldInfoBookInTransaction(txn, {
                        name: worldName,
                        payload: projection.payload,
                        sourceMtimeMs: projection.sourceMtimeMs,
                        sourceSizeBytes: projection.sourceSizeBytes,
                        nowMs,
                    });
                }
                recordImportLedgerEntry(txn, {
                    sliceKey: 'world_info',
                    sourcePath,
                    contentHash: projection.sourceHash,
                    origin: 'import',
                    nowMs,
                });
                return { world_name: worldName, status: existing ? 'unchanged' : 'imported', sourceHash: projection.sourceHash };
            });
            if (legacyFilename) {
                // The authority must be committed before moving the alias. A crash
                // before this point leaves replay blocked by the original filename.
                withCanonicalTransaction(db, (txn: DatabaseSync) => {
                    const resolved = resolveWorldProjectionPath(txn, directories, worldName, { legacyFilename });
                    if (fs.readdirSync(directories.worlds).includes(canonicalFilename)) throw new Error('world_projection_filename_alias');
                    const pending = txn.prepare('SELECT 1 FROM world_info_projection_repairs WHERE world_name = ? AND resolved_at_ms IS NULL').get(worldName);
                    const projection = readWorldInfoProjection(directories, filename);
                    const existing = getCanonicalWorldInfoBook(txn, worldName);
                    if (pending || !existing || projection.sourceHash !== entry.sourceHash || stableJson(existing) !== stableJson(projection.payload)) {
                        throw new Error('world_projection_import_blocked');
                    }
                    // First move to a unique private location, then publish with
                    // an exclusive hard link. Neither step overwrites a racing
                    // target, and a replaced source remains recoverable.
                    const saved = moveWorldFileToLocalQuarantine(directories, path.join(directories.worlds, filename));
                    const savedHash = crypto.createHash('sha256').update(fs.readFileSync(saved)).digest('hex');
                    if (savedHash !== entry.sourceHash) throw new Error('world_projection_import_blocked');
                    fs.linkSync(saved, resolved.target);
                });
            }
            delete entry.sourceHash;
            entries.push(entry);
        } catch (error) {
            entries.push({
                world_name: worldName,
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
