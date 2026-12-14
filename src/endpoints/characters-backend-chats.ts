import { sync as writeFileAtomicSync } from 'write-file-atomic';
import path from 'node:path';
import fs from 'node:fs';

import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageStatus, openCanonicalDatabase } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { reconcileCanonicalChatSources } from '../canonical-chat-shadow-import.ts';
import { listCanonicalCharacterChatPayload } from './canonical-chat-query-service.ts';
import { parseCanonicalChatJsonl, writeCanonicalChatPayload } from './canonical-chat-write-service.ts';
import { writeCanonicalManagedMedia } from './canonical-managed-media-write-service.ts';

/**
 * Opens the canonical chats database for the request's user, or null when the
 * slice cannot serve the phase (callers then fall back to JSONL files).
 * Mirrors getCanonicalChatReadState: strict mode throws on real blockers.
 * @param {import('express').Request} request Request object
 * @param {'reads'|'writes'} phase Gate phase
 * @returns {Promise<{db: import('better-sqlite3').Database, featureFlags: object, handle: string}|null>}
 */

/**
 * Opens the canonical chats database for the request's user, or null when the
 * slice cannot serve the phase (callers then fall back to JSONL files).
 * Mirrors getCanonicalChatReadState: strict mode throws on real blockers.
 * @param {import('express').Request} request Request object
 * @param {'reads'|'writes'} phase Gate phase
 * @returns {Promise<{db: import('better-sqlite3').Database, featureFlags: object, handle: string}|null>}
 */
export async function getCanonicalChatsDbSafe(request: import('express').Request, phase = 'reads') {
    const chatSlice = getCanonicalStorageSlice('chats');
    const featureFlags = chatSlice.getFeatureFlags();
    if (!featureFlags.enabled) {
        return null;
    }
    const handle = request.user?.profile?.handle ?? 'default-user';
    try {
        await ensureCanonicalSliceBackend('chats', request.user.directories, handle);
    } catch {
        return null;
    }
    const storageStatus = getCanonicalStorageStatus({
        handle,
        directories: request.user.directories,
        featureFlags,
    });
    if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
        return null;
    }
    const db = openCanonicalDatabase({ handle, directories: request.user.directories, featureFlags });
    if (!db) {
        return null;
    }
    const migrationStatus = runCanonicalMigrations(db, { strict: !!featureFlags.strict });
    if (!migrationStatus.ok) {
        return null;
    }
    const auditStatus = getPersistedCanonicalAuditStatus(db, { scope: chatSlice.auditScope });
    const rollback = chatSlice.getRollbackBlockers({
        db,
        featureFlags,
        phase,
        persistedAuditStatus: auditStatus,
    });
    if (!rollback.ok) {
        return null;
    }
    return { db, featureFlags, handle };
}

/**
 * Lists canonical chat sessions for one character, or null when the canonical
 * chats slice cannot serve reads (the caller reports the listing failed).
 * @param {import('express').Request} request Request object
 * @param {string} ownerId Character internal name
 * @returns {Promise<object[]|null>} Chat info payloads, or null when inactive
 */

/**
 * Lists canonical chat sessions for one character, or null when the canonical
 * chats slice cannot serve reads (the caller reports the listing failed).
 * @param {import('express').Request} request Request object
 * @param {string} ownerId Character internal name
 * @returns {Promise<object[]|null>} Chat info payloads, or null when inactive
 */
export async function listCanonicalCharacterChatsSafe(request: import('express').Request, ownerId: string) {
    const state = await getCanonicalChatsDbSafe(request, 'reads');
    if (!state) {
        return null;
    }
    reconcileCanonicalChatSources({
        db: state.db,
        directories: request.user.directories,
        ownerType: 'character',
        ownerId,
    });
    return listCanonicalCharacterChatPayload({
        db: state.db,
        ownerId,
        metadata: !!request.body?.metadata,
    });
}

/**
 * Commits a canonical chat session for a character import path (BYAF), or null
 * when canonical chats cannot serve writes. The projected JSONL file is
 * materialized only while chats projection is 'sync'.
 * @param {import('express').Request} request Request object
 * @param {string} ownerId Character internal name
 * @param {string} filePath Legacy chat file destination
 * @param {string} jsonlData Full chat JSONL payload
 * @returns {Promise<object|null>} Canonical write result or null when unavailable
 */

/**
 * Commits a canonical chat session for a character import path (BYAF), or null
 * when canonical chats cannot serve writes. The projected JSONL file is
 * materialized only while chats projection is 'sync'.
 * @param {import('express').Request} request Request object
 * @param {string} ownerId Character internal name
 * @param {string} filePath Legacy chat file destination
 * @param {string} jsonlData Full chat JSONL payload
 * @returns {Promise<object|null>} Canonical write result or null when unavailable
 */
export async function writeCanonicalChatSafe(request: import('express').Request, ownerId: string, filePath: string, jsonlData: string) {
    const state = await getCanonicalChatsDbSafe(request, 'writes');
    if (!state) {
        return null;
    }
    const sourcePath = path.relative(request.user.directories.root, filePath).split(path.sep).join('/');
    const result = writeCanonicalChatPayload({
        db: state.db,
        locator: { ownerType: 'character', ownerId, sourcePath },
        payload: parseCanonicalChatJsonl(jsonlData),
        operation: 'import',
        condition: { create: true },
        projection: getCanonicalStorageSlice('chats').getProjectionMode(),
        projectJsonl(projectedJsonl) {
            const dir = path.dirname(filePath);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            writeFileAtomicSync(filePath, projectedJsonl, 'utf8');
        },
    });
    return result;
}

/**
 * Commits a user-images asset through canonical managed media, or null when the
 * slice cannot serve writes (the caller skips the asset).
 * @param {import('express').Request} request Request object
 * @param {string} compatibilityPath Path relative to the user root
 * @param {Buffer} contents File bytes
 * @param {object} [options] Extra write options (displayName, mediaType)
 * @returns {Promise<object|null>} Canonical write result or null
 */

/**
 * Commits a user-images asset through canonical managed media, or null when the
 * slice cannot serve writes (the caller skips the asset).
 * @param {import('express').Request} request Request object
 * @param {string} compatibilityPath Path relative to the user root
 * @param {Buffer} contents File bytes
 * @param {object} [options] Extra write options (displayName, mediaType)
 * @returns {Promise<object|null>} Canonical write result or null
 */
export async function writeCanonicalManagedMediaSafe(request: import('express').Request, compatibilityPath: string, contents: Buffer, options: { displayName?: string; mediaType?: string | null } = {}) {
    try {
        const handle = request.user?.profile?.handle ?? 'default-user';
        await ensureCanonicalSliceBackend('managed_media', request.user.directories, handle);
        const result = await writeCanonicalManagedMedia({
            handle,
            directories: request.user.directories,
            compatibilityPath,
            ownerType: 'user_image',
            ownerId: compatibilityPath,
            role: 'user_image',
            displayName: options.displayName ?? path.basename(compatibilityPath),
            contents,
            mediaType: options.mediaType ?? null,
        });
        return (result as typeof result & { authorityCommitted?: boolean }).authorityCommitted ? result : null;
    } catch {
        return null;
    }
}
