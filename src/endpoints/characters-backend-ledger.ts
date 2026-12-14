import path from 'node:path';
import crypto from 'node:crypto';

import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { getCanonicalStorageStatus, openCanonicalDatabase } from '../canonical-sqlite.ts';
import { invalidateCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { recordImportLedgerEntry, removeImportLedgerEntry } from '../canonical-import-ledger.ts';
import { recordCharacterAvatarBlob } from '../canonical-avatar-blob-service.ts';
import type { UserDirectoryList } from '../user-types.ts';

export function getCanonicalCharacterAuditTrackingFeatureFlags() {
    return getCanonicalStorageSlice('characters').getAuditTrackingFeatureFlags();
}

export function recordCharacterProjectionLedgerSafe(handle: string | null, directories: UserDirectoryList, avatarFilename: string, contents: Buffer | string) {
    try {
        const featureFlags = getCanonicalCharacterAuditTrackingFeatureFlags();
        if (!featureFlags.enabled) {
            return;
        }

        const storageStatus = getCanonicalStorageStatus({ handle, directories, featureFlags });
        if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
            return;
        }

        const db = openCanonicalDatabase({ handle, directories, featureFlags });
        if (!db) {
            return;
        }

        recordImportLedgerEntry(db, {
            sliceKey: 'characters',
            sourcePath: `characters/${avatarFilename}`,
            contentHash: crypto.createHash('sha256').update(contents).digest('hex'),
            origin: 'projection',
        });
    } catch (error) {
        console.warn('Canonical character projection ledger skipped:', error);
    }
}

export function removeCharacterFileLedgerEntrySafe(handle: string | null, directories: UserDirectoryList, targetPath: string) {
    try {
        const relative = path.relative(directories.characters, targetPath);
        if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || relative.includes(path.sep)) {
            return;
        }

        const featureFlags = getCanonicalCharacterAuditTrackingFeatureFlags();
        if (!featureFlags.enabled) {
            return;
        }

        const storageStatus = getCanonicalStorageStatus({ handle, directories, featureFlags });
        if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
            return;
        }

        const db = openCanonicalDatabase({ handle, directories, featureFlags });
        if (!db) {
            return;
        }

        removeImportLedgerEntry(db, {
            sliceKey: 'characters',
            sourcePath: `characters/${relative}`,
        });
    } catch (error) {
        console.warn('Canonical character ledger cleanup skipped:', error);
    }
}

export function recordCharacterAvatarBlobSafe(handle: string | null, directories: UserDirectoryList, avatarFilename: string, contents: Buffer) {
    try {
        const featureFlags = getCanonicalCharacterAuditTrackingFeatureFlags();
        if (!featureFlags.enabled) {
            return;
        }
        Promise.resolve(recordCharacterAvatarBlob({
            // The existing call forwards null unchanged to the media service.
            handle: handle as string,
            directories,
            avatarFilename,
            contents,
        })).catch(error => {
            console.warn('Canonical character avatar blob skipped:', error);
        });
    } catch (error) {
        console.warn('Canonical character avatar blob skipped:', error);
    }
}

export function invalidateCanonicalCharacterAuditSafe(handle: string | null, directories: UserDirectoryList, source: string) {
    try {
        const featureFlags = getCanonicalCharacterAuditTrackingFeatureFlags();
        if (!featureFlags.enabled) {
            return;
        }

        const storageStatus = getCanonicalStorageStatus({ handle, directories, featureFlags });
        if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
            return;
        }

        const db = openCanonicalDatabase({ handle, directories, featureFlags });
        if (!db) {
            return;
        }

        invalidateCanonicalAuditStatus(db, {
            handle,
            reason: 'audit_stale_after_file_write',
            source,
        });
    } catch (error) {
        console.warn(`Canonical audit invalidation skipped after ${source}:`, error);
    }
}
