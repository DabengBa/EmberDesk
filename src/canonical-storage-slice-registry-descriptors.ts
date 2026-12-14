import path from 'node:path';
import {
    getCanonicalSliceProjectionMode,
    getCanonicalSqliteFeatureFlags,
    getCanonicalStorageSliceFeatureFlagSnapshot,
} from './storage-feature-flags.ts';
import { getCanonicalMigrationStatus } from './canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus } from './canonical-sqlite-shadow-import.ts';
import { WORLD_INFO_AUDIT_SCOPE } from './canonical-world-info-shadow-import.ts';
import { WORLD_PROJECTION_INTENT_PREFIX } from './canonical-world-info-projection.ts';
import { SETTINGS_AUDIT_SCOPE } from './canonical-settings-shadow-import.ts';
import { CANONICAL_SECRETS_AUDIT_SCOPE } from './canonical-secrets-shadow-import.ts';
import { MANAGED_MEDIA_AUDIT_SCOPE } from './canonical-managed-media-shadow-import.ts';
import { CANONICAL_CHAT_AUDIT_SCOPE } from './canonical-chat-shadow-import.ts';
import { PRESETS_AUDIT_SCOPE } from './canonical-presets-shadow-import.ts';
import {
    buildCanonicalSliceRollbackBlockers,
    listOpenProjectionRepairs,
} from './canonical-sqlite-rollout-contract.ts';
import { listOpenWorldInfoProjectionRepairs } from './endpoints/world-info-store.ts';
import { listOpenSettingsProjectionRepairs } from './endpoints/settings-store.ts';
import { listOpenSecretProjectionRepairs } from './endpoints/canonical-secrets-store.ts';
import { listOpenCanonicalManagedMediaRepairs } from './endpoints/canonical-managed-media-store.ts';
import { listOpenCanonicalChatProjectionRepairs } from './endpoints/canonical-chat-write-service.ts';
import type { DatabaseSync } from 'node:sqlite';

export type Directories = { root?: string; storage?: string; characters?: string; chats?: string; groupChats?: string; worlds?: string; backgrounds?: string; assets?: string; avatars?: string; files?: string; userImages?: string };
export type FeatureFlags = { enabled: boolean; shadowImport: boolean; reads: boolean; writes: boolean; strict: boolean; chatStats?: boolean };
export type FlagOverrides = object | null;
export type FlagSnapshot = { featureFlags: FeatureFlags; sources: Record<string, string>; resolution: { ok: boolean; reasonCode: string | null } };
export type AuditStatus = { blocking: boolean; reason?: string | null };
export type RollbackOptions = { db?: DatabaseSync; featureFlags?: FlagOverrides; phase?: string; persistedAuditStatus?: AuditStatus | null; allowProtocolPending?: boolean };
export type RollbackResult = { ok: boolean; phase: string; sliceKey: string; blockers: { code: string; severity: string; details: { sliceKey?: string; illegalFlags?: string[]; auditReason?: string | null; auditBlocking?: boolean; repairCount?: number; repairKeys?: string[]; protocolPendingCount?: number } }[] };
// Without a database, an explicit audit avoids the lookup. Presets have no
// repair table; other slices check repairs on writes, and characters also on
// chatStats. Arbitrary descriptors do not inherit these guarantees.
type UnsafeRepairPhase<K extends BuiltinSliceKey> = 'characters' extends K ? 'writes' | 'chatStats' : 'writes';
type NoDbRollbackOptions<K extends BuiltinSliceKey, P extends string> = Omit<RollbackOptions, 'db' | 'phase' | 'persistedAuditStatus'> & {
    db?: null | undefined;
    persistedAuditStatus: AuditStatus;
} & ([K] extends ['presets']
    ? { phase?: string }
    : { phase: P & (Extract<UnsafeRepairPhase<K>, P> extends never ? unknown : never) });
