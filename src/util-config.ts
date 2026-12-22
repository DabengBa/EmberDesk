import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { styleText } from 'node:util';
import { getPath } from './object-utils.ts';
import { readConfigFile } from './config-file.ts';
import type { AppConfig } from './config-schema.ts';

/** Parsed config object. */
let CACHED_CONFIG: AppConfig | null = null;
let CONFIG_PATH: string | null = null;

/**
 * Converts a configuration key to an environment variable key.
 * @param {string} key Configuration key
 * @returns {string} Environment variable key
 * @example keyToEnv('backups.chat.maxTotalBackups') // 'EMBERDESK_BACKUPS_CHAT_MAXTOTALBACKUPS'
 */
export const keyToEnv = (key: string | number | boolean | bigint | null | undefined) => 'EMBERDESK_' + String(key).toUpperCase().replace(/\./g, '_');

/**
 * Set the config file path.
 * @param {string} configFilePath Path to the config file
 */
export function setConfigFilePath(configFilePath: string, config: AppConfig | null = null) {
    if (CONFIG_PATH !== null) {
        console.error(color.red('Config file path already set. Please restart the server to change the config file path.'));
    }
    CONFIG_PATH = path.resolve(configFilePath);
    CACHED_CONFIG = config;
}

/**
 * Whether a config file path has been registered via setConfigFilePath().
 * CLI contexts that run before config init can use this to avoid getConfig()'s hard exit.
 * @returns {boolean}
 */
export function hasConfigFilePath() {
    return CONFIG_PATH !== null;
}

/**
 * Returns the prepared application config.
 * @returns {object} Config object
 */
export function getConfig(): AppConfig {
    if (CONFIG_PATH === null) {
        console.error(new Error(color.red('No config file path set. Please set the config file path using setConfigFilePath().')));
        process.exit(1);
    }
    if (CACHED_CONFIG) {
        return CACHED_CONFIG;
    }
    if (!fs.existsSync(CONFIG_PATH)) {
        console.error(color.red(`No config file found at ${CONFIG_PATH}. The default config is in default/config.jsonc.`));
        console.error(color.red('The program will now exit.'));
        process.exit(1);
    }

    try {
        const config = readConfigFile(CONFIG_PATH);
        CACHED_CONFIG = config;
        return config;
    } catch (error) {
        console.error(color.red(`FATAL: Failed to read configuration at ${CONFIG_PATH}.`));
        console.error((error as Error).message);
        process.exit(1);
    }
}

/**
 * Returns the value for the given key from the config object.
 * @param {string} key - Key to get from the config object
 * @param {any} defaultValue - Default value to return if the key is not found
 * @param {'number'|'boolean'|null} typeConverter - Type to convert the value to
 * @returns {any} Value for the given key
 */
export function getConfigValue(key: string, defaultValue: number, typeConverter: 'number'): number;
export function getConfigValue(key: string, defaultValue: null, typeConverter: 'number'): number | null;
export function getConfigValue(key: string, defaultValue: unknown, typeConverter: 'boolean'): boolean;
export function getConfigValue<K extends keyof AppConfig & string>(key: K): AppConfig[K] | string | null;
export function getConfigValue(key: string, defaultValue: any, typeConverter?: null): any;
export function getConfigValue(key: string, defaultValue: any = null, typeConverter: 'number' | 'boolean' | null = null) {
    function _getValue() {
        const envKey = keyToEnv(key);
        if (envKey in process.env) {
            const needsJsonParse = defaultValue && typeof defaultValue === 'object';
            const envValue = process.env[envKey];
            return needsJsonParse ? (tryParse(envValue) ?? defaultValue) : envValue;
        }
        // getConfig() hard-exits without a registered config path (bare CLI use).
        if (!hasConfigFilePath()) {
            return defaultValue;
        }
        const config = getConfig();
        return getPath(config, key, defaultValue);
    }

    const value = _getValue();
    switch (typeConverter) {
        case 'number':
            return isNaN(parseFloat(value)) ? defaultValue : parseFloat(value);
        case 'boolean':
            return toBoolean(value);
        default:
            return value;
    }
}

const createColorizer = (format: Parameters<typeof styleText>[0]) =>
    (...args: unknown[]): string => styleText(format, args.map(String).join(' '));

export const color = {
    red: createColorizer('red'),
    green: createColorizer('green'),
    yellow: createColorizer('yellow'),
    blue: createColorizer('blue'),
    magenta: createColorizer('magenta'),
    cyan: createColorizer('cyan'),
} as const;

export function tryParse(str: any) {
    try {
        return JSON.parse(str);
    } catch {
        return undefined;
    }
}

/**
 * Converts various JavaScript primitives to boolean values.
 * Handles special case for "true"/"false" strings (case-insensitive)
 *
 * @param {any} value - The value to convert to boolean
 * @returns {boolean} - The boolean representation of the value
 */
export function toBoolean(value: unknown) {
    // Handle string values case-insensitively
    if (typeof value === 'string') {
        // Trim and convert to lowercase for case-insensitive comparison
        const trimmedLower = value.trim().toLowerCase();

        // Handle explicit "true"/"false" strings
        if (trimmedLower === 'true') return true;
        if (trimmedLower === 'false') return false;
    }

    // Handle all other JavaScript values based on their "truthiness"
    return Boolean(value);
}
