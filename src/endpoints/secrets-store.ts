import fs from 'node:fs';
import path from 'node:path';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import {
    getCanonicalSecretsReadBackend,
    projectCanonicalSecretsFile,
    recordCanonicalSecretsProjectionFailure,
} from '../canonical-secrets-backend.ts';
import {
    getCanonicalSecrets,
} from './canonical-secrets-store.ts';
import { EXPORTABLE_KEYS, SECRET_KEYS, SECRETS_FILE } from './secrets-constants.ts';
import type { SecretKeys, SecretValue } from './secrets-constants.ts';

/** File/canonical store helpers shared by all SecretManager state operations. */
export class SecretManagerStore {
    declare directories: import('../user-types.ts').UserDirectoryList;
    declare filePath: string;
    declare defaultSecrets: SecretKeys;

    /**
     * @param {import('../user-types.ts').UserDirectoryList} directories
     */
    constructor(directories: import('../user-types.ts').UserDirectoryList) {
        this.directories = directories;
        this.filePath = path.join(directories.root, SECRETS_FILE);
        this.defaultSecrets = {};
    }
    /**
     * Ensures the secrets file exists, creating an empty one if necessary
     * @private
     */
    _ensureSecretsFile() {
        if (!fs.existsSync(this.filePath)) {
            writeFileAtomicSync(this.filePath, JSON.stringify(this.defaultSecrets), 'utf-8');
        }
    }

    /**
     * Reads and parses the secrets file
     * @private
     * @returns {SecretKeys}
     */
    _readSecretsFile(): SecretKeys {
        this._ensureSecretsFile();
        const fileContents = fs.readFileSync(this.filePath, 'utf-8');
        return /** @type {SecretKeys} */ (JSON.parse(fileContents));
    }

    /**
     * Writes secrets to the file atomically
     * @private
     * @param {SecretKeys} secrets
     */
    _writeSecretsFile(secrets: SecretKeys) {
        writeFileAtomicSync(this.filePath, JSON.stringify(secrets, null, 4), 'utf-8');
    }

    /**
     * Projects the canonical secret state and records a sanitized repair on failure.
     * @private
     */
    _projectCanonicalSecrets(db: Parameters<typeof projectCanonicalSecretsFile>[1], { key, recordId = null, operation }: { key: string; recordId?: string | null; operation: string }) {
        try {
            projectCanonicalSecretsFile(this.directories, db);
        } catch (error) {
            recordCanonicalSecretsProjectionFailure({
                directories: this.directories,
                db,
                key,
                recordId,
                operation,
                error: error as { name?: string } | null,
            });
            throw error;
        }
    }

    /**
     * Reads the active backend without changing the public SecretManager contract.
     * @private
     * @returns {SecretKeys}
     */
    _readSecrets(): SecretKeys {
        const backend = getCanonicalSecretsReadBackend(this.directories);
        if (!backend) {
            return this._readSecretsFile();
        }
        return /** @type {SecretKeys} */ ({
            ...getCanonicalSecrets(backend.db),
            [SECRET_KEYS._MIGRATED]: [],
        });
    }

    /**
     * Deactivates all secrets for a given key
     * @private
     * @param {SecretValue[]} secretArray
     */
    _deactivateAllSecrets(secretArray: SecretValue[]) {
        secretArray.forEach(secret => {
            secret.active = false;
        });
    }

    /**
     * Validates that the secret key exists and has valid structure
     * @private
     * @param {SecretKeys} secrets
     * @param {string} key
     * @returns {boolean}
     */
    _validateSecretKey(secrets: SecretKeys, key: string) {
        return Object.hasOwn(secrets, key) && Array.isArray(secrets[key]);
    }
    /**
     * Masks a secret value with asterisks in the middle
     * @param {string} value The secret value to mask
     * @param {string} key The secret key
     * @returns {string} A masked version of the value for peeking
     */
    getMaskedValue(value: string, key: string) {
        if (EXPORTABLE_KEYS.includes(key)) {
            return value;
        }
        const threshold = 10;
        const exposedChars = 3;
        const placeholder = '*';
        if (value.length <= threshold) {
            return placeholder.repeat(threshold);
        }
        const visibleEnd = value.slice(-exposedChars);
        const maskedMiddle = placeholder.repeat(threshold - exposedChars);
        return `${maskedMiddle}${visibleEnd}`;
    }
}
