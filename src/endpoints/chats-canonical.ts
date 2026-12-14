import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageStatus, openCanonicalDatabase, withCanonicalTransaction } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus, invalidateCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { readCanonicalChatPayload, serializeCanonicalChatPayload } from './canonical-chat-read-service.ts';
import { reconcileCanonicalChatSources } from '../canonical-chat-shadow-import.ts';
import { calculateCharacterChatStats, getCharacterChatDirectory } from './character-file-snapshot.ts';
import { CHAT_IMPORT_ERROR_KINDS, createCharacterChatImportPlan } from './chat-import-service.ts';
import { calculateCanonicalCharacterChatStats, getCanonicalChatSession } from './canonical-chat-store.ts';

type Directories = import('../user-types.ts').UserDirectoryList;
type Database = import('node:sqlite').DatabaseSync;
type Locator = Parameters<typeof readCanonicalChatPayload>[1];
type Flags = ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>;

export function rejectGroupChatRequest(request: Request, response: Response, next: NextFunction) {
    if (request.body?.is_group) {
        return response.status(400).send({ error: 'group chats are not supported' });
    }
    return next();
}

export function getRequestHandle(request: Request) {
    return request.user?.profile?.handle ?? (request.user as typeof request.user & { handle?: string })?.handle ?? 'default-user';
}

export async function getCanonicalChatReadState(request: Request) {
    const chatSlice = getCanonicalStorageSlice('chats');
    const featureFlags = chatSlice.getFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false as const, reason: 'canonical_storage_disabled', featureFlags };
    }
    await ensureCanonicalSliceBackend('chats', request.user.directories, getRequestHandle(request));
    if (!featureFlags.reads) {
        return { ok: false as const, reason: 'canonical_reads_disabled', featureFlags };
    }

    const handle = getRequestHandle(request);
    const storageStatus = getCanonicalStorageStatus({
        handle,
        directories: request.user.directories,
        featureFlags,
    });
    if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
        return {
            ok: false as const,
            reason: storageStatus.disabledReason ?? 'canonical_storage_unavailable',
            featureFlags,
        };
    }

    const db = openCanonicalDatabase({
        handle,
        directories: request.user.directories,
        featureFlags,
    });
    if (!db) {
        return { ok: false as const, reason: 'canonical_storage_unavailable', featureFlags };
    }

    const migrationStatus = runCanonicalMigrations(db, { strict: !!featureFlags.strict });
    if (!migrationStatus.ok) {
        return { ok: false as const, reason: 'migration_blocked', featureFlags, migrationStatus };
    }

    const auditStatus = getPersistedCanonicalAuditStatus(db, { scope: chatSlice.auditScope });
    const rollback = chatSlice.getRollbackBlockers({
        db,
        featureFlags,
        phase: 'reads',
        persistedAuditStatus: auditStatus,
    });
    if (!rollback.ok) {
        const reason = rollback.blockers[0]?.code ?? auditStatus.reason ?? 'chat_audit_blocked';
        return { ok: false as const, reason, featureFlags, auditStatus, rollback };
    }

    return { ok: true as const, db, featureFlags, auditStatus };
}

export async function getCanonicalChatWriteState(request: Request) {
    const chatSlice = getCanonicalStorageSlice('chats');
    const featureFlags = chatSlice.getFeatureFlags();
    if (!featureFlags.enabled || !featureFlags.writes) {
        return {
            ok: false as const,
            fallback: true,
            reason: !featureFlags.enabled ? 'canonical_storage_disabled' : 'canonical_writes_disabled',
            featureFlags,
        };
    }
    if (!featureFlags.reads) {
        return {
            ok: false as const,
            blocked: true,
            reason: 'canonical_reads_disabled',
            featureFlags,
        };
    }

    const readState = await getCanonicalChatReadState(request);
    if (!readState.ok) {
        return { ...readState, blocked: true };
    }

    const rollback = chatSlice.getRollbackBlockers({
        db: readState.db,
        featureFlags: readState.featureFlags,
        phase: 'writes',
        persistedAuditStatus: readState.auditStatus,
    });
    if (!rollback.ok) {
        const reason = rollback.blockers[0]?.code ?? 'canonical_chat_write_blocked';
        return { ...readState, ok: false as const, blocked: true, reason, rollback };
    }

    return readState;
}

