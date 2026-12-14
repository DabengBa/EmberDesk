import path from 'node:path';

import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageStatus, openCanonicalDatabase } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getCharacterAvatarBlobContents } from '../canonical-avatar-blob-service.ts';
import { areThumbnailsEnabled, generateThumbnail } from './thumbnails.ts';
import { buildCharacterSnapshotRowForBackend } from './characters-image.ts';
import type { Request } from 'express';
import type { UserDirectoryList } from '../user-types.ts';

export function getCanonicalCharacterFeatureFlags() {
    return getCanonicalStorageSlice('characters').getFeatureFlags();
}

/**
 * Reads a live canonical character row's card_json string, or null when the
 * canonical slice cannot serve it. Used as the projection 'off' fallback for
 * every legacy PNG read.
 * @param {string|null} handle User handle
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} avatarFilename Avatar file name (e.g. "name.png")
 * @returns {Promise<string|null>} card_json string or null
 */

/**
 * Reads a live canonical character row's card_json string, or null when the
 * canonical slice cannot serve it. Used as the projection 'off' fallback for
 * every legacy PNG read.
 * @param {string|null} handle User handle
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} avatarFilename Avatar file name (e.g. "name.png")
 * @returns {Promise<string|null>} card_json string or null
 */
export async function getCanonicalCharacterCardJsonSafe(handle: string|null, directories: import('../user-types.ts').UserDirectoryList, avatarFilename: string) {
    try {
        const featureFlags = getCanonicalCharacterFeatureFlags();
        if (!featureFlags.enabled) {
            return null;
        }
        const resolvedHandle = handle
            ?? (directories as UserDirectoryList & { handle?: string })?.handle
            ?? path.basename(path.resolve(directories?.root ?? 'default-user'));
        // Heal any file-side drift (unimported PNG writes) before reading so
        // the canonical row is current; ensure is memoized per process.
        await ensureCharacterBackend(directories, resolvedHandle);
        const storageStatus = getCanonicalStorageStatus({ handle: resolvedHandle, directories, featureFlags });
        if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
            return null;
        }
        const db = openCanonicalDatabase({ handle: resolvedHandle, directories, featureFlags });
        if (!db) {
            return null;
        }
        const migrationStatus = runCanonicalMigrations(db, { strict: !!featureFlags.strict });
        if (!migrationStatus.ok) {
            return null;
        }
        const row = db.prepare(`
            SELECT card_json FROM characters
            WHERE avatar_filename = ? AND deleted_at_ms IS NULL
        `).get(avatarFilename) as { card_json: string } | undefined;
        return row?.card_json ?? null;
    } catch {
        return null;
    }
}

export function ensureCharacterBackend(directories: UserDirectoryList, handle: string | null) {
    return ensureCanonicalSliceBackend('characters', directories, handle, {
        buildSnapshotRow: avatar => buildCharacterSnapshotRowForBackend(avatar, directories),
    });
}

/**
 * Whether a live canonical character row exists for the avatar filename.
 * @param {string|null} handle User handle
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} avatarFilename Avatar file name
 * @returns {boolean} True when a live canonical row exists
 */

/**
 * Whether a live canonical character row exists for the avatar filename.
 * @param {string|null} handle User handle
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} avatarFilename Avatar file name
 * @returns {boolean} True when a live canonical row exists
 */
export async function canonicalCharacterExistsSafe(handle: string|null, directories: import('../user-types.ts').UserDirectoryList, avatarFilename: string) {
    return await getCanonicalCharacterCardJsonSafe(handle, directories, avatarFilename) != null;
}

/**
 * Reads canonical avatar blob contents for a character, or null when the blob
 * slice cannot serve it.
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} avatarFilename Avatar file name
 * @returns {Promise<{contents: Buffer, mediaType?: string}|null>} Blob read result
 */

/**
 * Reads canonical avatar blob contents for a character, or null when the blob
 * slice cannot serve it.
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {string} avatarFilename Avatar file name
 * @returns {Promise<{contents: Buffer, mediaType?: string}|null>} Blob read result
 */
export async function getCharacterAvatarBlobContentsSafe(directories: import('../user-types.ts').UserDirectoryList, avatarFilename: string) {
    try {
        const handle = (directories as UserDirectoryList & { handle?: string })?.handle ?? path.basename(path.resolve(directories?.root ?? 'default-user'));
        return await getCharacterAvatarBlobContents({ handle, directories, avatarFilename });
    } catch {
        return null;
    }
}

/**
 * Lists canonical avatar filenames (live rows). Empty when the slice is off.
 * @param {string|null} handle User handle
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {Set<string>} Canonical avatar filenames
 */

/**
 * Lists canonical avatar filenames (live rows). Empty when the slice is off.
 * @param {string|null} handle User handle
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {Set<string>} Canonical avatar filenames
 */
