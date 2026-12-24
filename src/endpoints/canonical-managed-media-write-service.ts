import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import mime from 'mime-types';
import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import {
    recordImportLedgerEntry,
    removeImportLedgerEntry,
} from '../canonical-import-ledger.ts';
import {
    getCanonicalManagedMediaReference,
    hasCanonicalManagedMediaConsumers,
    hashCanonicalManagedMediaBuffer,
    persistCanonicalManagedMediaContents,
    resolveCanonicalManagedMediaRepair,
} from './canonical-managed-media-store.ts';
import {
    assertCompatibilityPath,
    createRepairKey,
    getCanonicalManagedMediaWriteState,
    getContentsBuffer,
    getReferenceAndManagedPath,
    projectCompatibilityFile,
    resolveProjectionMode,
    saveProjectionRepair,
} from './canonical-managed-media-write-service-state.ts';
import type {
    BaseOptions,
    ProjectionFile,
    Reference,
    RenameProjection,
} from './canonical-managed-media-write-service-state.ts';
import { toSafeString } from '../object-utils.ts';

export {
    collectCanonicalManagedMediaGarbage,
    invalidateCanonicalManagedMediaAudit,
    repairCanonicalManagedMediaProjection,
} from './canonical-managed-media-write-service-repair.ts';

export async function writeCanonicalManagedMedia({
    handle,
    directories,
    compatibilityPath,
    ownerType,
    ownerId,
    role,
    displayName,
    contents,
    mediaType = null,
    metadata = {},
    projectCompatibility = null,
    projection = null,
    dependencies = {},
    nowMs = Date.now(),
}: BaseOptions & { compatibilityPath: string; ownerType: string; ownerId?: string; role?: string; displayName?: string; contents?: unknown; mediaType?: string | null; metadata?: unknown; projectCompatibility?: ((input: ProjectionFile) => void) | null; projection?: string | null; nowMs?: number } = {} as BaseOptions & { compatibilityPath: string; ownerType: string }) {
    const state = getCanonicalManagedMediaWriteState({ handle, directories, dependencies });
    if (!state.ok) {
        return state;
    }
    const projectionMode = resolveProjectionMode(projection, dependencies);

    const target = assertCompatibilityPath(directories, compatibilityPath);
    const buffer = getContentsBuffer(contents);
    const contentHash = hashCanonicalManagedMediaBuffer(buffer);
    const previousReference = getCanonicalManagedMediaReference(state.db, target.normalized);
    const repairKey = createRepairKey('project', `${target.normalized}:${contentHash}`);
    const result = persistCanonicalManagedMediaContents(state.db, directories.storage, buffer, {
        compatibilityPath: target.normalized,
        contentHash,
        sizeBytes: buffer.length,
        mediaType: mediaType ?? (mime.lookup(target.normalized) || 'application/octet-stream'),
        ownerType,
        ownerId,
        role,
        displayName,
        metadata,
        nowMs,
    }, projectionMode === 'off' ? undefined : (db, saved) => saveProjectionRepair(db, {
        repairKey,
        reference: saved.reference,
        operation: 'project',
        compatibilityPath: target.normalized,
        reason: 'projection_pending',
        nowMs,
    }));
    // The store reads back the reference it just upserted in the same transaction.
    const reference = result.reference as NonNullable<Reference>;
    if (previousReference && previousReference.blobId !== reference.blobId) {
        withCanonicalTransaction(state.db, (db: DatabaseSync) => {
            if (!hasCanonicalManagedMediaConsumers(db, previousReference.blobId)) {
                db.prepare(`
                    UPDATE managed_blobs
                    SET lifecycle_state = 'tombstoned', deleted_at_ms = ?, updated_at_ms = ?
                    WHERE id = ?
                `).run(Number(nowMs), Number(nowMs), previousReference.blobId);
            }
        });
    }

    try {
        if (projectionMode !== 'off') {
            withCanonicalTransaction(state.db, (db: DatabaseSync) => {
                const current = getCanonicalManagedMediaReference(db, target.normalized);
                if (!current || current.deletedAtMs != null) throw new Error('managed_media_projection_path_changed');
                const currentPath = path.resolve(directories.storage, current.managedRelativePath);
                (projectCompatibility ?? projectCompatibilityFile)({ managedPath: currentPath, compatibilityPath: target.absolute });
                recordImportLedgerEntry(db, {
                    sliceKey: 'managed_media', sourcePath: target.normalized,
                    contentHash: current.contentHash, origin: 'projection', nowMs,
                });
                resolveCanonicalManagedMediaRepair(db, { repairKey, resolvedAtMs: nowMs });
            });
        }
        return { ok: true, authorityCommitted: true, reference, managedPath: result.managedPath };
    } catch (error) {
        withCanonicalTransaction(state.db, (db: DatabaseSync) => saveProjectionRepair(db, {
            repairKey, reference: getCanonicalManagedMediaReference(db, target.normalized),
            operation: 'project', compatibilityPath: target.normalized,
            reason: toSafeString((error as { message?: unknown } | null)?.message ?? error, 'projection_failed') || 'projection_failed', nowMs,
        }));
        return {
            ok: false,
            authorityCommitted: true,
            reason: 'projection_failed',
            repairKey,
            reference,
        };
    }
}

