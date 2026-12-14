import express from 'express';
import type { Request } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sanitize from 'sanitize-filename';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import validateAvatarUrlMiddleware from '../middleware/validateFileName.ts';
import { tryParse, tryReadFileSync, tryWriteFileSync, tryDeleteFile, isPathUnderParent } from '../util.ts';
import { CHAT_IMPORT_UPLOAD_CLEANUP, createCharacterChatImportPlan } from './chat-import-service.ts';
import { registerChatGetRoute, registerChatSearchRoute, registerChatRecentRoute } from './chat-read-routes.ts';
import { registerChatSaveRoute, registerChatRenameRoute, registerChatDeleteRoute } from './chat-write-routes.ts';
import { registerChatGenerationRoutes } from './chat-generation-routes.ts';
import { registerChatMemoryRoutes } from './chat-memory-routes.ts';
import { registerChatImportRoute } from './chat-import-routes.ts';
import { registerChatExportRoute } from './chat-compatibility.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { invalidateCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { readCanonicalChatPayload } from './canonical-chat-read-service.ts';
import { reconcileCanonicalChatSources } from '../canonical-chat-shadow-import.ts';
import { readCanonicalRecentChatPayload, searchCanonicalChatPayload } from './canonical-chat-query-service.ts';
import { deleteCanonicalChat, parseCanonicalChatJsonl, renameCanonicalChat, writeCanonicalChatPayload } from './canonical-chat-write-service.ts';
import { getCanonicalChatOperation } from './canonical-chat-store.ts';
import { coordinateWorkspaceWrite, openRequestCoordinationDatabase } from './coordinate-workspace-write.ts';
import {
    chatOperationIdentity,
    getCanonicalChatLocator,
    getCanonicalChatReadState,
    getCanonicalChatWriteState,
    getChatsProjectionMode,
    getRequestHandle,
    readCanonicalChatRoutePayload,
    reconcileCanonicalChatLocator,
    rejectGroupChatRequest,
    sendCanonicalChatReadBlocked,
    sendCanonicalChatWriteBlocked,
    sendCanonicalChatWriteRejected,
    serializeCanonicalChatRoutePayload,
    syncCanonicalChatStatsAfterCharacterChatMutation,
    warnAboutChatImportFailure,
} from './chats-canonical.ts';
import { applyInteractionPerfChatTimestamp, checkChatIntegrity, checkIntegrity, CHAT_BACKUPS_PREFIX, getBackupFunction, getChatInfo } from './chats-info.ts';

export { CHAT_BACKUPS_PREFIX, getChatInfo };
export type { ChatInfo } from './chats-info.ts';

type Database = DatabaseSync;
type Locator = Parameters<typeof readCanonicalChatPayload>[1];

export const router = express.Router();

// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error
class IntegrityMismatchError extends Error {
    declare date: Date;
    constructor(...params: ConstructorParameters<typeof Error>) {
        // Pass remaining arguments (including vendor specific ones) to parent constructor
        super(...params);
        // Maintains proper stack trace for where our error was thrown (non-standard)
        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, IntegrityMismatchError);
        }
        this.date = new Date();
    }
}

export async function assertChatIntegrity(chatData: { chat_metadata?: { integrity?: string } }[], filePath: string, skipIntegrityCheck = false) {
    const doIntegrityCheck = (checkIntegrity && !skipIntegrityCheck);
    const chatIntegritySlug = doIntegrityCheck ? chatData?.[0]?.chat_metadata?.integrity : undefined;

    if (chatIntegritySlug && !await checkChatIntegrity(filePath, chatIntegritySlug)) {
        throw new IntegrityMismatchError(`Chat integrity check failed for "${filePath}". The expected integrity slug was "${chatIntegritySlug}".`);
    }
}

export function writeChatProjection(jsonlData: string, filePath: string, handle: string | null, cardName: string, backupDirectory: string) {
    tryWriteFileSync(filePath, jsonlData);
    getBackupFunction(handle)(backupDirectory, cardName, jsonlData);
}

export const chatRouteContext = {
    router,
    fs,
    path,
    crypto,
    sanitize,
    writeFileAtomicSync,
    validateAvatarUrlMiddleware,
    rejectGroupChatRequest,
    coordinateWorkspaceWrite,
    openRequestCoordinationDatabase,
    getCanonicalChatOperation,
    getCanonicalChatWriteState,
    getCanonicalChatReadState,
    getCanonicalChatLocator,
    chatOperationIdentity,
    getChatsProjectionMode,
    getRequestHandle,
    sendCanonicalChatWriteBlocked,
    sendCanonicalChatWriteRejected,
    sendCanonicalChatReadBlocked,
    writeCanonicalChatPayload,
    deleteCanonicalChat,
    renameCanonicalChat,
    parseCanonicalChatJsonl,
    invalidateCanonicalAuditStatus,
    getCanonicalStorageSlice,
    writeChatProjection,
    getBackupFunction,
    IntegrityMismatchError,
    applyInteractionPerfChatTimestamp,
    syncCanonicalChatStatsAfterCharacterChatMutation,
    tryDeleteFile,
    isPathUnderParent,
    serializeCanonicalChatRoutePayload,
    createCharacterChatImportPlan,
    CHAT_IMPORT_UPLOAD_CLEANUP,
    warnAboutChatImportFailure,
    reconcileCanonicalChatSources,
    searchCanonicalChatPayload,
    readCanonicalRecentChatPayload,
    getChatInfo,
};

