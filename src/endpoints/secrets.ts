import { color } from '../util.ts';
import { createSecretsRouter } from './secrets-routes.ts';
import { SecretManagerState as SecretManager } from './secrets-state.ts';
import type { SecretKeys, SecretState, SecretStateMap, SecretValue } from './secrets-constants.ts';
import { EXPORTABLE_KEYS, SECRET_KEYS, SECRETS_FILE, allowKeysExposure } from './secrets-constants.ts';

// Public facade: implementation lives in same-directory secrets-* modules.
export { SECRET_KEYS, SECRETS_FILE, allowKeysExposure, SecretManager };
export type { SecretKeys, SecretState, SecretStateMap, SecretValue };

//#region Backwards compatibility
/**
 * Writes a secret to the secrets file
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} key Secret key
 * @param {string} value Secret value
 */
export function writeSecret(directories: import('../user-types.ts').UserDirectoryList, key: string, value: string) {
    return new SecretManager(directories).writeSecret(key, value);
}

/**
 * Deletes a secret from the secrets file
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} key Secret key
 */
export function deleteSecret(directories: import('../user-types.ts').UserDirectoryList, key: string) {
    return new SecretManager(directories).deleteSecret(key, null);
}

/**
 * Reads a secret from the secrets file
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} key Secret key
 * @param {string?} id Secret ID (optional)
 * @returns {string} Secret value
 */
export function readSecret(directories: import('../user-types.ts').UserDirectoryList, key: string, id: string | null = null) {
    return new SecretManager(directories).readSecret(key, id);
}

/**
 * Reads the secret state from the secrets file
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {Record<string, boolean>} Secret state
 */
export function readSecretState(directories: import('../user-types.ts').UserDirectoryList) {
    const state = new SecretManager(directories).getSecretState();
    const result: Record<string, boolean> = {};
    for (const key of Object.values(SECRET_KEYS)) {
        // Skip migration marker
        if (key === SECRET_KEYS._MIGRATED) {
            continue;
        }
        result[key] = Array.isArray(state[key]) && state[key].length > 0;
    }
    return result;
}

/**
 * Reads all secrets from the secrets file
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {Record<string, string>} Secrets
 */
export function getAllSecrets(directories: import('../user-types.ts').UserDirectoryList) {
    const secrets = new SecretManager(directories).getAllSecrets();
    const result: Record<string, string> = {};
    for (const [key, values] of Object.entries(secrets)) {
        // Skip migration marker
        if (key === SECRET_KEYS._MIGRATED) {
            continue;
        }
        if (Array.isArray(values) && values.length > 0) {
            const activeSecret = values.find(secret => secret.active);
            if (activeSecret) {
                result[key] = activeSecret.value;
            }
        }
    }
    return result;
}
//#endregion

/**
 * Migrates legacy flat secrets format to the new format for all user directories
 * @param {import('../user-types.ts').UserDirectoryList[]} directoriesList User directories
 */
export function migrateFlatSecrets(directoriesList: import('../user-types.ts').UserDirectoryList[]) {
    for (const directories of directoriesList) {
        try {
            const manager = new SecretManager(directories);
            manager.migrateFlatSecrets();
            manager.migrateCustomToOpenAI();
            manager.initializeCanonicalSecrets();
        } catch (error) {
            console.warn(color.red(`Failed to migrate secrets for ${directories.root}:`), error);
        }
    }
}

export const router = createSecretsRouter(EXPORTABLE_KEYS);
