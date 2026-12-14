import {
    RETIRED_STORAGE_FLAG_NAMES,
    STORAGE_FLAG_PREFIX,
    buildGlobalOverrideFlags,
    getCanonicalSqliteFeatureFlags,
    getExplicitConfigValue,
    getStorageFlagNames,
    parseExplicitBoolean,
    warnRetiredStorageFlag,
} from './storage-feature-flags-config.ts';

export { getCanonicalSqliteFeatureFlags } from './storage-feature-flags-config.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
    return value != null && typeof value === 'object' && !Array.isArray(value);
}

function getSliceOverride(overrides: Record<string, unknown>, flagKey: string) {
    const snakeCaseFlagKey = flagKey.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
    const slices = overrides?.slices;
    if (slices !== undefined && !isRecord(slices)) {
        return { ok: false, value: null };
    }

    for (const container of [slices, overrides]) {
        if (!isRecord(container)) {
            continue;
        }
        for (const key of [flagKey, snakeCaseFlagKey]) {
            if (Object.prototype.hasOwnProperty.call(container, key)) {
                return {
                    ok: isRecord(container[key]),
                    value: container[key],
                };
            }
        }
    }

    return { ok: true, value: null };
}

function getConfiguredSliceOverride(flagKey: string): { ok: boolean; value?: unknown } {
    const slices = getExplicitConfigValue(`${STORAGE_FLAG_PREFIX}.slices`);
    if (slices.present && !isRecord(slices.value)) {
        return { ok: false };
    }

    const slice = getExplicitConfigValue(`${STORAGE_FLAG_PREFIX}.slices.${flagKey}`);
    return {
        ok: !slice.present || isRecord(slice.value),
    };
}

function buildDisabledSnapshot({ flagNames, reasonCode = null, source = 'disabled_by_enabled' }: { flagNames: readonly string[]; reasonCode?: string | null; source?: string }) {
    return {
        featureFlags: Object.fromEntries(flagNames.map(flagName => [flagName, false])),
        sources: Object.fromEntries(flagNames.map(flagName => [flagName, source])),
        resolution: {
            ok: reasonCode == null,
            reasonCode,
        },
    };
}

function resolveExplicitFlagValue({ flagName, sliceOverride, flagKey, overrides }: {
    flagName: string;
    sliceOverride: Record<string, unknown> | null | undefined;
    flagKey: string;
    overrides: object | null;
}) {
    if (overrides == null) {
        return getExplicitConfigValue(`${STORAGE_FLAG_PREFIX}.slices.${flagKey}.${flagName}`);
    }
    if (sliceOverride != null && Object.prototype.hasOwnProperty.call(sliceOverride, flagName)) {
        return { present: true, value: sliceOverride[flagName] };
    }
    return null;
}

function mergeFlagValues({ flagNames, sliceOverride, flagKey, overrides, globalFlags, globalSource, sliceSource, fallbackToGlobal }: {
    flagNames: readonly string[];
    sliceOverride: Record<string, unknown> | null | undefined;
    flagKey: string;
    overrides: object | null;
    globalFlags: Record<string, boolean>;
    globalSource: string;
    sliceSource: string;
    fallbackToGlobal: boolean;
}) {
    const featureFlags: Record<string, boolean> = {};
    const sources: Record<string, string> = {};
    for (const flagName of flagNames) {
        let value = globalFlags[flagName];
        let source = globalSource;
        const explicit = resolveExplicitFlagValue({ flagName, sliceOverride, flagKey, overrides });

        if (explicit?.present) {
            const parsed = parseExplicitBoolean(explicit.value);
            if (!parsed.ok) {
                return null;
            }
            if (RETIRED_STORAGE_FLAG_NAMES.includes(flagName)) {
                warnRetiredStorageFlag(`${STORAGE_FLAG_PREFIX}.slices.${flagKey}.${flagName}`);
            } else {
                value = parsed.value;
                source = sliceSource;
            }
        } else if (!fallbackToGlobal) {
            value = false;
            source = 'default';
        }

        featureFlags[flagName] = value;
        sources[flagName] = source;
    }
    return { featureFlags, sources };
}

