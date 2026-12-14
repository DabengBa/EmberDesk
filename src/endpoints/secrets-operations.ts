import fs from 'node:fs';
import { uuidv4 } from '../util.ts';
import {
    getCanonicalSecretsReadBackend,
    getCanonicalSecretsWriteBackend,
    invalidateCanonicalSecretsAfterFileWrite,
} from '../canonical-secrets-backend.ts';
import {
    deleteCanonicalSecret,
    getCanonicalSecret,
    renameCanonicalSecret,
    rotateCanonicalSecret,
    writeCanonicalSecret,
} from './canonical-secrets-store.ts';
import { SecretManagerStore } from './secrets-store.ts';

/** Key write/read/rotate/rename operations. */
export class SecretManagerOperations extends SecretManagerStore {

    /**
     * Writes a secret to the secrets file
     * @param {string} key Secret key
     * @param {string} value Secret value
     * @param {string} label Label for the secret
     * @returns {string} The ID of the newly created secret
     */
    writeSecret(key: string, value: string, label: string = 'Unlabeled') {
        const backend = getCanonicalSecretsWriteBackend(this.directories);
        if (backend) {
            const id = writeCanonicalSecret(backend.db, {
                key,
                value,
                label,
            });
            this._projectCanonicalSecrets(backend.db, {
                key,
                recordId: id,
                operation: 'write',
            });
            return id;
        }

        const secrets = this._readSecretsFile();

        if (!Array.isArray(secrets[key])) {
            secrets[key] = [];
        }

        this._deactivateAllSecrets(secrets[key]);

        const secret = {
            id: uuidv4(),
            value: value,
            label: label,
            active: true,
        };
        secrets[key].push(secret);

        this._writeSecretsFile(secrets);
        invalidateCanonicalSecretsAfterFileWrite(this.directories, 'write');
        return secret.id;
    }

    /**
     * Deletes a secret from the secrets file by its ID
     * @param {string} key Secret key
     * @param {string?} id Secret ID to delete
     */
    deleteSecret(key: string, id: string | null | undefined) {
        const backend = getCanonicalSecretsWriteBackend(this.directories);
        if (backend) {
            const deleted = deleteCanonicalSecret(backend.db, { key, id });
            if (deleted) {
                this._projectCanonicalSecrets(backend.db, {
                    key,
                    recordId: id,
                    operation: 'delete',
                });
            }
            return;
        }

        if (!fs.existsSync(this.filePath)) {
            return;
        }

        const secrets = this._readSecretsFile();

        if (!this._validateSecretKey(secrets, key)) {
            return;
        }

        const secretArray = secrets[key];
        const targetIndex = secretArray.findIndex(s => id ? s.id === id : s.active);

        // Delete the secret if found
        if (targetIndex !== -1) {
            secretArray.splice(targetIndex, 1);
        }

        // Reactivate the first secret if none are active
        if (secretArray.length && !secretArray.some(s => s.active)) {
            secretArray[0].active = true;
        }

        // Remove the key if no secrets left
        if (secretArray.length === 0) {
            delete secrets[key];
        }

        this._writeSecretsFile(secrets);
        invalidateCanonicalSecretsAfterFileWrite(this.directories, 'delete');
    }

    /**
     * Reads the active secret value for a given key
     * @param {string} key Secret key
     * @param {string?} id ID of the secret to read (optional)
     * @returns {string} Secret value or empty string if not found
     */
    readSecret(key: string, id: string | null | undefined) {
        const backend = getCanonicalSecretsReadBackend(this.directories);
        if (backend) {
            return getCanonicalSecret(backend.db, key, id)?.value ?? '';
        }

        const secrets = this._readSecretsFile();
        const secretArray = secrets[key];

        if (Array.isArray(secretArray) && secretArray.length > 0) {
            const activeSecret = secretArray.find(s => id ? s.id === id : s.active);
            return activeSecret?.value || '';
        }

        return '';
    }

    /**
     * Activates a specific secret by ID for a given key
     * @param {string} key Secret key to rotate
     * @param {string} id ID of the secret to activate
     */
    rotateSecret(key: string, id: string) {
        const backend = getCanonicalSecretsWriteBackend(this.directories);
        if (backend) {
            const rotated = rotateCanonicalSecret(backend.db, { key, id });
            if (!rotated) {
                console.warn(`Secret with ID ${id} not found for key ${key}`);
                return;
            }
            this._projectCanonicalSecrets(backend.db, {
                key,
                recordId: id,
                operation: 'rotate',
            });
            return;
        }

        if (!fs.existsSync(this.filePath)) {
            return;
        }

        const secrets = this._readSecretsFile();

        if (!this._validateSecretKey(secrets, key)) {
            return;
        }

        const secretArray = secrets[key];
        const targetIndex = secretArray.findIndex(s => s.id === id);

        if (targetIndex === -1) {
            console.warn(`Secret with ID ${id} not found for key ${key}`);
            return;
        }

        this._deactivateAllSecrets(secretArray);
        secretArray[targetIndex].active = true;

        this._writeSecretsFile(secrets);
        invalidateCanonicalSecretsAfterFileWrite(this.directories, 'rotate');
    }

    /**
     * Renames a secret by its ID
     * @param {string} key Secret key to rename
     * @param {string} id ID of the secret to rename
     * @param {string} label New label for the secret
     */
    renameSecret(key: string, id: string, label: string) {
        const backend = getCanonicalSecretsWriteBackend(this.directories);
        if (backend) {
            const renamed = renameCanonicalSecret(backend.db, { key, id, label });
            if (!renamed) {
                console.warn(`Secret with ID ${id} not found for key ${key}`);
                return;
            }
            this._projectCanonicalSecrets(backend.db, {
                key,
                recordId: id,
                operation: 'rename',
            });
            return;
        }

        const secrets = this._readSecretsFile();

        if (!this._validateSecretKey(secrets, key)) {
            return;
        }

        const secretArray = secrets[key];
        const targetIndex = secretArray.findIndex(s => s.id === id);

        if (targetIndex === -1) {
            console.warn(`Secret with ID ${id} not found for key ${key}`);
            return;
        }

        secretArray[targetIndex].label = label;
        this._writeSecretsFile(secrets);
        invalidateCanonicalSecretsAfterFileWrite(this.directories, 'rename');
    }
}
