import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import sanitize from '../util-filename.ts';
import { setPath } from '../object-utils.ts';

import { DEFAULT_AVATAR_PATH } from '../constants.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageStatus, openCanonicalDatabase, withCanonicalTransaction } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus, invalidateCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { renameCharacterAvatarBlobReference, retireCharacterAvatarBlobReference } from '../canonical-avatar-blobs.ts';
import { getCanonicalFlagContractStatus } from '../canonical-sqlite-rollout-contract.ts';
import { toShallow } from './character-card-helpers.ts';
import { charaFormatData, getCharaCardV2 } from './character-card-v2.ts';
import {
    markCanonicalCharacterDeleted,
    recordProjectionRepair as persistProjectionRepair,
    renameCanonicalCharacter,
    upsertCanonicalCharacter,
    assertCanonicalCharacterCardCurrent,
} from './character-store.ts';
import { mutateCharacterMediaAuthorizationInTransaction } from './settings-store.ts';
import { invalidateDirectory } from './settings-cache.ts';
import { getCanonicalWorldInfoWriteState } from './worldinfo-routes.ts';
import { markCanonicalWorldInfoBookDeleted, normalizeCanonicalWorldInfoName } from './world-info-store.ts';
import { recordWorldProjectionIntent, replayWorldProjection } from '../canonical-world-info-projection.ts';
import { deleteCanonicalChatSessionsForOwner, retargetCanonicalChatSessionsOwner } from './canonical-chat-store.ts';
import { scanCharacterDeleteWorldReferences } from './character-delete-preflight-routes.ts';
import { invalidateThumbnail } from './thumbnails.ts';
import { readCharacterData, writeCharacterData } from './characters-cache.ts';
import {
    canonicalCharacterExistsSafe,
    createCanonicalWriteBlockedError,
    ensureCharacterBackend,
    getCanonicalCharacterCardJsonSafe,
    getCanonicalCharacterFeatureFlags,
    invalidateCanonicalCharacterAuditSafe,
    removeCharacterFileLedgerEntrySafe,
} from './characters-backend.ts';
import { getPngName } from './characters-import-persist.ts';
import type { CanonicalWriteOperation, CanonicalWritePayload, ProjectionRepair } from './character-write-service.ts';

type CanonicalWriteContext = { db: import('node:sqlite').DatabaseSync; handle: string | null; directories: import('../user-types.ts').UserDirectoryList; sliceFeatureFlags: ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>; characterSlice: ReturnType<typeof getCanonicalStorageSlice>; operation: CanonicalWriteOperation; payload: CanonicalWritePayload; nowMs: number; repairKey: string; payloadAvatar: string | undefined; };
type CanonicalWriteOutcome = { mediaAuthorization?: unknown; settingsRevision?: number; cardVersion?: string; deletedWorlds?: string[]; worldCleanupWarning?: boolean };

async function openCharacterWriteDatabase(payload: CanonicalWritePayload): Promise<{ db: import('node:sqlite').DatabaseSync; handle: string | null; directories: import('../user-types.ts').UserDirectoryList; sliceFeatureFlags: ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>; characterSlice: ReturnType<typeof getCanonicalStorageSlice> }> {
    const featureFlags = getCanonicalCharacterFeatureFlags();
    if (!featureFlags.enabled) {
        throw createCanonicalWriteBlockedError('canonical_storage_disabled');
    }
    const characterSlice = getCanonicalStorageSlice('characters');
    const sliceFeatureFlags = characterSlice.getFeatureFlags(featureFlags);
    const flagContract = getCanonicalFlagContractStatus(sliceFeatureFlags);
    if (!flagContract.ok) {
        throw createCanonicalWriteBlockedError(flagContract.blockingReason);
    }
    const handle = payload.request?.user?.profile?.handle ?? null;
    const directories = payload.directories;
    await ensureCharacterBackend(directories, handle);
    const storageStatus = getCanonicalStorageStatus({ handle, directories, featureFlags: sliceFeatureFlags });
    if (!storageStatus.supported || storageStatus.disabledReason === 'migration_blocked') {
        throw createCanonicalWriteBlockedError(storageStatus.disabledReason ?? 'canonical_runtime_blocked');
    }
    const db = openCanonicalDatabase({ handle, directories, featureFlags: sliceFeatureFlags });
    if (!db) {
        throw createCanonicalWriteBlockedError('canonical_db_unavailable');
    }
    const migrationStatus = runCanonicalMigrations(db, { strict: true });
    if (!migrationStatus.ok) {
        throw createCanonicalWriteBlockedError('canonical_migration_blocked');
    }
    return { db, handle, directories, sliceFeatureFlags, characterSlice };
}

