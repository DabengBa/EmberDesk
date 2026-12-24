import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { UserDirectoryList } from './user-types.ts';

import { sync as writeFileAtomicSync } from 'write-file-atomic';

import { invalidateCanonicalAuditStatus, auditCanonicalShadowImport } from './canonical-sqlite-shadow-import.ts';
import { auditCanonicalWorldInfoShadowImport, WORLD_INFO_AUDIT_SCOPE } from './canonical-world-info-shadow-import.ts';
import { auditCanonicalSettingsShadowImport } from './canonical-settings-shadow-import.ts';
import { auditCanonicalManagedMediaShadowImport } from './canonical-managed-media-shadow-import.ts';
import {
    auditCanonicalChatShadowImport,
    CANONICAL_CHAT_AUDIT_SCOPE,
} from './canonical-chat-shadow-import.ts';
import { recordImportLedgerEntry } from './canonical-import-ledger.ts';
import { listOpenProjectionRepairs } from './canonical-sqlite-rollout-contract.ts';
import { replayWorldProjection } from './canonical-world-info-projection.ts';
import { repairCanonicalManagedMediaProjection } from './endpoints/canonical-managed-media-write-service.ts';
import {
    auditCanonicalSecretsShadowImport,
    CANONICAL_SECRETS_AUDIT_SCOPE,
    getCanonicalSecretsProjection,
} from './canonical-secrets-shadow-import.ts';
import {
    listOpenWorldInfoProjectionRepairs,
} from './endpoints/world-info-store.ts';
import {
    listOpenSettingsProjectionRepairs,
    resolveSettingsProjectionRepair,
} from './endpoints/settings-store.ts';
import {
    listOpenSecretProjectionRepairs,
    resolveSecretProjectionRepair,
} from './endpoints/canonical-secrets-store.ts';
import { listOpenCanonicalManagedMediaRepairs } from './endpoints/canonical-managed-media-store.ts';
import { listOpenCanonicalChatProjectionRepairs } from './endpoints/canonical-chat-store.ts';
import { getCanonicalStorageSlice, getDefaultCanonicalStorageSliceRegistry } from './canonical-storage-slice-registry.ts';
import { repairSingleCanonicalChatProjection } from './canonical-sqlite-operator-chat-repair.ts';
import {
    createSnapshotBuilder,
    toRequestedRepairKeySet,
    buildMissingRepairResults,
    repairSingleProjection,
} from './canonical-sqlite-operator.ts';
import type { CharacterRepair, WorldRepair, RepairResult, RepairOptions, AuditOptions, Registry } from './canonical-sqlite-operator.ts';
import { toSafeString } from './object-utils.ts';
export { rebuildCanonicalChatStats } from './canonical-sqlite-operator-chat-stats.ts';

export const listCanonicalRepairs = listOpenProjectionRepairs;
export const listCanonicalWorldInfoRepairs = listOpenWorldInfoProjectionRepairs;
export const listCanonicalManagedMediaRepairs = listOpenCanonicalManagedMediaRepairs;
export const listCanonicalChatRepairs = listOpenCanonicalChatProjectionRepairs;

export async function runCanonicalAudit({ handle, directories, db, auditedAtMs = Date.now() }: AuditOptions) {
    return auditCanonicalShadowImport({
        handle,
        directories,
        db,
        buildSnapshotRow: createSnapshotBuilder(),
        auditedAtMs,
        projection: getCanonicalStorageSlice('characters').getProjectionMode(),
    });
}

async function runCanonicalChatAudit({ handle, directories, db, auditedAtMs = Date.now() }: NonNullable<Parameters<typeof auditCanonicalChatShadowImport>[0]>) {
    return auditCanonicalChatShadowImport({
        handle,
        directories,
        db,
        auditedAtMs,
        projection: getCanonicalStorageSlice('chats').getProjectionMode(),
    });
}

export async function runCanonicalWorldInfoAudit({ handle, directories, db, auditedAtMs = Date.now() }: AuditOptions) {
    return auditCanonicalWorldInfoShadowImport({
        handle,
        directories,
        db,
        auditedAtMs,
        projection: getCanonicalStorageSlice('world_info').getProjectionMode(),
    });
}

export async function repairCanonicalProjection({ db, directories, repairKeys = null, nowMs = Date.now() }: RepairOptions) {
    const requested = toRequestedRepairKeySet(repairKeys);
    const openRepairs = listOpenProjectionRepairs(db);
    const repairs = openRepairs
        .filter((repair: CharacterRepair) => !requested || requested.has(repair.repairKey));
    const results = buildMissingRepairResults(requested, openRepairs);

    for (const repair of repairs) {
        results.push(await repairSingleProjection({ db, directories, repair, nowMs }));
    }

    if (results.some(result => result.status === 'repaired')) {
        invalidateCanonicalAuditStatus(db, {
            handle: null,
            reason: 'audit_stale_after_projection_repair',
            source: 'canonical_repair:repair_projection',
        });
    }

    return {
        ok: results.every(result => result.status === 'repaired'),
        results,
    };
}