export async function deleteCanonicalManagedMediaReference({
    handle,
    directories,
    compatibilityPath,
    projectDelete = null,
    projection = null,
    dependencies = {},
    nowMs = Date.now(),
}: BaseOptions & { compatibilityPath: string; projectDelete?: ((path: string) => void) | null; projection?: string | null; nowMs?: number } = {} as BaseOptions & { compatibilityPath: string }) {
    const state = getCanonicalManagedMediaWriteState({ handle, directories, dependencies });
    if (!state.ok) {
        return state;
    }
    const projectionMode = resolveProjectionMode(projection, dependencies);
    const target = assertCompatibilityPath(directories, compatibilityPath);
    // Assigned synchronously inside withCanonicalTransaction.
    let reference = null as Reference;
    let managedPath: string | null = null;
    let blobTombstoned = false;
    let repairKey: string | null = null;
    withCanonicalTransaction(state.db, (db: DatabaseSync) => {
        ({ reference, managedPath } = getReferenceAndManagedPath(db, directories, target.normalized));
        if (!reference || reference.deletedAtMs != null) return;
        repairKey = createRepairKey('delete', reference.id);
        db.prepare(`
            UPDATE media_references
            SET deleted_at_ms = ?, updated_at_ms = ?
            WHERE id = ? AND deleted_at_ms IS NULL
        `).run(Number(nowMs), Number(nowMs), reference.id);
        if (!hasCanonicalManagedMediaConsumers(db, reference.blobId)) {
            blobTombstoned = true;
            db.prepare(`
                UPDATE managed_blobs
                SET lifecycle_state = 'tombstoned', deleted_at_ms = ?, updated_at_ms = ?
                WHERE id = ?
            `).run(Number(nowMs), Number(nowMs), reference.blobId);
        }
        if (projectionMode !== 'off') {
            saveProjectionRepair(db, {
                repairKey, reference, operation: 'delete', compatibilityPath: target.normalized,
                reason: 'projection_pending', nowMs,
            });
        }
    });
    if (!reference) return { ok: false, reason: 'reference_not_found' };

    try {
        withCanonicalTransaction(state.db, (db: DatabaseSync) => {
            if (getCanonicalManagedMediaReference(db, target.normalized)?.deletedAtMs == null) {
                throw new Error('managed_media_projection_path_reused');
            }
            const deleteProjection = projectionMode === 'off' ? null : projectDelete;
            (deleteProjection ?? (targetPath => fs.rmSync(targetPath, { force: true })))(target.absolute);
            removeImportLedgerEntry(db, { sliceKey: 'managed_media', sourcePath: target.normalized });
            if (projectionMode !== 'off') resolveCanonicalManagedMediaRepair(db, { repairKey, resolvedAtMs: nowMs });
        });
        return {
            ok: true,
            authorityCommitted: true,
            reference,
            blobTombstoned,
            managedRelativePath: reference.managedRelativePath,
            managedPath,
        };
    } catch (error) {
        withCanonicalTransaction(state.db, (db: DatabaseSync) => saveProjectionRepair(db, {
            repairKey, reference, operation: 'delete', compatibilityPath: target.normalized,
            reason: toSafeString((error as { message?: unknown } | null)?.message ?? error, 'projection_delete_failed') || 'projection_delete_failed', nowMs,
        }));
        return { ok: false, authorityCommitted: true, reason: 'projection_failed', repairKey, reference, blobTombstoned };
    }
}