function assertCanonicalWriteAllowed(ctx: { db: import('node:sqlite').DatabaseSync; sliceFeatureFlags: ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>; characterSlice: ReturnType<typeof getCanonicalStorageSlice> }) {
    const auditStatus = getPersistedCanonicalAuditStatus(ctx.db, { scope: ctx.characterSlice.auditScope });
    const rollbackBlockers = ctx.characterSlice.getRollbackBlockers({
        db: ctx.db,
        featureFlags: ctx.sliceFeatureFlags,
        persistedAuditStatus: auditStatus,
        phase: ctx.sliceFeatureFlags.chatStats ? 'chatStats' : 'writes',
    });
    if (!rollbackBlockers.ok) {
        const blockedReason = rollbackBlockers.blockers[0]?.code ?? auditStatus.reason ?? 'canonical_write_blocked';
        throw createCanonicalWriteBlockedError(blockedReason);
    }
}

async function performCanonicalRename(ctx: CanonicalWriteContext): Promise<CanonicalWriteOutcome> {
    const { db, payload, nowMs, payloadAvatar } = ctx;
    const fullPayload = JSON.parse(payload.characterData!);
    fullPayload.json_data = payload.characterData;
    fullPayload.avatar = payloadAvatar;
    const shallowPayload = toShallow(fullPayload);
    const outcome: CanonicalWriteOutcome = {};
    withCanonicalTransaction(db, txnDb => {
        const renameResult = renameCanonicalCharacter(txnDb, {
            oldAvatarFilename: payload.oldAvatarName!,
            newAvatarFilename: payload.newAvatarName!,
            fullPayload,
            shallowPayload,
            updatedAtMs: nowMs,
        });
        if ((renameResult?.changes ?? 0) === 0) {
            throw new Error(`Canonical rename target not found: ${payload.oldAvatarName}`);
        }
        const authorization = mutateCharacterMediaAuthorizationInTransaction(txnDb, { userId: ctx.handle, characterId: payload.oldAvatarName, newCharacterId: payload.newAvatarName });
        outcome.mediaAuthorization = authorization.power_user;
        outcome.settingsRevision = authorization.revision;
        renameCharacterAvatarBlobReference(txnDb, payload.oldAvatarName!, payload.newAvatarName!);
        retargetCanonicalChatSessionsOwner(txnDb, {
            oldOwnerId: payload.oldInternalName!,
            newOwnerId: payload.newInternalName!,
            nowMs,
        });
    });
    return outcome;
}