export function getChatsProjectionMode() {
    return getCanonicalStorageSlice('chats').getProjectionMode();
}

export function sendCanonicalChatWriteBlocked(response: Response, writeState: { reason?: string }) {
    return response.status(503).send({
        error: 'canonical_chat_write_blocked',
        reason: writeState.reason ?? 'canonical_chat_write_blocked',
    });
}

export function sendCanonicalChatWriteRejected(response: Response, result: { reason?: string; path?: string }) {
    return response.status(400).send({
        error: 'canonical_chat_write_rejected',
        reason: result.reason ?? 'canonical_chat_write_rejected',
        ...(result.path ? { path: result.path } : {}),
    });
}

export function getCanonicalChatLocator(directories: Directories, { ownerType, ownerId, filePath }: { ownerType: 'character'; ownerId: string; filePath: string }) {
    return {
        ownerType,
        ownerId,
        sourcePath: path.relative(directories.root, filePath).split(path.sep).join('/'),
    };
}

export function chatOperationIdentity(request: Request, kind: string, locator: Locator) {
    const id = request.body?.operationId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return null;
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify([kind, locator, request.body])).digest('hex');
    return { id, fingerprint };
}

export function sendCanonicalChatReadBlocked(response: Response, readState: { reason?: string }) {
    return response.status(503).send({
        error: 'canonical_chat_read_blocked',
        reason: readState.reason ?? 'canonical_chat_read_blocked',
    });
}

export function reconcileCanonicalChatLocator(db: Database, directories: Directories, locator: Locator) {
    reconcileCanonicalChatSources({
        db,
        directories: {
            root: directories.root,
            chats: directories.chats,
        },
        ownerType: locator.ownerType,
        ownerId: locator.ownerId,
        filePaths: [path.join(directories.root, locator.sourcePath)],
    });
}

export async function readCanonicalChatRoutePayload(request: Request, locator: Locator) {
    const readState = await getCanonicalChatReadState(request);
    if (!readState.ok) {
        return { active: false, payload: null, reason: readState.reason };
    }

    reconcileCanonicalChatLocator(readState.db, request.user.directories, locator);
    return withCanonicalTransaction(readState.db, db => ({
        active: true,
        payload: readCanonicalChatPayload(db, locator),
        version: getCanonicalChatSession(db, locator)?.concurrency_token ?? null,
        db,
    }));
}

export async function serializeCanonicalChatRoutePayload(request: Request, locator: Locator) {
    const readState = await getCanonicalChatReadState(request);
    if (!readState.ok) {
        return { active: false, jsonl: null, reason: readState.reason };
    }

    reconcileCanonicalChatLocator(readState.db, request.user.directories, locator);
    return {
        active: true,
        jsonl: serializeCanonicalChatPayload(readState.db, locator),
        db: readState.db,
    };
}

/**
 * @param {string | null} handle
 * @param {import('../user-types.ts').UserDirectoryList} directories
 * @param {string | undefined} avatar
 * @param {string} operation
 * @returns {void}
 */
export function syncCanonicalChatStatsAfterCharacterChatMutation(handle: string | null, directories: import('../user-types.ts').UserDirectoryList, avatar: string | undefined, operation: string) {
    // All callers follow a successful ordinary canonical write. With projection
    // off that transaction already maintains stats; never overwrite it later.
    if (getChatsProjectionMode() === 'off') return;

    if (!avatar) {
        return;
    }

    const characterSlice = getCanonicalStorageSlice('characters');
    const featureFlags = characterSlice.getFeatureFlags();
    if (featureFlags.enabled && featureFlags.chatStats) {
        try {
            updateCanonicalCharacterChatStats(handle, directories, avatar, operation, featureFlags);
            return;
        } catch (error) {
            invalidateCanonicalChatStatsAuditSafe(handle, directories, avatar, operation, featureFlags, 'audit_stale_after_chat_stats_sync_failure');
            console.warn(`Canonical chat stats sync skipped after ${operation} for ${avatar}; keeping file-backed mutation result:`, error);
            return;
        }
    }

    invalidateCanonicalChatStatsAuditSafe(
        handle,
        directories,
        avatar,
        operation,
        characterSlice.getAuditTrackingFeatureFlags(),
    );
}