registerChatSaveRoute(chatRouteContext);
registerChatGenerationRoutes(chatRouteContext);
registerChatMemoryRoutes(chatRouteContext);

/**
 * Gets the chat as an object.
 * @param {string} chatFilePath The full chat file path.
 * @returns {Array}} If the chatFilePath cannot be read, this will return [].
 */
export function getChatData(chatFilePath: string) {
    let chatData = [];

    const chatJSON = tryReadFileSync(chatFilePath) ?? '';
    if (chatJSON.length > 0) {
        const lines = chatJSON.split('\n');
        // Iterate through the array of strings and parse each line as JSON
        chatData = lines.map(line => tryParse(line)).filter(x => x);
    } else {
        console.warn(`File not found: ${chatFilePath}. The chat does not exist or is empty.`);
    }

    return chatData;
}

registerChatGetRoute(router, {
    rejectGroupChatRequest,
    getCanonicalChatLocator,
    readCanonicalChatRoutePayload,
    sendCanonicalChatReadBlocked,
});

registerChatRenameRoute(chatRouteContext);

registerChatDeleteRoute(chatRouteContext);

registerChatExportRoute(chatRouteContext);

registerChatImportRoute(chatRouteContext);

registerChatSearchRoute(chatRouteContext);

registerChatRecentRoute(chatRouteContext);

/**
 * Opens the canonical chat session the text-replace feature targets, running
 * the same write-state gate and file→canonical reconciliation the /save route
 * uses. Returns { ok:false, reason } when chat writes are blocked.
 *
 * @param {import('express').Request} request Express request
 * @param {{ ownerId: string, chatFileName: string }} options Character internal name + chat file name (without .jsonl)
 * @returns {Promise<{ ok: boolean, reason?: string, db?: object, locator?: object, filePath?: string, cardName?: string }>}
 */
export async function openCanonicalChatForTextReplace(request: import('express').Request, { ownerId, chatFileName }: { ownerId: string; chatFileName: string }) {
    const writeState = await getCanonicalChatWriteState(request);
    if (!writeState.ok) {
        return { ok: false as const, reason: writeState.reason ?? 'canonical_chat_write_blocked' };
    }
    const cardName = String(ownerId);
    const filePath = path.join(request.user.directories.chats, cardName, sanitize(`${String(chatFileName)}.jsonl`));
    if (!isPathUnderParent(request.user.directories.chats, filePath)) {
        return { ok: false as const, reason: 'invalid_chat_path' };
    }
    const locator = getCanonicalChatLocator(request.user.directories, {
        ownerType: 'character',
        ownerId: cardName,
        filePath,
    });
    reconcileCanonicalChatLocator(writeState.db, request.user.directories, locator);
    return { ok: true as const, db: writeState.db, locator, filePath, cardName };
}

/**
 * Writes a transformed chat payload through the canonical write path —
 * same transaction, projection, backup, and audit-invalidation semantics as
 * /save — then refreshes the character chat-stats cache.
 *
 * @param {import('express').Request} request Express request
 * @param {{ db: object, locator: object, filePath: string, cardName: string, avatarUrl: string, payload: Array<object> }} options
 * @returns {{ ok: boolean, authorityCommitted?: boolean, reason?: string, repairKey?: string }}
 */
export function writeCanonicalChatForTextReplace(request: Request, { db, locator, filePath, cardName, avatarUrl, payload, version }: { db: Database; locator: Locator; filePath: string; cardName: string; avatarUrl: string; payload: Parameters<typeof writeCanonicalChatPayload>[0]['payload']; version?: string }): { ok: boolean; authorityCommitted?: boolean; reason?: string; repairKey?: string } {
    if (typeof version !== 'string' || !version) return { ok: false as const, authorityCommitted: false, reason: 'missing_chat_version' };
    const handle = getRequestHandle(request);
    const result = writeCanonicalChatPayload({
        db,
        locator,
        payload,
        operation: 'text-replace',
        condition: { version },
        projection: getChatsProjectionMode(),
        projectJsonl(jsonlData) {
            writeChatProjection(jsonlData, filePath, handle, cardName, request.user.directories.backups);
        },
        onAuthorityCommitted(jsonlData) {
            getBackupFunction(handle)(request.user.directories.backups, cardName, jsonlData);
        },
        onProjectionFailure() {
            invalidateCanonicalAuditStatus(db, {
                scope: getCanonicalStorageSlice('chats').auditScope,
                handle,
                reason: 'audit_stale_after_chat_projection_failure',
                source: 'chat:text-replace',
            });
        },
    });
    if (result.ok) {
        applyInteractionPerfChatTimestamp(filePath);
        syncCanonicalChatStatsAfterCharacterChatMutation(handle, request.user.directories, avatarUrl, 'text replace');
    }
    return result;
}