async function performCanonicalDelete(ctx: CanonicalWriteContext): Promise<CanonicalWriteOutcome> {
    const { db, payload, directories, handle, nowMs } = ctx;
    const worldRepairs: string[] = [];
    const requested = new Set(payload.deleteWorlds ?? []);
    const worldHandle = handle ?? path.basename(directories.root);
    let worldCleanupWarning = false;
    if (requested.size) {
        try {
            for (const slice of ['settings', 'chats']) {
                if (!(await ensureCanonicalSliceBackend(slice, directories, handle)).ok) throw new Error(`${slice} unavailable`);
            }
            const worldState = await getCanonicalWorldInfoWriteState(payload.request);
            if (!worldState.ok) throw new Error(worldState.reason);
        } catch (error) {
            worldCleanupWarning = true;
            console.warn('World cleanup unavailable:', error);
        }
    }
    const deletedWorlds: string[] = [];
    withCanonicalTransaction(db, txnDb => {
        let candidates: string[] = [];
        if (requested.size && !worldCleanupWarning) {
            try {
                const { worldsByAvatar } = scanCharacterDeleteWorldReferences(txnDb, worldHandle);
                candidates = [...worldsByAvatar.get(payload.avatarName!) ?? []].filter(name => requested.has(name));
            } catch (error) {
                worldCleanupWarning = true;
                console.warn('Could not read world cleanup candidates:', error);
            }
        }
        const deleteResult = markCanonicalCharacterDeleted(txnDb, {
            avatarFilename: payload.avatarName!,
            deletedAtMs: nowMs,
        });
        if ((deleteResult?.changes ?? 0) === 0) {
            throw new Error(`Canonical delete target not found: ${payload.avatarName}`);
        }
        mutateCharacterMediaAuthorizationInTransaction(txnDb, { userId: handle, characterId: payload.avatarName });
        retireCharacterAvatarBlobReference(txnDb, payload.avatarName!);
        if (payload.deleteChats) {
            deleteCanonicalChatSessionsForOwner(
                txnDb,
                String(payload.avatarName ?? '').replace(/\.png$/i, ''),
            );
        }
        if (!candidates.length) return;
        txnDb.exec('SAVEPOINT character_world_cleanup');
        try {
            const { boundCharacters, otherReferences } = scanCharacterDeleteWorldReferences(txnDb, worldHandle);
            const mode = getCanonicalStorageSlice('world_info').getProjectionMode();
            for (const name of candidates) {
                if (boundCharacters.has(name) || otherReferences.has(name) || normalizeCanonicalWorldInfoName(name) !== name) continue;
                if (!markCanonicalWorldInfoBookDeleted(txnDb, { name, deletedAtMs: nowMs }).changes) continue;
                worldRepairs.push(recordWorldProjectionIntent(txnDb, { directories, name, action: 'delete', mode, nowMs }));
                deletedWorlds.push(name);
            }
            txnDb.exec('RELEASE character_world_cleanup');
        } catch (error) {
            txnDb.exec('ROLLBACK TO character_world_cleanup; RELEASE character_world_cleanup');
            deletedWorlds.length = 0;
            worldRepairs.length = 0;
            worldCleanupWarning = true;
            console.warn('World cleanup failed:', error);
        }
    });
    for (const repairKey of worldRepairs) {
        try {
            replayWorldProjection(db, { directories, repairKey });
        } catch (error) {
            worldCleanupWarning = true;
            console.warn('World cleanup projection failed:', error);
        }
    }
    if (worldRepairs.length) invalidateDirectory(directories.worlds);
    return { deletedWorlds, worldCleanupWarning };
}

function performCanonicalUpsert(ctx: CanonicalWriteContext): CanonicalWriteOutcome {
    const { db, payload, nowMs, payloadAvatar } = ctx;
    const fullPayload = JSON.parse(payload.characterData!);
    fullPayload.json_data = payload.characterData;
    fullPayload.avatar = payloadAvatar;
    const shallowPayload = toShallow(fullPayload);
    const outcome: CanonicalWriteOutcome = {};
    withCanonicalTransaction(db, txnDb => {
        if (payload.expectedCardJson !== undefined) {
            assertCanonicalCharacterCardCurrent(txnDb, payloadAvatar!, payload.expectedCardJson);
        }
        const existing = txnDb.prepare(`
                            SELECT id, created_at_ms FROM characters
                            WHERE avatar_filename = ? AND deleted_at_ms IS NULL
                        `).get(payloadAvatar!) as { id: string; created_at_ms: number } | undefined;
        upsertCanonicalCharacter(txnDb, {
            id: existing?.id ?? randomUUID(),
            avatarFilename: payloadAvatar!,
            fullPayload,
            shallowPayload,
            createdAtMs: existing?.created_at_ms ?? nowMs,
            updatedAtMs: nowMs,
        });
        outcome.cardVersion = (txnDb.prepare('SELECT card_json FROM characters WHERE avatar_filename = ? AND deleted_at_ms IS NULL').get(payloadAvatar!) as { card_json: string }).card_json;
    });
    return outcome;
}