export function invalidateCanonicalChatStatsAuditSafe(handle: string | null, directories: Directories, avatar: string | undefined, operation: string, featureFlags: Flags, reason = 'audit_stale_after_chat_stats_change') {
    try {
        if (!featureFlags.enabled) {
            return;
        }

        const storageStatus = getCanonicalStorageStatus({ handle: handle as string, directories, featureFlags });
        if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
            return;
        }

        const db = openCanonicalDatabase({ handle: handle as string, directories, featureFlags });
        if (!db) {
            return;
        }

        invalidateCanonicalAuditStatus(db, {
            handle,
            reason,
            source: `${operation}:${avatar}`,
        });
    } catch (error) {
        console.warn(`Canonical audit invalidation skipped after ${operation} for ${avatar}:`, error);
    }
}

export function createCanonicalChatStatsError(reason: string, operation: string, avatar: string) {
    const error = new Error(`Canonical chat stats update failed after ${operation} for ${avatar}: ${reason}`) as Error & { reason: string };
    error.name = 'CanonicalChatStatsUpdateError';
    error.reason = reason;
    return error;
}

export function updateCanonicalCharacterChatStats(handle: string | null, directories: Directories, avatar: string, operation: string, featureFlags: Flags) {
    const storageStatus = getCanonicalStorageStatus({ handle: handle as string, directories, featureFlags });
    if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
        throw createCanonicalChatStatsError(storageStatus.disabledReason ?? 'canonical_runtime_unsupported', operation, avatar);
    }

    const db = openCanonicalDatabase({ handle: handle as string, directories, featureFlags });
    if (!db) {
        throw createCanonicalChatStatsError('canonical_db_unavailable', operation, avatar);
    }

    const migrationStatus = runCanonicalMigrations(db, { strict: !!featureFlags.strict });
    if (!migrationStatus.ok) {
        throw createCanonicalChatStatsError('canonical_migration_blocked', operation, avatar);
    }

    const chatsSlice = getCanonicalStorageSlice('chats');
    const chatsFlags = chatsSlice.getFeatureFlags();
    const stats = chatsFlags.enabled && chatsFlags.writes && chatsSlice.getProjectionMode() === 'off'
        ? calculateCanonicalCharacterChatStats(db, avatar.replace(/\.png$/i, ''))
        : calculateCharacterChatStats(getCharacterChatDirectory(directories, avatar));
    const nowMs = Date.now();
    const result = withCanonicalTransaction(db, txnDb => txnDb.prepare(`
        INSERT INTO character_chat_stats (
            character_id,
            chat_count,
            chat_size_bytes,
            date_last_chat_ms,
            stats_updated_at_ms
        )
        SELECT
            characters.id,
            ?,
            ?,
            ?,
            ?
        FROM characters
        WHERE characters.avatar_filename = ?
            AND characters.deleted_at_ms IS NULL
        ON CONFLICT(character_id) DO UPDATE SET
            chat_count = excluded.chat_count,
            chat_size_bytes = excluded.chat_size_bytes,
            date_last_chat_ms = excluded.date_last_chat_ms,
            stats_updated_at_ms = excluded.stats_updated_at_ms
    `).run(
        stats.chatCount,
        stats.chatSize,
        stats.dateLastChat,
        nowMs,
        avatar,
    ));

    if (result.changes < 1) {
        throw createCanonicalChatStatsError('canonical_character_missing', operation, avatar);
    }
}

export function warnAboutChatImportFailure(importPlan: Extract<ReturnType<typeof createCharacterChatImportPlan>, { ok: false }>) {
    if (importPlan.error) {
        console.error(importPlan.error);
        return;
    }

    if (importPlan.errorKind === CHAT_IMPORT_ERROR_KINDS.UNSUPPORTED_JSON_FORMAT) {
        console.error('Incorrect chat format .json');
        return;
    }

    if (importPlan.errorKind === CHAT_IMPORT_ERROR_KINDS.INVALID_JSONL_FORMAT) {
        console.error('Incorrect chat format .jsonl');
        return;
    }

    console.error(`Chat import failed: ${importPlan.errorKind}`);
}