type RollbackBlockers<K extends BuiltinSliceKey> = <P extends string>(options: (RollbackOptions & { db: DatabaseSync }) | NoDbRollbackOptions<K, P>) => RollbackResult;
export type Slice = {
    key: string; flagKey: string; auditScope: string;
    authorityMode?: string;
    listOpenRepairs: (db: DatabaseSync) => { repairKey: string }[];
    getFeatureFlags: (overrides?: FlagOverrides) => Partial<FeatureFlags>;
    getFeatureFlagSnapshot: (overrides?: FlagOverrides) => Omit<FlagSnapshot, 'featureFlags'> & { featureFlags: Partial<FeatureFlags> };
    getAuditTrackingFeatureFlags: () => Partial<FeatureFlags>;
    getMigrationReadiness: (db: DatabaseSync) => Partial<ReturnType<typeof getCanonicalMigrationStatus>>;
    getRollbackBlockers: (options: RollbackOptions & { db: DatabaseSync }) => RollbackResult;
    getBackupManagedPaths: (directories?: Directories) => string[];
    getProjectionMode?: () => string;
};
// Runners are an open JS extension point with slice-specific input/output
// shapes. Registration checks callability and the operator invokes them.
export type SliceRunners = { runAudit?: Function | null; runRepair?: Function | null };
export type Manifest = { managedFileManifestVersion?: unknown; version?: unknown; slices?: { managedPaths?: { path?: unknown }[] }[] };
export type BuiltinSliceKey = 'characters' | 'world_info' | 'settings' | 'secrets' | 'managed_media' | 'chats' | 'presets';
export type BuiltinSlice<K extends BuiltinSliceKey> = Omit<Slice, 'getProjectionMode' | 'getFeatureFlags' | 'getFeatureFlagSnapshot' | 'getAuditTrackingFeatureFlags' | 'getMigrationReadiness' | 'getRollbackBlockers'> & {
    getRollbackBlockers: RollbackBlockers<K>;
    getProjectionMode: () => string;
    getFeatureFlags: (overrides?: FlagOverrides) => FeatureFlags;
    getFeatureFlagSnapshot: (overrides?: FlagOverrides) => FlagSnapshot;
    getAuditTrackingFeatureFlags: () => FeatureFlags;
    getMigrationReadiness: (db: DatabaseSync) => ReturnType<typeof getCanonicalMigrationStatus>;
};
export type Registry = Readonly<{
    register: (descriptor: unknown) => Readonly<Slice>;
    get: (key: string) => Slice;
    has: (key: string) => boolean;
    list: () => Slice[];
    keys: () => string[];
    setRunners: (key: string, runner: SliceRunners) => void;
    getRunners: (key: string) => SliceRunners | null;
}>;
// Only registries created with defaults have protected built-in keys.
declare const builtinRegistryBrand: unique symbol;
export type BuiltinRegistry = Omit<Registry, 'get'> & {
    readonly [builtinRegistryBrand]: true;
    get<K extends BuiltinSliceKey>(key: K): BuiltinSlice<K>;
    get(key: string): Slice;
};

export const REQUIRED_SLICE_FIELDS = Object.freeze([
    'key',
    'flagKey',
    'auditScope',
    'listOpenRepairs',
    'getFeatureFlags',
    'getFeatureFlagSnapshot',
    'getAuditTrackingFeatureFlags',
    'getMigrationReadiness',
    'getRollbackBlockers',
    'getBackupManagedPaths',
]);

export const CHARACTER_AUDIT_SCOPE = 'character_metadata_and_chat_stats';

export function assertSliceDescriptor(descriptor: unknown): asserts descriptor is Slice {
    if (!descriptor || typeof descriptor !== 'object') {
        throw new Error('Canonical storage slice descriptor is required.');
    }

    const missing = REQUIRED_SLICE_FIELDS.filter(field => {
        const value = (descriptor as Record<string, unknown>)[field];
        if (field === 'key' || field === 'flagKey' || field === 'auditScope') {
            return typeof value !== 'string' || value.length === 0;
        }
        return typeof value !== 'function';
    });

    if (missing.length > 0) {
        throw new Error(`Canonical storage slice is missing required capabilities: ${missing.join(', ')}`);
    }
}

export function createSliceChecks({ key, auditScope, flags, listOpenRepairs, openRepairCode }: {
    key: BuiltinSliceKey;
    auditScope: string;
    flags: ReturnType<typeof createSliceFlagCapabilities>;
    listOpenRepairs: Slice['listOpenRepairs'];
    openRepairCode: string;
}) {
    return {
        key,
        ...flags,
        auditScope,
        listOpenRepairs,
        getMigrationReadiness(db: DatabaseSync) {
            return getCanonicalMigrationStatus(db);
        },
        getRollbackBlockers({
            db,
            featureFlags = null,
            phase = 'writes',
            persistedAuditStatus = null,
            allowProtocolPending = false,
        }: RollbackOptions = {}) {
            return buildCanonicalSliceRollbackBlockers({
                db,
                sliceKey: key,
                featureFlags: flags.getFeatureFlags(featureFlags),
                phase,
                persistedAuditStatus: persistedAuditStatus
                    ?? getPersistedCanonicalAuditStatus(db as DatabaseSync, { scope: auditScope }),
                listOpenRepairs,
                openRepairCode,
                includeChatStatsPhase: key === 'characters',
                ...(key === 'world_info' ? { allowProtocolPending, protocolRepairPrefix: WORLD_PROJECTION_INTENT_PREFIX } : {}),
            });
        },
    };
}