/**
 * Resolve the effective feature flags for one canonical storage slice.
 * Explicit per-slice settings override matching global settings field-by-field.
 */
function resolveGlobalFlags({ flagNames, overrides }: { flagNames: readonly string[]; overrides: object | null }) {
    if (overrides != null) {
        return buildGlobalOverrideFlags(overrides as Record<string, unknown>, flagNames);
    }
    const globalFeatureFlags = getCanonicalSqliteFeatureFlags() as Record<string, boolean>;
    return {
        ok: true,
        flags: Object.fromEntries(flagNames.map(flagName => [flagName, globalFeatureFlags[flagName] ?? false])),
    };
}

function finalizeFeatureFlags({ flagNames, featureFlags, sources }: { flagNames: readonly string[]; featureFlags: Record<string, boolean>; sources: Record<string, string> }) {
    // Retired staged-rollout flags always track `enabled`.
    for (const flagName of RETIRED_STORAGE_FLAG_NAMES) {
        if (flagName in featureFlags) {
            featureFlags[flagName] = featureFlags.enabled;
            sources[flagName] = 'retired';
        }
    }

    if (!featureFlags.enabled) {
        for (const flagName of flagNames) {
            if (flagName !== 'enabled') {
                featureFlags[flagName] = false;
                sources[flagName] = 'disabled_by_enabled';
            }
        }
    }
}

export function getCanonicalStorageSliceFeatureFlagSnapshot(options: { flagKey: string; supportsChatStats?: boolean; fallbackToGlobal?: boolean; overrides?: object | null }) {
    const {
        flagKey,
        supportsChatStats = false,
        fallbackToGlobal = true,
        overrides = null,
    } = options ?? {};
    const flagNames = getStorageFlagNames(supportsChatStats);

    if (typeof flagKey !== 'string' || flagKey.length === 0) {
        throw new Error('Canonical storage slice flagKey is required.');
    }

    const sliceOverrideResult = overrides == null
        ? getConfiguredSliceOverride(flagKey)
        : getSliceOverride(overrides as Record<string, unknown>, flagKey);
    if (!sliceOverrideResult.ok) {
        return buildDisabledSnapshot({
            flagNames,
            reasonCode: 'invalid_slice_flag_configuration',
            source: 'invalid',
        });
    }
    const sliceOverride = sliceOverrideResult.value as Record<string, unknown> | null | undefined;
    const globalSource = overrides == null ? 'global' : 'global_override';
    const sliceSource = overrides == null ? 'slice' : 'slice_override';
    const globalResult = resolveGlobalFlags({ flagNames, overrides });

    if (!globalResult.ok) {
        return buildDisabledSnapshot({
            flagNames,
            reasonCode: 'invalid_slice_flag_configuration',
            source: 'invalid',
        });
    }

    const merged = mergeFlagValues({
        flagNames,
        sliceOverride,
        flagKey,
        overrides,
        globalFlags: globalResult.flags!,
        globalSource,
        sliceSource,
        fallbackToGlobal,
    });
    if (!merged) {
        return buildDisabledSnapshot({
            flagNames,
            reasonCode: 'invalid_slice_flag_configuration',
            source: 'invalid',
        });
    }

    const { featureFlags, sources } = merged;
    finalizeFeatureFlags({ flagNames, featureFlags, sources });

    return {
        featureFlags,
        sources,
        resolution: {
            ok: true,
            reasonCode: null,
        },
    };
}

export function getCanonicalManagedMediaFeatureFlags() {
    return getCanonicalStorageSliceFeatureFlagSnapshot({
        flagKey: 'managedMedia',
    }).featureFlags;
}

/**
 * Runtime compatibility projection is retired. Legacy YAML and environment
 * overrides are ignored; explicit export and repair select their own mode.
 * @returns {'off'}
 */
export function getCanonicalSliceProjectionMode() {
    return 'off';
}