export function listCanonicalAvatarFilenamesSafe(handle: string|null, directories: import('../user-types.ts').UserDirectoryList): Set<string> {
    try {
        const featureFlags = getCanonicalCharacterFeatureFlags();
        if (!featureFlags.enabled || !featureFlags.reads) {
            return new Set();
        }
        const resolvedHandle = handle
            ?? (directories as UserDirectoryList & { handle?: string })?.handle
            ?? path.basename(path.resolve(directories?.root ?? 'default-user'));
        const storageStatus = getCanonicalStorageStatus({ handle: resolvedHandle, directories, featureFlags });
        if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
            return new Set();
        }
        const db = openCanonicalDatabase({ handle: resolvedHandle, directories, featureFlags });
        if (!db) {
            return new Set();
        }
        const migrationStatus = runCanonicalMigrations(db, { strict: !!featureFlags.strict });
        if (!migrationStatus.ok) {
            return new Set();
        }
        return new Set(db.prepare(`
            SELECT avatar_filename FROM characters
            WHERE deleted_at_ms IS NULL
        `).all().map(row => String(row.avatar_filename)));
    } catch {
        return new Set();
    }
}

export async function getCanonicalWorldBindingScanState(request: Request) {
    try {
        const characterFlags = getCanonicalStorageSlice('characters').getFeatureFlags();
        const worldInfoFlags = getCanonicalStorageSlice('world_info').getFeatureFlags();
        if (!characterFlags.enabled || !characterFlags.reads || !worldInfoFlags.enabled || !worldInfoFlags.reads) {
            return { ok: false };
        }

        const handle = request.user?.profile?.handle ?? null;
        const directories = request.user.directories;
        await ensureCanonicalSliceBackend('characters', directories, handle);
        await ensureCanonicalSliceBackend('world_info', directories, handle);
        await ensureCanonicalSliceBackend('settings', directories, handle);
        await ensureCanonicalSliceBackend('chats', directories, handle);
        const storageStatus = getCanonicalStorageStatus({ handle, directories, featureFlags: characterFlags });
        if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
            return { ok: false };
        }

        const db = openCanonicalDatabase({ handle, directories, featureFlags: characterFlags });
        if (!db) {
            return { ok: false };
        }

        return { ok: true, db };
    } catch {
        return { ok: false };
    }
}

export function createCanonicalWriteBlockedError(reason: string | null) {
    const error = new Error(`Canonical write blocked: ${reason}`) as Error & { reason: string | null };
    error.name = 'CanonicalWriteBlockedError';
    error.reason = reason;
    return error;
}

/**
 * Starts thumbnail pregeneration without blocking the caller.
 * @param {import('../user-types.ts').UserDirectoryList} directories
 * @param {'avatar'} type
 * @param {string} file
 * @param {boolean|null} isKnownAnimated
 * @param {boolean} shouldRegenerateThumbnail
 */

/**
 * Starts thumbnail pregeneration without blocking the caller.
 * @param {import('../user-types.ts').UserDirectoryList} directories
 * @param {'avatar'} type
 * @param {string} file
 * @param {boolean|null} isKnownAnimated
 * @param {boolean} shouldRegenerateThumbnail
 */
export function startThumbnailPregeneration(directories: import('../user-types.ts').UserDirectoryList, type: 'avatar', file: string, isKnownAnimated: boolean|null, shouldRegenerateThumbnail: boolean = true) {
    if (!shouldRegenerateThumbnail || !areThumbnailsEnabled()) {
        return;
    }

    void generateThumbnail(directories, type, file, true, isKnownAnimated).catch(error => {
        console.warn(`Thumbnail pregeneration skipped for ${type}/${file}:`, error);
    });
}

/**
 * @typedef {Object} Crop
 * @property {number} x X-coordinate
 * @property {number} y Y-coordinate
 * @property {number} width Width
 * @property {number} height Height
 * @property {boolean} want_resize Resize the image to the standard avatar size
 */

/**
 * Applies avatar crop and resize operations to an image.
 * @param {Buffer|string} input Image bytes or path
 * @param {Crop|undefined} [crop] Crop parameters
 * @returns {Promise<Buffer>} Processed image buffer
 */

export {
    getCanonicalChatsDbSafe,
    listCanonicalCharacterChatsSafe,
    writeCanonicalChatSafe,
    writeCanonicalManagedMediaSafe,
} from './characters-backend-chats.ts';
export {
    getCanonicalCharacterAuditTrackingFeatureFlags,
    recordCharacterProjectionLedgerSafe,
    removeCharacterFileLedgerEntrySafe,
    recordCharacterAvatarBlobSafe,
    invalidateCanonicalCharacterAuditSafe,
} from './characters-backend-ledger.ts';
