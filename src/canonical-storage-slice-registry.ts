import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { registerDefaultCanonicalStorageSliceRegistry, getCanonicalSliceFlagContractStatus } from './canonical-sqlite-rollout-contract.ts';
import {
    assertSliceDescriptor,

    createCharacterSlice,
    createWorldInfoSlice,
    createSettingsSlice,
    createSecretsSlice,
    createManagedMediaSlice,
    createChatsSlice,
    createPresetsSlice,
    type Directories,
    type Manifest,
    type Slice,
    type SliceRunners,
    type Registry,
    type BuiltinRegistry,
    type BuiltinSliceKey,
    type BuiltinSlice,
} from './canonical-storage-slice-registry-descriptors.ts';

export function createCanonicalStorageSliceRegistry(options: { registerDefaults: true }): BuiltinRegistry;
export function createCanonicalStorageSliceRegistry(options?: { registerDefaults?: boolean }): Registry;
export function createCanonicalStorageSliceRegistry({ registerDefaults = false } = {}): Registry {
    const slices = new Map<string, Slice>();
    const runners = new Map<string, SliceRunners>();

    function register(descriptor: unknown) {
        assertSliceDescriptor(descriptor);
        if (slices.has(descriptor.key)) {
            throw new Error(`Duplicate canonical storage slice key: ${descriptor.key}`);
        }
        const frozen = Object.freeze({ ...descriptor });
        slices.set(descriptor.key, frozen);
        return frozen;
    }

    function get(key: string) {
        const slice = slices.get(key);
        if (!slice) {
            throw new Error(`Unknown canonical storage slice: ${key}`);
        }
        return slice;
    }

    function has(key: string) {
        return slices.has(key);
    }

    function list() {
        return Array.from(slices.values());
    }

    function keys() {
        return Array.from(slices.keys());
    }

    function setRunners(key: string, runner: SliceRunners) {
        if (!slices.has(key)) {
            throw new Error(`Unknown canonical storage slice: ${key}`);
        }
        if (!runner || typeof runner !== 'object') {
            throw new Error(`Canonical storage slice runners required for: ${key}`);
        }
        runners.set(key, {
            runAudit: typeof runner.runAudit === 'function' ? runner.runAudit : null,
            runRepair: typeof runner.runRepair === 'function' ? runner.runRepair : null,
        });
    }

    function getRunners(key: string) {
        return runners.get(key) ?? null;
    }

    const registry = Object.freeze({
        register,
        get,
        has,
        list,
        keys,
        setRunners,
        getRunners,
    });

    if (registerDefaults) {
        register(createCharacterSlice());
        register(createWorldInfoSlice());
        register(createSettingsSlice());
        register(createSecretsSlice());
        register(createManagedMediaSlice());
        register(createChatsSlice());
        register(createPresetsSlice());
    }

    return registry;
}

let defaultRegistry: BuiltinRegistry | null = null;

export function getDefaultCanonicalStorageSliceRegistry() {
    if (!defaultRegistry) {
        // Default registration installs these built-ins and duplicate keys are
        // rejected, unlike an arbitrary caller-supplied registry.
        defaultRegistry = createCanonicalStorageSliceRegistry({ registerDefaults: true });
        registerDefaultCanonicalStorageSliceRegistry(defaultRegistry);
    }
    return defaultRegistry;
}

// Eagerly register defaults so sliceKey-based blocker resolution works without
// an explicit getDefault call.
getDefaultCanonicalStorageSliceRegistry();


export function listCanonicalStorageSliceKeys(registry: ReturnType<typeof createCanonicalStorageSliceRegistry> = getDefaultCanonicalStorageSliceRegistry()) {
    return registry.keys();
}

export function getCanonicalStorageSlice<K extends BuiltinSliceKey>(key: K, registry?: BuiltinRegistry): BuiltinSlice<K>;
export function getCanonicalStorageSlice(key: string, registry?: ReturnType<typeof createCanonicalStorageSliceRegistry>): Slice;
export function getCanonicalStorageSlice(key: string, registry: ReturnType<typeof createCanonicalStorageSliceRegistry> = getDefaultCanonicalStorageSliceRegistry()): Slice {
    return registry.get(key);
}

