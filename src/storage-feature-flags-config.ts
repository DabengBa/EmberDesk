import { getConfig, getConfigValue, hasConfigFilePath, keyToEnv } from './util.ts';

const STORAGE_FLAG_PREFIX = 'features.storage.canonicalSqlite';
const RETIRED_STORAGE_FLAG_NAMES = Object.freeze(['reads', 'writes', 'chatStats', 'strict']);
const BASE_STORAGE_FLAG_NAMES = Object.freeze(['enabled', 'shadowImport', 'reads', 'writes', 'strict']);

const warnedRetiredFlagPaths = new Set();

export function warnRetiredStorageFlag(configPath: string) {
    if (warnedRetiredFlagPaths.has(configPath)) {
        return;
    }
    warnedRetiredFlagPaths.add(configPath);
    console.warn(
        `Canonical storage flag '${configPath}' is retired and ignored; `
        + 'runtime reads/writes are always canonical now. Remove it from config/env.',
    );
}

function getObjectValue(object: unknown, path: string) {
    return path.split('.').reduce<unknown>((value, key) => (
        value != null && Object.prototype.hasOwnProperty.call(value, key)
            ? (value as Record<string, unknown>)[key]
            : undefined
    ), object);
}

export function getExplicitConfigValue(path: string) {
    const environmentKey = keyToEnv(path);
    if (Object.prototype.hasOwnProperty.call(process.env, environmentKey)) {
        return {
            present: true,
            value: process.env[environmentKey],
        };
    }

    // getConfig() hard-exits without a registered config path (bare CLI use).
    if (!hasConfigFilePath()) {
        return { present: false, value: undefined };
    }
    const value = getObjectValue(getConfig(), path);
    return {
        present: value !== undefined,
        value,
    };
}

export function parseExplicitBoolean(value: unknown) {
    if (typeof value === 'boolean') {
        return { ok: true, value };
    }
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (normalized === 'true') {
            return { ok: true, value: true };
        }
        if (normalized === 'false') {
            return { ok: true, value: false };
        }
    }
    return { ok: false, value: false };
}

export function getStorageFlagNames(supportsChatStats: boolean) {
    return supportsChatStats
        ? ['enabled', 'shadowImport', 'reads', 'writes', 'chatStats', 'strict']
        : BASE_STORAGE_FLAG_NAMES;
}

export function getStorageFlag(flagName: string, defaultValue = true) {
    return getConfigValue(`${STORAGE_FLAG_PREFIX}.${flagName}`, defaultValue, 'boolean');
}

export function getCanonicalSqliteFeatureFlags() {
    const enabled = getStorageFlag('enabled');
    for (const flagName of RETIRED_STORAGE_FLAG_NAMES) {
        const configPath = `${STORAGE_FLAG_PREFIX}.${flagName}`;
        if (getExplicitConfigValue(configPath).present) {
            warnRetiredStorageFlag(configPath);
        }
    }
    return {
        enabled,
        shadowImport: enabled && getStorageFlag('shadowImport'),
        reads: enabled,
        writes: enabled,
        chatStats: enabled,
        strict: enabled,
    };
}

export function buildGlobalOverrideFlags(overrides: Record<string, unknown>, flagNames: readonly string[]) {
    const values: Record<string, boolean> = {};
    for (const flagName of flagNames) {
        const parsed = parseExplicitBoolean(overrides?.[flagName] ?? false);
        if (!parsed.ok) {
            return {
                ok: false,
                flags: null,
            };
        }
        values[flagName] = parsed.value;
    }

    const enabled = values.enabled;
    for (const flagName of flagNames) {
        if (flagName !== 'enabled') {
            values[flagName] = enabled && values[flagName];
        }
    }
    return {
        ok: true,
        flags: values,
    };
}

export { RETIRED_STORAGE_FLAG_NAMES, STORAGE_FLAG_PREFIX };
