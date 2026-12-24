import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import { invalidateCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import {
    recordImportLedgerEntry,
    removeImportLedgerEntry,
} from '../canonical-import-ledger.ts';
import {
    getCanonicalManagedMediaReference,
    hasCanonicalManagedMediaConsumers,
    listCanonicalManagedMediaReferences,
    listOpenCanonicalManagedMediaRepairs,
    markCanonicalManagedMediaRepairAttempt,
    resolveCanonicalManagedMediaRepair,
} from './canonical-managed-media-store.ts';
import {
    assertCompatibilityPath,
    getCanonicalManagedMediaWriteState,
    getDefaultDependencies,
    normalizePath,
    projectCompatibilityFile,
} from './canonical-managed-media-write-service-state.ts';
import type {
    BaseOptions,
    Dependencies,
    Directories,
} from './canonical-managed-media-write-service-state.ts';
import { toSafeString } from '../object-utils.ts';

// Repair details originate in unchecked JSON; preserve the existing property access.
export type Repair = ReturnType<typeof listOpenCanonicalManagedMediaRepairs>[number];
type RepairDetails = { compatibilityPath: string; previousCompatibilityPath?: string; managedRelativePath?: string };

function projectRepair({ directories, repair }: { directories: Directories; repair: Repair }) {
    const details = repair.details as RepairDetails;
    const compatibilityPath = assertCompatibilityPath(directories, details.compatibilityPath);
    const managedRelativePath = normalizePath(details.managedRelativePath);
    const managedPath = path.resolve(directories.storage, managedRelativePath);
    if (!managedRelativePath || !fs.existsSync(managedPath)) {
        throw new Error('missing_managed_media_content');
    }
    if (repair.operation === 'delete') {
        fs.rmSync(compatibilityPath.absolute, { force: true });
        return;
    }
    projectCompatibilityFile({ managedPath, compatibilityPath: compatibilityPath.absolute });
    if (repair.operation === 'rename' && details.previousCompatibilityPath) {
        const previous = assertCompatibilityPath(directories, details.previousCompatibilityPath);
        fs.rmSync(previous.absolute, { force: true });
    }
}

export async function repairCanonicalManagedMediaProjection({
    db,
    directories,
    repairKeys = null,
    nowMs = Date.now(),
}: { db: DatabaseSync; directories: Directories; repairKeys?: string[] | null; nowMs?: number } = {} as { db: DatabaseSync; directories: Directories }) {
    const requested = repairKeys ? new Set(repairKeys) : null;
    const results = [];
    for (const repair of listOpenCanonicalManagedMediaRepairs(db)) {
        if (requested && !requested.has(repair.repairKey)) {
            continue;
        }
        markCanonicalManagedMediaRepairAttempt(db, { repairKey: repair.repairKey, attemptedAtMs: nowMs });
        try {
            withCanonicalTransaction(db, (txn: DatabaseSync) => {
                const latest = listOpenCanonicalManagedMediaRepairs(txn)
                    .find(item => item.repairKey === repair.repairKey);
                if (!latest) return;
                const details = latest.details as RepairDetails | null;
                const compatibilityPath = normalizePath(details?.compatibilityPath);
                const previousCompatibilityPath = normalizePath(details?.previousCompatibilityPath);
                const current = listCanonicalManagedMediaReferences(txn, { includeDeleted: true })
                    .find(item => item.id === latest.mediaReferenceId) ?? null;
                if (latest.operation === 'delete') {
                    const pathOwner = compatibilityPath ? getCanonicalManagedMediaReference(txn, compatibilityPath) : null;
                    if (pathOwner && pathOwner.deletedAtMs == null) {
                        resolveCanonicalManagedMediaRepair(txn, { repairKey: latest.repairKey, resolvedAtMs: nowMs });
                        return;
                    }
                    projectRepair({ directories, repair: latest });
                    removeImportLedgerEntry(txn, { sliceKey: 'managed_media', sourcePath: compatibilityPath });
                } else if (current && current.deletedAtMs == null) {
                    const currentPathName = normalizePath(current.compatibilityPath);
                    const managedPath = path.resolve(directories.storage, current.managedRelativePath);
                    if (!managedPath.startsWith(`${path.resolve(directories.storage)}${path.sep}`) || !fs.existsSync(managedPath)) {
                        throw new Error('missing_managed_media_content');
                    }
                    const target = assertCompatibilityPath(directories, currentPathName);
                    projectCompatibilityFile({ managedPath, compatibilityPath: target.absolute });
                    if (latest.operation === 'rename' && previousCompatibilityPath && previousCompatibilityPath !== currentPathName) {
                        const previousOwner = getCanonicalManagedMediaReference(txn, previousCompatibilityPath);
                        if (!previousOwner || previousOwner.deletedAtMs != null) {
                            fs.rmSync(assertCompatibilityPath(directories, previousCompatibilityPath).absolute, { force: true });
                            removeImportLedgerEntry(txn, { sliceKey: 'managed_media', sourcePath: previousCompatibilityPath });
                        }
                    }
                    recordImportLedgerEntry(txn, {
                        sliceKey: 'managed_media',
                        sourcePath: currentPathName,
                        contentHash: current.contentHash,
                        origin: 'projection',
                        nowMs,
                    });
                } else {
                    const pathOwner = compatibilityPath ? getCanonicalManagedMediaReference(txn, compatibilityPath) : null;
                    if (pathOwner && pathOwner.deletedAtMs == null) {
                        resolveCanonicalManagedMediaRepair(txn, { repairKey: latest.repairKey, resolvedAtMs: nowMs });
                        return;
                    }
                    fs.rmSync(assertCompatibilityPath(directories, compatibilityPath).absolute, { force: true });
                    removeImportLedgerEntry(txn, { sliceKey: 'managed_media', sourcePath: compatibilityPath });
                }
                resolveCanonicalManagedMediaRepair(txn, { repairKey: latest.repairKey, resolvedAtMs: nowMs });
            });
            results.push({ repairKey: repair.repairKey, status: 'repaired', operation: repair.operation });
        } catch (error) {
            results.push({
                repairKey: repair.repairKey,
                status: 'blocked',
                operation: repair.operation,
                blocker: toSafeString((error as { message?: unknown } | null)?.message ?? error, 'projection_repair_failed') || 'projection_repair_failed',
            });
        }
    }
    if (results.some(result => result.status === 'repaired')) {
        invalidateCanonicalAuditStatus(db, {
            scope: 'managed_media',
            handle: null,
            reason: 'audit_stale_after_managed_media_projection_repair',
            source: 'canonical_repair:repair_managed_media_projection',
        });
    }
    return { ok: results.every(result => result.status === 'repaired'), results };
}

export async function collectCanonicalManagedMediaGarbage({
    handle,
    directories,
    db = null,
    blobId = null,
    dryRun = true,
    dependencies = {},
}: BaseOptions & { db?: DatabaseSync | null; blobId?: string | null; dryRun?: boolean } = {} as BaseOptions) {
    let activeDb = db;
    if (!activeDb) {
        const state = getCanonicalManagedMediaWriteState({ handle, directories, dependencies });
        if (!state.ok) {
            return state;
        }
        activeDb = state.db;
    }
    const auditStatus = (dependencies.getAuditStatus ?? getDefaultDependencies().getAuditStatus)(activeDb, { scope: 'managed_media' });
    if (auditStatus.blocking) {
        return { ok: false, reason: auditStatus.reason ?? 'audit_not_run', dryRun: !!dryRun, candidateCount: 0, deletedCount: 0 };
    }
    const collect = (txnDb: DatabaseSync) => {
        const rows = txnDb.prepare(`
        SELECT id, relative_path
        FROM managed_blobs
        WHERE lifecycle_state = 'tombstoned'
            AND deleted_at_ms IS NOT NULL
            AND (? IS NULL OR id = ?)
        ORDER BY deleted_at_ms ASC, id ASC
        `).all(blobId, blobId);
        const candidates = [];
        for (const row of rows) {
            const id = String(row.id);
            if (hasCanonicalManagedMediaConsumers(txnDb, id)) continue;
            const relativePath = normalizePath(row.relative_path);
            const absolutePath = path.resolve(directories.storage, relativePath);
            if (!relativePath || !absolutePath.startsWith(`${path.resolve(directories.storage)}${path.sep}`)) continue;
            if (!dryRun) {
                fs.rmSync(absolutePath, { force: true });
                txnDb.prepare(`
                    UPDATE managed_blobs
                    SET lifecycle_state = 'collected', updated_at_ms = ?
                    WHERE id = ?
                `).run(Date.now(), id);
            }
            candidates.push({ id, relativePath });
        }
        return candidates;
    };
    // Hold the writer lock through the final reference check and unlink. The
    // reference deletion has already committed; GC never rolls it back.
    const candidates = dryRun ? collect(activeDb) : withCanonicalTransaction(activeDb, collect);
    return {
        ok: true,
        dryRun: !!dryRun,
        candidateCount: candidates.length,
        deletedCount: dryRun ? 0 : candidates.length,
        candidates,
    };
}

export function invalidateCanonicalManagedMediaAudit({
    handle,
    directories,
    operation,
    dependencies = {},
}: { handle?: string; directories?: Directories; operation?: string; dependencies?: Partial<Dependencies> } = {}) {
    const defaults = getDefaultDependencies();
    const featureFlags = (dependencies.getFeatureFlags ?? defaults.getFeatureFlags)();
    if (!featureFlags.enabled) {
        return false;
    }
    const openDatabase = dependencies.openDatabase ?? defaults.openDatabase;
    const db = openDatabase({
        handle,
        directories,
        featureFlags: { enabled: true, strict: false },
    });
    if (!db) {
        return false;
    }
    const migration = (dependencies.runMigrations ?? defaults.runMigrations)(db, { strict: false });
    if (!migration.ok) {
        return false;
    }
    invalidateCanonicalAuditStatus(db, {
        scope: 'managed_media',
        handle,
        reason: 'audit_stale_after_compatibility_media_mutation',
        source: operation ?? 'compatibility_media_mutation',
    });
    return true;
}