export async function renameCanonicalManagedMediaReference({
    handle,
    directories,
    oldCompatibilityPath,
    newCompatibilityPath,
    displayName = null,
    projectRename = null,
    projection = null,
    dependencies = {},
    nowMs = Date.now(),
}: BaseOptions & { oldCompatibilityPath: string; newCompatibilityPath: string; displayName?: string | null; projectRename?: ((input: RenameProjection) => void) | null; projection?: string | null; nowMs?: number } = {} as BaseOptions & { oldCompatibilityPath: string; newCompatibilityPath: string }) {
    const state = getCanonicalManagedMediaWriteState({ handle, directories, dependencies });
    if (!state.ok) {
        return state;
    }
    const projectionMode = resolveProjectionMode(projection, dependencies);
    const oldTarget = assertCompatibilityPath(directories, oldCompatibilityPath);
    const newTarget = assertCompatibilityPath(directories, newCompatibilityPath);
    let reference = null as Reference;
    let renamed: Reference = null;
    let repairKey: string | null = null;
    withCanonicalTransaction(state.db, (db: DatabaseSync) => {
        reference = getCanonicalManagedMediaReference(db, oldTarget.normalized);
        if (!reference || reference.deletedAtMs != null) return;
        const conflict = db.prepare(`
            SELECT id FROM media_references
            WHERE compatibility_path = ? AND id != ? AND deleted_at_ms IS NULL
        `).get(newTarget.normalized, reference.id);
        if (conflict) {
            throw new Error(`Managed media compatibility path already exists: ${newTarget.normalized}`);
        }
        repairKey = createRepairKey('rename', reference.id);
        db.prepare(`
            UPDATE media_references
            SET compatibility_path = ?, display_name = ?, updated_at_ms = ?
            WHERE id = ?
        `).run(newTarget.normalized, displayName ?? path.posix.basename(newTarget.normalized), Number(nowMs), reference.id);
        if (projectionMode !== 'off') saveProjectionRepair(db, {
            repairKey, reference, operation: 'rename', compatibilityPath: newTarget.normalized,
            previousCompatibilityPath: oldTarget.normalized, reason: 'projection_pending', nowMs,
        });
        renamed = getCanonicalManagedMediaReference(db, newTarget.normalized);
        if (projectionMode === 'off') {
            const oldOwner = getCanonicalManagedMediaReference(db, oldTarget.normalized);
            if (!oldOwner || oldOwner.deletedAtMs != null) {
                fs.rmSync(oldTarget.absolute, { force: true });
                removeImportLedgerEntry(db, { sliceKey: 'managed_media', sourcePath: oldTarget.normalized });
            }
        }
    });
    if (!reference) return { ok: false, reason: 'reference_not_found' };


    if (projectionMode === 'off') {
        return { ok: true, authorityCommitted: true, reference: renamed };
    }

    try {
        withCanonicalTransaction(state.db, (db: DatabaseSync) => {
            const current = getCanonicalManagedMediaReference(db, newTarget.normalized);
            if (!current || current.deletedAtMs != null) throw new Error('managed_media_projection_path_changed');
            const currentManagedPath = path.resolve(directories.storage, current.managedRelativePath);
            (projectRename ?? ((input) => {
                projectCompatibilityFile({ managedPath: input.managedPath, compatibilityPath: input.newPath });
                fs.rmSync(input.oldPath, { force: true });
            }))({ managedPath: currentManagedPath, oldPath: oldTarget.absolute, newPath: newTarget.absolute });
            recordImportLedgerEntry(db, {
                sliceKey: 'managed_media', sourcePath: newTarget.normalized,
                contentHash: current.contentHash, origin: 'projection', nowMs,
            });
            removeImportLedgerEntry(db, { sliceKey: 'managed_media', sourcePath: oldTarget.normalized });
            resolveCanonicalManagedMediaRepair(db, { repairKey, resolvedAtMs: nowMs });
        });
        return { ok: true, authorityCommitted: true, reference: renamed };
    } catch (error) {
        withCanonicalTransaction(state.db, (db: DatabaseSync) => saveProjectionRepair(db, {
            repairKey, reference: renamed, operation: 'rename', compatibilityPath: newTarget.normalized,
            previousCompatibilityPath: oldTarget.normalized,
            reason: toSafeString((error as { message?: unknown } | null)?.message ?? error, 'projection_rename_failed') || 'projection_rename_failed', nowMs,
        }));
        return { ok: false, authorityCommitted: true, reason: 'projection_failed', repairKey, reference: renamed };
    }
}