export function createSliceFlagCapabilities({
    flagKey,
    supportsChatStats = false,
    fallbackToGlobal = true,
}: { flagKey: string; supportsChatStats?: boolean; fallbackToGlobal?: boolean }) {
    const getFeatureFlagSnapshot = (overrides: FlagOverrides = null) => getCanonicalStorageSliceFeatureFlagSnapshot({
        flagKey,
        supportsChatStats,
        fallbackToGlobal,
        overrides,
    }) as FlagSnapshot;
    return {
        flagKey,
        getFeatureFlagSnapshot,
        getFeatureFlags(overrides: FlagOverrides = null) {
            return getFeatureFlagSnapshot(overrides).featureFlags;
        },
        getProjectionMode: getCanonicalSliceProjectionMode,
        getAuditTrackingFeatureFlags() {
            const featureFlags = getFeatureFlagSnapshot().featureFlags;
            return featureFlags.enabled || !fallbackToGlobal
                ? featureFlags
                : getCanonicalSqliteFeatureFlags();
        },
    };
}

export function createCharacterSlice() {
    const flags = createSliceFlagCapabilities({
        flagKey: 'characters',
        supportsChatStats: true,

    });
    return {
        ...createSliceChecks({
            key: 'characters',
            flags,
            auditScope: CHARACTER_AUDIT_SCOPE,
            listOpenRepairs: listOpenProjectionRepairs,
            openRepairCode: 'open_projection_repairs',
        }),
        getBackupManagedPaths(directories?: Directories) {
            return [
                directories?.characters ?? null,
                directories?.chats ?? null,
            ].filter(Boolean);
        },
    };
}

export function createWorldInfoSlice() {
    const flags = createSliceFlagCapabilities({ flagKey: 'worldInfo' });
    return {
        ...createSliceChecks({
            key: 'world_info',
            flags,
            auditScope: WORLD_INFO_AUDIT_SCOPE,
            listOpenRepairs: listOpenWorldInfoProjectionRepairs,
            openRepairCode: 'open_world_info_projection_repairs',
        }),
        getBackupManagedPaths(directories?: Directories) {
            return [
                directories?.worlds ?? null,
            ].filter(Boolean);
        },
    };
}

export function createSettingsSlice() {
    const flags = createSliceFlagCapabilities({ flagKey: 'settings' });
    return {
        ...createSliceChecks({
            key: 'settings',
            flags,
            auditScope: SETTINGS_AUDIT_SCOPE,
            listOpenRepairs: listOpenSettingsProjectionRepairs,
            openRepairCode: 'open_settings_projection_repairs',
        }),
        getBackupManagedPaths() {
            // settings.json is not a runtime artifact anymore: backups and
            // restores run through canonical snapshots/exports, so there are
            // no slice-managed paths to verify.
            return [];
        },
    };
}

export function createPresetsSlice() {
    const flags = createSliceFlagCapabilities({ flagKey: 'presets' });
    return {
        ...createSliceChecks({
            key: 'presets',
            flags,
            auditScope: PRESETS_AUDIT_SCOPE,
            // Presets never had a projection era or repair table.
            listOpenRepairs: () => [],
            openRepairCode: 'open_preset_repairs',
        }),
        getBackupManagedPaths() {
            // Preset files are a one-shot migration input only; backups run
            // through canonical payloads, so there are no managed paths.
            return [];
        },
    };
}

export function createSecretsSlice() {
    const flags = createSliceFlagCapabilities({ flagKey: 'secrets' });
    return {
        ...createSliceChecks({
            key: 'secrets',
            flags,
            auditScope: CANONICAL_SECRETS_AUDIT_SCOPE,
            listOpenRepairs: listOpenSecretProjectionRepairs,
            openRepairCode: 'open_secret_projection_repairs',
        }),
        getBackupManagedPaths(directories?: Directories) {
            if (!directories?.root) {
                return [];
            }
            return [path.join(directories.root, 'secrets.json')];
        },
    };
}

export function createManagedMediaSlice() {
    const flags = createSliceFlagCapabilities({
        flagKey: 'managedMedia',

    });
    return {
        ...createSliceChecks({
            key: 'managed_media',
            flags,
            auditScope: MANAGED_MEDIA_AUDIT_SCOPE,
            listOpenRepairs: listOpenCanonicalManagedMediaRepairs,
            openRepairCode: 'open_managed_media_repairs',
        }),
        getBackupManagedPaths(directories?: Directories) {
            return [
                directories?.backgrounds ?? null,
                directories?.assets ?? null,
                directories?.avatars ?? null,
                directories?.files ?? null,
                directories?.userImages ?? null,
                directories?.storage ? path.join(directories.storage, 'managed-media') : null,
            ].filter(Boolean);
        },
    };
}

export function createChatsSlice() {
    const flags = createSliceFlagCapabilities({ flagKey: 'chats' });
    return {
        ...createSliceChecks({
            key: 'chats',
            flags,
            auditScope: CANONICAL_CHAT_AUDIT_SCOPE,
            listOpenRepairs: listOpenCanonicalChatProjectionRepairs,
            openRepairCode: 'open_chat_projection_repairs',
        }),
        authorityMode: 'canonical',
        getBackupManagedPaths(directories?: Directories) {
            return [
                directories?.chats ?? null,
                directories?.groupChats ?? null,
            ].filter(Boolean);
        },
    };
}