async function performCanonicalWrite(operation: CanonicalWriteOperation, payload: CanonicalWritePayload) {
    const featureFlags = getCanonicalCharacterFeatureFlags();
    if (!featureFlags.enabled) {
        return { enabled: false, authorityCommitted: false, repairKey: null };
    }
    const opened = await openCharacterWriteDatabase(payload);
    assertCanonicalWriteAllowed(opened);
    const { db, handle, directories, sliceFeatureFlags, characterSlice } = opened;
    const nowMs = Date.now();
    const repairKey = `${operation}:${payload.avatarName ?? payload.newAvatarName}:${nowMs}`;
    const payloadAvatar = payload.newAvatarName ?? payload.avatarName;
    const ctx: CanonicalWriteContext = { db, handle, directories, sliceFeatureFlags, characterSlice, operation, payload, nowMs, repairKey, payloadAvatar };
    let outcome: CanonicalWriteOutcome;
    try {
        if (operation === 'rename') {
            outcome = await performCanonicalRename(ctx);
        } else if (operation === 'delete') {
            outcome = await performCanonicalDelete(ctx);
        } else {
            outcome = performCanonicalUpsert(ctx);
        }
    } catch (error) {
        if ((error as { code?: unknown } | null)?.code === 'CHARACTER_CARD_CONFLICT') throw error;
        // No file fallback exists anymore: a failed canonical commit
        // must surface instead of silently writing files.
        throw createCanonicalWriteBlockedError(`canonical_commit_failed:${String((error as { message?: unknown } | null)?.message ?? error)}`);
    }
    return {
        enabled: true,
        authorityCommitted: true,
        mediaAuthorization: outcome.mediaAuthorization,
        settingsRevision: outcome.settingsRevision,
        cardVersion: outcome.cardVersion,
        ...(operation === 'delete' ? { deletedWorlds: outcome.deletedWorlds, worldCleanupWarning: outcome.worldCleanupWarning } : {}),
        repairKey,
        projection: typeof characterSlice.getProjectionMode === 'function'
            ? characterSlice.getProjectionMode()
            : 'sync',
    };
}

async function recordProjectionRepair(repair: ProjectionRepair) {
    const featureFlags = getCanonicalCharacterFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false, skipped: true };
    }
    const handle = repair.handle ?? null;
    const directories = repair.directories;
    const db = openCanonicalDatabase({ handle, directories, featureFlags });
    if (!db) {
        return { ok: false, skipped: true };
    }
    persistProjectionRepair(db, {
        repairKey: repair.repairKey,
        repairType: repair.repairType,
        avatarFilename: repair.avatarName,
        reason: repair.reason,
        details: {
            operation: repair.operation,
            ...repair.details,
        },
    });
    invalidateCanonicalAuditStatus(db, {
        handle,
        reason: 'projection_repair_pending',
        source: `projection_repair:${repair.operation}`,
    });
    return { ok: true };
}

/**
 * @param {{ bustCache?: import('./character-write-service.ts').CharacterWriteDependencies['bustCache'] }} [options]
 * @returns {import('./character-write-service.ts').DeleteCharacterOptions['dependencies']}
 */
export function createCharacterWriteDependencies({ bustCache = null }: { bustCache?: import('./character-write-service.ts').CharacterWriteDependencies['bustCache'] } = {}): import('./character-write-service.ts').DeleteCharacterOptions['dependencies'] {
    return {
        defaultAvatarPath: DEFAULT_AVATAR_PATH,
        sanitizeName: sanitize,
        // Existing form and JSON inputs are unchecked at this dependency boundary.
        formatCharacterData: charaFormatData as import('./character-write-service.ts').CharacterWriteDependencies['formatCharacterData'],
        getPngName,
        readCharacterData,
        readCanonicalCharacterData: async (avatarName, directories) =>
            await getCanonicalCharacterCardJsonSafe(null, directories, avatarName) ?? undefined,
        characterExists: async (directories, avatarName) =>
            await canonicalCharacterExistsSafe(null, directories, avatarName),
        getCharaCardV2,
        setValue: setPath,
        fileExists: fs.existsSync,
        makeDirectory: fs.mkdirSync,
        unlinkFile: fs.unlinkSync,
        copyDirectory: (from, to) => fs.cpSync(from, to, { recursive: true }),
        removeDirectory: target => fs.promises.rm(target, { recursive: true, force: true }),
        joinPath: path.join,
        parsePath: path.parse,
        writeCharacterData,
        invalidateCanonicalAudit: invalidateCanonicalCharacterAuditSafe,
        removeCompatibilityLedgerEntry: (target, directories, handle) => removeCharacterFileLedgerEntrySafe(handle, directories, target),
        invalidateThumbnail,
        bustCache,
        performCanonicalWrite,
        recordProjectionRepair,
    };
}
