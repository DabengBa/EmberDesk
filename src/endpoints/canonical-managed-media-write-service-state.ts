import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { canonicalSqliteManager } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { uuidv4 } from '../util.ts';
import {
    getCanonicalManagedMediaReference,
    recordCanonicalManagedMediaRepair,
} from './canonical-managed-media-store.ts';
import { toSafeString } from '../object-utils.ts';

export type Directories = import('../user-types.ts').UserDirectoryList;
type Flags = ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>;
type OpenOptions = { handle: string | undefined; directories: Directories | undefined; featureFlags: { enabled: boolean; strict: boolean } };
export type Dependencies = {
    getSlice: () => ReturnType<typeof getCanonicalStorageSlice>;
    getFeatureFlags: () => Flags;
    getProjectionMode: () => string;
    openDatabase: (options: OpenOptions) => DatabaseSync | null;
    runMigrations: (db: DatabaseSync, options: Parameters<typeof runCanonicalMigrations>[1]) => ReturnType<typeof runCanonicalMigrations>;
    getAuditStatus: (db: DatabaseSync, options: Parameters<typeof getPersistedCanonicalAuditStatus>[1]) => ReturnType<typeof getPersistedCanonicalAuditStatus>;
};
export type BaseOptions = { handle?: string; directories: Directories; dependencies?: Partial<Dependencies> };
export type Reference = ReturnType<typeof getCanonicalManagedMediaReference>;
export type ProjectionFile = { managedPath: string; compatibilityPath: string };
export type RenameProjection = { managedPath: string; oldPath: string; newPath: string };
// JS audit API accepts these values despite inference from its null defaults.


export function normalizePath(value: unknown) {
    return toSafeString(value ?? '').split(path.sep).join(path.posix.sep).replace(/^\/+/, '');
}

export function getDefaultDependencies() {
    const slice = getCanonicalStorageSlice('managed_media');
    return {
        getFeatureFlags: () => slice.getFeatureFlags(),
        getSlice: () => slice,
        getProjectionMode: () => typeof slice.getProjectionMode === 'function' ? slice.getProjectionMode() : 'sync',
        openDatabase: (options: OpenOptions): DatabaseSync | null => canonicalSqliteManager.open(options),
        runMigrations: (db: DatabaseSync, options: Parameters<typeof runCanonicalMigrations>[1]) => runCanonicalMigrations(db, options),
        getAuditStatus: (db: DatabaseSync, options: Parameters<typeof getPersistedCanonicalAuditStatus>[1]) => getPersistedCanonicalAuditStatus(db, options),
    };
}

export function resolveProjectionMode(projection: string | null, dependencies: Partial<Dependencies>) {
    if (projection === 'off' || projection === 'sync') {
        return projection;
    }
    const getProjectionMode = dependencies.getProjectionMode ?? getDefaultDependencies().getProjectionMode;
    return getProjectionMode();
}

function blockedWriteState({ reason, featureFlags, strict, details = {} }: { reason: string; featureFlags: Flags; strict: boolean; details?: object }) {
    if (strict) {
        throw new Error(`Canonical managed media writes blocked: ${reason}`);
    }
    return { ok: false, reason, featureFlags, ...details } as const;
}