async function repairSingleWorldInfoProjection({ db, directories, repair, nowMs = Date.now() }: { db: DatabaseSync; directories: UserDirectoryList; repair: WorldRepair; nowMs?: number }): Promise<RepairResult> {
    if (!repair.repairKey.startsWith('world-path-v1:')) {
        return {
            repairKey: repair.repairKey,
            status: 'blocked',
            operation: (repair.details as { operation?: string } | null)?.operation ?? null,
            blocker: 'legacy_world_projection_repair_blocked',
        };
    }
    return replayWorldProjection(db, { directories, repairKey: repair.repairKey, nowMs });
}

export async function repairCanonicalWorldInfoProjection({ db, directories, repairKeys = null, nowMs = Date.now() }: RepairOptions) {
    const requested = toRequestedRepairKeySet(repairKeys);
    const openRepairs = listOpenWorldInfoProjectionRepairs(db);
    const repairs = openRepairs
        .filter(repair => !requested || requested.has(repair.repairKey));
    const results = buildMissingRepairResults(requested, openRepairs);

    for (const repair of repairs) {
        results.push(await repairSingleWorldInfoProjection({ db, directories, repair, nowMs }));
    }

    if (results.some(result => result.status === 'repaired')) {
        invalidateCanonicalAuditStatus(db, {
            scope: WORLD_INFO_AUDIT_SCOPE,
            handle: null,
            reason: 'audit_stale_after_world_info_projection_repair',
            source: 'canonical_repair:repair_world_info_projection',
        });
    }

    return {
        ok: results.every(result => result.status === 'repaired'),
        results,
    };
}


export async function repairCanonicalChatProjection({ db, directories, repairKeys = null, nowMs = Date.now() }: RepairOptions) {
    const requested = toRequestedRepairKeySet(repairKeys);
    const openRepairs = listOpenCanonicalChatProjectionRepairs(db);
    const repairs = openRepairs
        .filter(repair => !requested || requested.has(repair.repairKey));
    const results = [
        ...buildMissingRepairResults(requested, openRepairs),
        ...repairs.map(repair => repairSingleCanonicalChatProjection({
            db,
            directories,
            repair,
            nowMs,
        })),
    ];

    if (results.some(result => result.status === 'repaired')) {
        invalidateCanonicalAuditStatus(db, {
            scope: CANONICAL_CHAT_AUDIT_SCOPE,
            handle: null,
            reason: 'audit_stale_after_chat_projection_repair',
            source: 'canonical_repair:repair_chat_projection',
        });
    }

    return {
        ok: results.every(result => result.status === 'repaired'),
        results,
    };
}


async function runCanonicalSettingsAudit({ handle, directories, db, auditedAtMs = Date.now() }: AuditOptions) {
    return auditCanonicalSettingsShadowImport({
        handle,
        directories,
        db,
        auditedAtMs,
        projection: getCanonicalStorageSlice('settings').getProjectionMode(),
    } as Parameters<typeof auditCanonicalSettingsShadowImport>[0]);
}

async function repairCanonicalSettingsProjection({ db, directories: _directories, repairKeys = null, nowMs = Date.now() }: RepairOptions) {
    const requested = toRequestedRepairKeySet(repairKeys);
    const openRepairs = listOpenSettingsProjectionRepairs(db);
    const repairs = openRepairs
        .filter(repair => !requested || requested.has(repair.repairKey));
    const results = buildMissingRepairResults(requested, openRepairs);

    for (const repair of repairs) {
        // The settings projection was removed: there is no file to rewrite.
        // Any leftover open row is historical noise (migration v12 resolves
        // them at boot) — close it so the repair queue stays empty.
        resolveSettingsProjectionRepair(db, {
            repairKey: repair.repairKey,
            resolvedAtMs: nowMs,
        });
        results.push({
            repairKey: repair.repairKey,
            status: 'repaired',
            reason: 'projection_removed',
        });
    }

    return {
        ok: results.every(result => result.status === 'repaired' || result.status === 'skipped'),
        results,
    };
}

async function runCanonicalSecretsAudit({ handle, directories, db, auditedAtMs = Date.now() }: AuditOptions) {
    return auditCanonicalSecretsShadowImport({
        handle,
        directories,
        db,
        auditedAtMs,
        projection: getCanonicalStorageSlice('secrets').getProjectionMode(),
    });
}

export const listCanonicalSecretRepairs = listOpenSecretProjectionRepairs;

