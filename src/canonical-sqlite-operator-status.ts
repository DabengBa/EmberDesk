import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { UserDirectoryList } from './user-types.ts';

import { getPersistedCanonicalAuditStatus } from './canonical-sqlite-shadow-import.ts';
import {
    buildCanonicalRollbackBlockers,
} from './canonical-sqlite-rollout-contract.ts';
import {
    getCanonicalBackupRestoreReadiness,
    getDefaultCanonicalStorageSliceRegistry,
    listCanonicalStorageSliceKeys,
} from './canonical-storage-slice-registry.ts';
import {
    listOpenWorldInfoProjectionRepairs,
} from './endpoints/world-info-store.ts';
import {
    listOpenSettingsProjectionRepairs,
} from './endpoints/settings-store.ts';
import {
    listOpenSecretProjectionRepairs,
} from './endpoints/canonical-secrets-store.ts';

type Registry = ReturnType<typeof getDefaultCanonicalStorageSliceRegistry>;
type Blocker = { code: string | null; severity?: string; details?: { repairCount?: number; repairKeys?: string[]; illegalFlags?: string[]; sliceKey?: string | null; auditReason?: string | null; auditBlocking?: boolean } };
type RollbackResult = { ok: boolean; phase: string; blockers: Blocker[] };

export function explainCanonicalRolloutBlockers({
    db,
    featureFlags,
    phase = 'writes',
    sliceKey = null,
    registry = getDefaultCanonicalStorageSliceRegistry(),
}: { db: DatabaseSync; featureFlags?: Record<string, unknown> | null; phase?: string; sliceKey?: string | null; registry?: Registry } = {} as { db: DatabaseSync }) {
    if (sliceKey) {
        const slice = registry.get(sliceKey);
        return slice.getRollbackBlockers({
            db,
            featureFlags: slice.getFeatureFlags(featureFlags),
            phase,
        });
    }

    const result: RollbackResult = buildCanonicalRollbackBlockers({
        db,
        featureFlags: (featureFlags ?? undefined) as NonNullable<Parameters<typeof buildCanonicalRollbackBlockers>[0]>['featureFlags'],
        persistedAuditStatus: getPersistedCanonicalAuditStatus(db),
        phase,
    });

    if (phase === 'writes' || phase === 'chatStats') {
        const worldInfoRepairs = listOpenWorldInfoProjectionRepairs(db);
        if (worldInfoRepairs.length > 0) {
            result.blockers.push({
                code: 'open_world_info_projection_repairs',
                severity: 'error',
                details: {
                    repairCount: worldInfoRepairs.length,
                    repairKeys: worldInfoRepairs.map(repair => repair.repairKey),
                },
            });
            result.ok = false;
        }
        const settingsRepairs = listOpenSettingsProjectionRepairs(db);
        if (settingsRepairs.length > 0) {
            result.blockers.push({
                code: 'open_settings_projection_repairs',
                severity: 'error',
                details: {
                    repairCount: settingsRepairs.length,
                    repairKeys: settingsRepairs.map(repair => repair.repairKey),
                },
            });
            result.ok = false;
        }
        const secretRepairs = listOpenSecretProjectionRepairs(db);
        if (secretRepairs.length > 0) {
            result.blockers.push({
                code: 'open_secret_projection_repairs',
                severity: 'error',
                details: {
                    repairCount: secretRepairs.length,
                    repairKeys: secretRepairs.map(repair => repair.repairKey),
                },
            });
            result.ok = false;
        }
    }

    return result;
}

function sanitizeRepairKeys(repairs: { repairKey: unknown }[] | null | undefined) {
    return (repairs ?? []).map(repair => String(repair.repairKey));
}