export {
    getCanonicalSliceFlagContractStatus,
};
export { CHARACTER_AUDIT_SCOPE, REQUIRED_SLICE_FIELDS } from './canonical-storage-slice-registry-descriptors.ts';

export const MANAGED_FILE_MANIFEST_VERSION = 1;

/**
 * Build a backup manifest description for operator tooling.
 * Records inventory only; does not copy or rewrite files.
 */
export function buildCanonicalBackupManifest({
    directories,
    db = null,
    registry = getDefaultCanonicalStorageSliceRegistry(),
    createdAtMs = Date.now(),
    schemaVersion = null,
}: { directories?: Directories; db?: DatabaseSync | null; registry?: ReturnType<typeof createCanonicalStorageSliceRegistry>; createdAtMs?: number; schemaVersion?: number | null } = {}) {
    const slices = listCanonicalStorageSliceKeys(registry).map(key => {
        const slice = registry.get(key);
        const migration = db ? slice.getMigrationReadiness(db) : null;
        const managedPaths = slice.getBackupManagedPaths(directories);
        return {
            key: slice.key,
            auditScope: slice.auditScope,
            schemaVersion: migration?.currentVersion ?? null,
            managedPaths: managedPaths.map(managedPath => ({
                path: managedPath,
                exists: !!managedPath && fs.existsSync(managedPath),
            })),
        };
    });

    return {
        schemaVersion: schemaVersion
            ?? (db ? registry.get(listCanonicalStorageSliceKeys(registry)[0]).getMigrationReadiness(db).currentVersion : null),
        managedFileManifestVersion: MANAGED_FILE_MANIFEST_VERSION,
        createdAtMs: Number(createdAtMs),
        slices,
    };
}

/**
 * Readiness for backup/restore of database + managed files.
 * Never mutates files or the database.
 */
export function getCanonicalBackupRestoreReadiness({
    directories,
    db = null,
    registry = getDefaultCanonicalStorageSliceRegistry(),
    managedFileManifest = null,
}: { directories?: Directories; db?: DatabaseSync | null; registry?: ReturnType<typeof createCanonicalStorageSliceRegistry>; managedFileManifest?: Manifest | null } = {}) {
    const expected = buildCanonicalBackupManifest({
        directories,
        db,
        registry,
    });
    const blockers = [];

    if (!directories?.storage || !fs.existsSync(directories.storage)) {
        blockers.push({
            code: 'missing_storage_root',
            severity: 'error',
            details: { path: directories?.storage ?? null },
        });
    }

    for (const slice of expected.slices) {
        for (const managed of slice.managedPaths) {
            if (!managed.exists) {
                blockers.push({
                    code: 'missing_managed_path',
                    severity: 'error',
                    details: {
                        sliceKey: slice.key,
                        path: managed.path,
                    },
                });
            }
        }
    }

    if (managedFileManifest == null) {
        blockers.push({
            code: 'missing_managed_file_manifest',
            severity: 'error',
            details: {
                expectedVersion: MANAGED_FILE_MANIFEST_VERSION,
            },
        });
    } else {
        const version = Number(managedFileManifest.managedFileManifestVersion
            ?? managedFileManifest.version
            ?? NaN);
        if (version !== MANAGED_FILE_MANIFEST_VERSION) {
            blockers.push({
                code: 'managed_file_manifest_version_mismatch',
                severity: 'error',
                details: {
                    expectedVersion: MANAGED_FILE_MANIFEST_VERSION,
                    actualVersion: Number.isFinite(version) ? version : null,
                },
            });
        }

        const declaredPaths = new Set();
        for (const slice of managedFileManifest.slices ?? []) {
            for (const managed of slice.managedPaths ?? []) {
                declaredPaths.add(managed.path);
            }
        }
        for (const slice of expected.slices) {
            for (const managed of slice.managedPaths) {
                if (!declaredPaths.has(managed.path)) {
                    blockers.push({
                        code: 'managed_file_manifest_incomplete',
                        severity: 'error',
                        details: {
                            sliceKey: slice.key,
                            path: managed.path,
                        },
                    });
                }
            }
        }
    }

    return {
        ok: blockers.length === 0,
        ready: blockers.length === 0,
        managedFileManifestVersion: MANAGED_FILE_MANIFEST_VERSION,
        expectedManifest: expected,
        providedManifest: managedFileManifest,
        blockers,
        mutatesData: false,
    };
}
