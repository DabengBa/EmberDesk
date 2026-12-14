import fs from 'node:fs';
import path from 'node:path';
import { record } from '../runtime-log.ts';
import { color, uuidv4 } from '../util.ts';
import {
    getCanonicalSecretsReadBackend,
    getCanonicalSecretsWriteBackend,
    initializeCanonicalSecretsForDirectories,
    invalidateCanonicalSecretsAfterFileWrite,
} from '../canonical-secrets-backend.ts';
import {
    deleteCanonicalSecret,
    getCanonicalSecrets,
    writeCanonicalSecret,
} from './canonical-secrets-store.ts';
import { SecretManagerOperations } from './secrets-operations.ts';
import type { FlatSecretKeys, SecretKeys, SecretStateMap } from './secrets-constants.ts';
import { SECRET_KEYS } from './secrets-constants.ts';

/** Secret state projection and legacy migrations. */
export class SecretManagerState extends SecretManagerOperations {
    /**
     * Gets the state of all secrets (whether they exist or not)
     * @returns {SecretStateMap} Secret state
     */
    getSecretState() {
        const secrets = this._readSecrets();
        /** @type {SecretStateMap} */
        const state: SecretStateMap = {};

        for (const key of Object.values(SECRET_KEYS)) {
            // Skip migration marker
            if (key === SECRET_KEYS._MIGRATED) {
                continue;
            }
            const value = secrets[key];
            if (value && Array.isArray(value) && value.length > 0) {
                state[key] = value.map(secret => ({
                    id: secret.id,
                    value: this.getMaskedValue(secret.value, key),
                    label: secret.label,
                    active: secret.active,
                }));
            } else {
                // No secrets for this key
                state[key] = null;
            }
        }

        return state;
    }

    /**
     * Gets all secrets (for admin viewing)
     * @returns {SecretKeys} All secrets
     */
    getAllSecrets() {
        return this._readSecrets();
    }

    /**
     * Migrates legacy flat secrets format to new format
     */
    migrateFlatSecrets() {
        try {
            if (getCanonicalSecretsReadBackend(this.directories)) {
                // Canonical shadow import already normalizes the flat format.
                return;
            }
        } catch (error) {
            console.warn('Canonical secrets read backend blocked; skipping flat-secrets file migration:', (error as { message?: string } | null)?.message ?? error);
            return;
        }
        if (!fs.existsSync(this.filePath)) {
            return;
        }

        const fileContents = fs.readFileSync(this.filePath, 'utf8');
        const secrets = JSON.parse(fileContents) as FlatSecretKeys;
        const values = Object.values(secrets);

        // Check if already migrated
        if (secrets[SECRET_KEYS._MIGRATED] || values.length === 0 || values.some(v => Array.isArray(v))) {
            return;
        }

        /** @type {SecretKeys} */
        const migratedSecrets: SecretKeys = {};

        for (const [key, value] of Object.entries(secrets)) {
            if (typeof value === 'string' && value.trim()) {
                migratedSecrets[key] = [{
                    id: uuidv4(),
                    value: value,
                    label: key,
                    active: true,
                }];
            }
        }

        // Mark as migrated
        migratedSecrets[SECRET_KEYS._MIGRATED] = [];

        // Save backup of the old secrets file
        const backupFilePath = path.join(this.directories.backups, `secrets_migration_${Date.now()}.json`);
        fs.cpSync(this.filePath, backupFilePath);

        this._writeSecretsFile(migratedSecrets);
        invalidateCanonicalSecretsAfterFileWrite(this.directories, 'migrate-flat-secrets');
        record('secrets', `${color.green('Secrets migrated successfully, old secrets backed up to:')} ${backupFilePath}`);
    }

    /**
     * Migrates CUSTOM secret key to OPENAI key if OPENAI is empty.
     * Runs once per user directory.
     */
    migrateCustomToOpenAI() {
        const openaiKey = SECRET_KEYS.OPENAI;
        const customKey = SECRET_KEYS.CUSTOM;
        let readBackend;
        try {
            readBackend = getCanonicalSecretsReadBackend(this.directories);
        } catch (error) {
            console.warn('Canonical secrets read backend blocked; skipping CUSTOM→OPENAI file migration:', (error as { message?: string } | null)?.message ?? error);
            return;
        }
        if (readBackend) {
            const canonical = getCanonicalSecrets(readBackend.db);
            const openaiRecords = canonical[openaiKey];
            const customRecords = canonical[customKey];
            if (!Array.isArray(customRecords) || customRecords.length === 0
                || (Array.isArray(openaiRecords) && openaiRecords.length > 0)) {
                return;
            }
            const writeBackend = getCanonicalSecretsWriteBackend(this.directories);
            if (!writeBackend) {
                return;
            }
            // secret_records.id is globally unique: free the id before reusing it.
            // Write inactive records first so a surviving active record stays active.
            const inactiveRecords = customRecords.filter(record => !record.active);
            const activeRecords = customRecords.filter(record => record.active);
            for (const record of [...inactiveRecords, ...activeRecords]) {
                deleteCanonicalSecret(writeBackend.db, { key: customKey, id: record.id });
                writeCanonicalSecret(writeBackend.db, {
                    key: openaiKey,
                    value: record.value,
                    label: record.label,
                    id: record.id,
                });
            }
            this._projectCanonicalSecrets(writeBackend.db, {
                key: openaiKey,
                operation: 'migrate',
            });
            record('secrets', color.green('Migrated CUSTOM API key to OPENAI key.'));
            return;
        }

        if (!fs.existsSync(this.filePath)) {
            return;
        }

        const secrets = this._readSecretsFile();

        const openaiSecrets = secrets[openaiKey];
        const customSecrets = secrets[customKey];

        const hasOpenAI = Array.isArray(openaiSecrets) && openaiSecrets.length > 0;
        const hasCustom = Array.isArray(customSecrets) && customSecrets.length > 0;

        if (!hasOpenAI && hasCustom) {
            secrets[openaiKey] = customSecrets;
            delete secrets[customKey];
            this._writeSecretsFile(secrets);
            invalidateCanonicalSecretsAfterFileWrite(this.directories, 'migrate-custom-openai');
            record('secrets', color.green('Migrated CUSTOM API key to OPENAI key.'));
        }
    }

    initializeCanonicalSecrets() {
        return initializeCanonicalSecretsForDirectories(this.directories);
    }
}