function summarizeSliceStatus({
    slice,
    db,
    directories,
    featureFlags,
    phase,
}: { slice: ReturnType<Registry['get']> & { authorityMode?: string }; db: DatabaseSync; directories: UserDirectoryList; featureFlags: Record<string, unknown> | null; phase: string }) {
    const flagSnapshot = slice.getFeatureFlagSnapshot?.(featureFlags) ?? {
        featureFlags: slice.getFeatureFlags(featureFlags),
        sources: {},
        resolution: { ok: true, reasonCode: null },
    };
    const sliceFlags = flagSnapshot.featureFlags;
    const migration = slice.getMigrationReadiness(db);
    const audit = getPersistedCanonicalAuditStatus(db, { scope: slice.auditScope });
    const openRepairs = slice.listOpenRepairs(db) ?? [];
    const rollback = slice.getRollbackBlockers({
        db,
        featureFlags: sliceFlags,
        phase,
        persistedAuditStatus: audit,
    });
    const backupManagedPaths = slice.getBackupManagedPaths(directories);
    // Per-slice path presence only. Full backup/restore readiness is top-level.
    const missingPaths = backupManagedPaths.filter(managedPath => {
        try {
            return !fs.existsSync(managedPath as string);
        } catch {
            return true;
        }
    });
    const backup = {
        managedPathCount: backupManagedPaths.length,
        managedPathsPresent: missingPaths.length === 0,
        ready: missingPaths.length === 0,
        blockers: missingPaths.map(pathValue => ({
            code: 'missing_managed_path',
            details: { path: pathValue, sliceKey: slice.key },
        })),
    };

    const enabled = !!sliceFlags.enabled;
    const ready = enabled
        && flagSnapshot.resolution.ok
        && !!migration?.ok
        && !audit.blocking
        && openRepairs.length === 0
        && rollback.ok;

    return {
        key: slice.key,
        auditScope: slice.auditScope,
        authorityMode: slice.authorityMode ?? 'cutover_capable',
        enabled,
        featureFlags: {
            enabled: !!sliceFlags.enabled,
            shadowImport: !!sliceFlags.shadowImport,
            reads: !!sliceFlags.reads,
            writes: !!sliceFlags.writes,
            ...(Object.prototype.hasOwnProperty.call(sliceFlags, 'chatStats')
                ? { chatStats: !!sliceFlags.chatStats }
                : {}),
            strict: !!sliceFlags.strict,
        },
        flagSources: flagSnapshot.sources,
        flagResolution: {
            ok: !!flagSnapshot.resolution.ok,
            reasonCode: flagSnapshot.resolution.reasonCode ?? null,
            blockers: flagSnapshot.resolution.ok
                ? []
                : [{
                    code: flagSnapshot.resolution.reasonCode ?? 'invalid_slice_flag_configuration',
                    severity: 'error',
                    details: { sliceKey: slice.key },
                }],
        },
        migration: {
            ok: !!migration?.ok,
            currentVersion: migration?.currentVersion ?? null,
            targetVersion: migration?.targetVersion ?? null,
            blockedReason: migration?.blockedReason ?? null,
        },
        audit: {
            scope: slice.auditScope,
            ok: !audit.blocking,
            blocking: !!audit.blocking,
            reason: audit.reason ?? null,
            status: audit.status ?? null,
            driftCount: audit.driftCount ?? 0,
            errorCount: audit.errorCount ?? 0,
            entryCount: audit.entryCount ?? 0,
            auditedAtMs: audit.auditedAtMs ?? null,
        },
        openRepairCount: openRepairs.length,
        openRepairKeys: sanitizeRepairKeys(openRepairs),
        rollback: {
            ok: !!rollback.ok,
            phase: rollback.phase ?? phase,
            blockers: (rollback.blockers ?? []).map((blocker: Blocker) => ({
                code: blocker.code,
                severity: blocker.severity ?? 'error',
                details: {
                    ...(blocker.details?.repairCount != null
                        ? { repairCount: blocker.details.repairCount }
                        : {}),
                    ...(Array.isArray(blocker.details?.repairKeys)
                        ? { repairKeys: blocker.details.repairKeys }
                        : {}),
                    ...(blocker.details?.illegalFlags
                        ? { illegalFlags: blocker.details.illegalFlags }
                        : {}),
                    ...(blocker.details?.sliceKey
                        ? { sliceKey: blocker.details.sliceKey }
                        : {}),
                    ...(blocker.details?.auditReason != null
                        ? { auditReason: blocker.details.auditReason }
                        : {}),
                    ...(blocker.details?.auditBlocking != null
                        ? { auditBlocking: !!blocker.details.auditBlocking }
                        : {}),
                },
            })),
        },
        backup,
        ready,
    };
}

/**
 * Machine-readable operator status for all registered slices.
 * Never includes repair details, card JSON, secrets, or file bodies.
 */
export function getCanonicalStorageControlPlaneStatus({
    handle,
    directories,
    db,
    featureFlags = null,
    phase = 'writes',
    sliceKeys = null,
    registry = getDefaultCanonicalStorageSliceRegistry(),
    managedFileManifest = null,
}: { handle?: string; directories: UserDirectoryList; db: DatabaseSync; featureFlags?: Record<string, unknown> | null; phase?: string; sliceKeys?: string[] | null; registry?: Registry; managedFileManifest?: unknown } = {} as { directories: UserDirectoryList; db: DatabaseSync }) {
    const keys: string[] = sliceKeys?.length
        ? sliceKeys
        : listCanonicalStorageSliceKeys(registry);
    const slices = keys.map(key => summarizeSliceStatus({
        slice: registry.get(key),
        db,
        directories,
        featureFlags,
        phase,
    }));

    // JS-inferred defaults on the registry can be narrower than its runtime contract.
    const getBackupReadiness = getCanonicalBackupRestoreReadiness as (options: { directories: UserDirectoryList; db: DatabaseSync; registry: Registry; managedFileManifest: unknown }) => { ready: boolean; ok: boolean; managedFileManifestVersion: unknown; blockers: { code: string; severity: string; details?: object }[] };
    const backupRestore = getBackupReadiness({
        directories,
        db,
        registry,
        managedFileManifest,
    });

    return {
        handle: handle ?? null,
        phase,
        sliceKeys: keys,
        slices,
        backupRestore: {
            ready: backupRestore.ready,
            ok: backupRestore.ok,
            mutatesData: false,
            managedFileManifestVersion: backupRestore.managedFileManifestVersion,
            blockers: backupRestore.blockers.map(blocker => ({
                code: blocker.code,
                severity: blocker.severity,
                details: blocker.details ?? {},
            })),
        },
        ok: slices.every(slice => slice.ready),
    };
}