export function getCanonicalManagedMediaWriteState({
    handle,
    directories,
    dependencies = {},
}: { handle?: string; directories?: Directories; dependencies?: Partial<Dependencies> } = {}) {
    const defaults = getDefaultDependencies();
    const slice = (dependencies.getSlice ?? defaults.getSlice)();
    const featureFlags = (dependencies.getFeatureFlags ?? defaults.getFeatureFlags)();
    const strict = !!featureFlags.strict;

    if (!featureFlags.enabled) {
        return blockedWriteState({ reason: 'canonical_storage_disabled', featureFlags, strict });
    }
    if (!featureFlags.writes) {
        return blockedWriteState({ reason: 'canonical_writes_disabled', featureFlags, strict });
    }

    const db = (dependencies.openDatabase ?? defaults.openDatabase)({
        handle,
        directories,
        featureFlags: { enabled: true, strict },
    });
    if (!db) {
        return blockedWriteState({ reason: 'canonical_storage_unavailable', featureFlags, strict });
    }

    const migrationStatus = (dependencies.runMigrations ?? defaults.runMigrations)(db, { strict });
    if (!migrationStatus.ok) {
        return blockedWriteState({ reason: 'migration_blocked', featureFlags, strict, details: { migrationStatus } });
    }

    const auditStatus = (dependencies.getAuditStatus ?? defaults.getAuditStatus)(db, { scope: slice.auditScope });
    if (auditStatus.blocking) {
        return blockedWriteState({
            reason: auditStatus.reason ?? 'audit_not_run',
            featureFlags,
            strict,
            details: { auditStatus },
        });
    }

    const rollback = slice.getRollbackBlockers({
        db,
        featureFlags,
        phase: 'writes',
        persistedAuditStatus: auditStatus,
    });
    if (!rollback.ok) {
        return blockedWriteState({
            reason: rollback.blockers[0]?.code ?? 'managed_media_write_blocked',
            featureFlags,
            strict,
            details: { auditStatus, rollback },
        });
    }

    return { ok: true, db, featureFlags, migrationStatus, auditStatus, sliceKey: slice.key } as const;
}

export function assertCompatibilityPath(directories: Directories, compatibilityPath: string) {
    const normalized = normalizePath(compatibilityPath);
    const root = path.resolve(directories.root);
    const absolute = path.resolve(root, normalized);
    if (!normalized || path.isAbsolute(compatibilityPath) || (absolute !== root && !absolute.startsWith(`${root}${path.sep}`))) {
        throw new Error(`Managed media compatibility path escapes user root: ${compatibilityPath}`);
    }
    return { normalized, absolute };
}

export function getContentsBuffer(contents: unknown) {
    if (Buffer.isBuffer(contents)) {
        return contents;
    }
    if (contents instanceof Uint8Array) {
        return Buffer.from(contents);
    }
    if (typeof contents === 'string') {
        return fs.readFileSync(contents);
    }
    throw new Error('Managed media contents must be a buffer, Uint8Array, or source path');
}

export function projectCompatibilityFile({ managedPath, compatibilityPath }: ProjectionFile) {
    fs.mkdirSync(path.dirname(compatibilityPath), { recursive: true });
    const stagedPath = `${compatibilityPath}.${uuidv4()}.projection`;
    fs.copyFileSync(managedPath, stagedPath);
    fs.renameSync(stagedPath, compatibilityPath);
}

export function createRepairKey(operation: string, referenceId: string) {
    return `managed_media:${operation}:${referenceId}:${uuidv4()}`;
}

export function getReferenceAndManagedPath(db: DatabaseSync, directories: Directories, compatibilityPath: string) {
    const reference = getCanonicalManagedMediaReference(db, compatibilityPath);
    if (!reference) {
        return { reference: null, managedPath: null };
    }
    const managedPath = path.resolve(directories.storage, reference.managedRelativePath);
    const storageRoot = path.resolve(directories.storage);
    if (managedPath !== storageRoot && !managedPath.startsWith(`${storageRoot}${path.sep}`)) {
        throw new Error(`Managed media path escapes storage root: ${reference.managedRelativePath}`);
    }
    return { reference, managedPath };
}

export function saveProjectionRepair(db: DatabaseSync, { repairKey, reference, operation, compatibilityPath, previousCompatibilityPath = null, reason, nowMs }: { repairKey: string | null; reference: Reference; operation: string; compatibilityPath: string; previousCompatibilityPath?: string | null; reason: string; nowMs: number }) {
    recordCanonicalManagedMediaRepair(db, {
        repairKey,
        blobId: reference?.blobId ?? null,
        mediaReferenceId: reference?.id ?? null,
        operation,
        reason,
        details: {
            compatibilityPath,
            previousCompatibilityPath,
            managedRelativePath: reference?.managedRelativePath ?? null,
        },
        nowMs,
    });
}