export async function repairCanonicalSecretProjection({
    db,
    directories,
    repairKeys = null,
    nowMs = Date.now(),
}: RepairOptions = {} as RepairOptions) {
    const requested = toRequestedRepairKeySet(repairKeys);
    const openRepairs = listOpenSecretProjectionRepairs(db);
    const repairs = openRepairs
        .filter(repair => !requested || requested.has(repair.repairKey));
    const results = buildMissingRepairResults(requested, openRepairs);

    for (const repair of repairs) {
        try {
            const filePath = path.join(directories.root, 'secrets.json');
            const contents = JSON.stringify(getCanonicalSecretsProjection(db), null, 4);
            writeFileAtomicSync(filePath, contents, 'utf8');
            recordImportLedgerEntry(db, {
                sliceKey: 'secrets',
                sourcePath: 'secrets.json',
                contentHash: crypto.createHash('sha256').update(contents).digest('hex'),
                origin: 'projection',
                nowMs,
            });
            resolveSecretProjectionRepair(db, {
                repairKey: repair.repairKey,
                resolvedAtMs: nowMs,
            });
            results.push({
                repairKey: repair.repairKey,
                status: 'repaired',
                operation: repair.operation,
            });
        } catch (error) {
            results.push({
                repairKey: repair.repairKey,
                status: 'failed',
                operation: repair.operation,
                errorClass: toSafeString((error as { name?: unknown } | null)?.name ?? 'Error'),
            });
        }
    }

    if (results.some(result => result.status === 'repaired')) {
        invalidateCanonicalAuditStatus(db, {
            scope: CANONICAL_SECRETS_AUDIT_SCOPE,
            handle: null,
            reason: 'audit_stale_after_secret_projection_repair',
            source: 'canonical_repair:repair_secret_projection',
        });
    }

    return {
        ok: results.every(result => result.status === 'repaired'),
        results,
    };
}

function ensureDefaultSliceRunners(registry = getDefaultCanonicalStorageSliceRegistry()) {
    if (typeof registry.setRunners !== 'function' || typeof registry.getRunners !== 'function') {
        return registry;
    }
    if (!registry.getRunners('characters')) {
        registry.setRunners('characters', {
            runAudit: runCanonicalAudit,
            runRepair: repairCanonicalProjection,
        });
    }
    if (!registry.getRunners('world_info')) {
        registry.setRunners('world_info', {
            runAudit: runCanonicalWorldInfoAudit,
            runRepair: repairCanonicalWorldInfoProjection,
        });
    }
    if (!registry.getRunners('settings')) {
        registry.setRunners('settings', {
            runAudit: runCanonicalSettingsAudit,
            runRepair: repairCanonicalSettingsProjection,
        });
    }
    if (!registry.getRunners('secrets')) {
        registry.setRunners('secrets', {
            runAudit: runCanonicalSecretsAudit,
            runRepair: repairCanonicalSecretProjection,
        });
    }
    if (!registry.getRunners('managed_media')) {
        registry.setRunners('managed_media', {
            runAudit: ({ handle, directories, db, auditedAtMs }: AuditOptions) => auditCanonicalManagedMediaShadowImport({
                handle,
                directories,
                db,
                auditedAtMs,
                projection: getCanonicalStorageSlice('managed_media').getProjectionMode(),
            }),
            runRepair: repairCanonicalManagedMediaProjection,
        });
    }
    if (!registry.getRunners('chats')) {
        registry.setRunners('chats', {
            runAudit: runCanonicalChatAudit,
            runRepair: repairCanonicalChatProjection,
        });
    }
    return registry;
}

export async function runCanonicalSliceAudit({
    sliceKey,
    handle,
    directories,
    db,
    auditedAtMs = Date.now(),
    registry = getDefaultCanonicalStorageSliceRegistry(),
}: AuditOptions & { sliceKey: string; registry?: Registry } = {} as AuditOptions & { sliceKey: string }) {
    const activeRegistry = ensureDefaultSliceRunners(registry);
    activeRegistry.get(sliceKey);
    const runners = activeRegistry.getRunners(sliceKey);
    if (typeof runners?.runAudit !== 'function') {
        throw new Error(`No audit runner registered for slice: ${sliceKey}`);
    }
    const result = await runners.runAudit({ handle, directories, db, auditedAtMs });
    return { ...result, sliceKey };
}

export async function runCanonicalSliceRepair({
    sliceKey,
    db,
    directories,
    repairKeys = null,
    nowMs = Date.now(),
    registry = getDefaultCanonicalStorageSliceRegistry(),
}: RepairOptions & { sliceKey: string; registry?: Registry } = {} as RepairOptions & { sliceKey: string }) {
    const activeRegistry = ensureDefaultSliceRunners(registry);
    activeRegistry.get(sliceKey);
    const runners = activeRegistry.getRunners(sliceKey);
    if (typeof runners?.runRepair !== 'function') {
        throw new Error(`No repair runner registered for slice: ${sliceKey}`);
    }
    const result = await runners.runRepair({ db, directories, repairKeys, nowMs });
    const requested = toRequestedRepairKeySet(repairKeys);
    const missingResults = buildMissingRepairResults(requested, activeRegistry.get(sliceKey).listOpenRepairs(db) ?? [])
        .filter(missing => !(result.results ?? []).some((entry: { repairKey: unknown }) => String(entry.repairKey) === missing.repairKey));
    if (missingResults.length === 0) {
        return { ...result, sliceKey };
    }

    return {
        ...result,
        ok: false,
        results: [...missingResults, ...(result.results ?? [])],
        sliceKey,
    };
}
