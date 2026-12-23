import sanitize from '../util-filename.ts';

import {
    buildProjectionRepairDetails,
    canonicalUnavailableResult,
    exists,
    failureResult,
    getDirectories,
    joinPath,
    maybeCommitCanonicalWrite,
    maybeRecordProjectionRepair,
    okResult,
    projectionFailedResult,
    unlinkFile,
} from './character-write-service-helpers.ts';
import type {
    DeleteCharacterOptions,
    CharacterWriteResult,
} from './character-write-service.ts';

/**
 * @param {object} options
 * @param {import('../user-types.ts').UserDirectoryList} [options.directories]
 * @param {string} [options.avatarName]
 * @param {import('express').Request} options.request
 * @param {boolean} [options.deleteChats]
 * @param {object} options.dependencies
 * @returns {Promise<{ ok: boolean, avatarName?: string, reason?: string, message?: string, authorityCommitted?: boolean, repairKey?: string, avatarPath?: string }>}
 */
export async function deleteCharacterCard({
    request,
    directories,
    avatarName = null,
    deleteChats = false,
    deleteWorlds,
    dependencies,
}: DeleteCharacterOptions): Promise<CharacterWriteResult> {
    const userDirectories = getDirectories({ request, directories });
    const targetAvatarName = avatarName ?? request.body?.avatar_url;
    const avatarPath = joinPath(dependencies, userDirectories.characters, targetAvatarName);

    if (!(await dependencies.characterExists?.(userDirectories, targetAvatarName))) {
        return {
            ...failureResult('missing_avatar', 'Error: character file does not exist', targetAvatarName),
            avatarPath,
        };
    }

    const canonicalResult = await maybeCommitCanonicalWrite(dependencies, 'delete', {
        avatarName: targetAvatarName,
        deleteChats,
        ...(deleteWorlds?.length ? { deleteWorlds } : {}),
        directories: userDirectories,
        request,
    });

    if (!canonicalResult.authorityCommitted) {
        return canonicalUnavailableResult(targetAvatarName);
    }

    const worldCleanup = { deletedWorlds: canonicalResult.deletedWorlds, worldCleanupWarning: canonicalResult.worldCleanupWarning };
    try {
        if (canonicalResult.projection !== 'off' || exists(dependencies, avatarPath)) {
            unlinkFile(dependencies, avatarPath);
        }
        dependencies.removeCompatibilityLedgerEntry?.(avatarPath, userDirectories, request.user.profile?.handle ?? null);
        dependencies.invalidateThumbnail?.(userDirectories, 'avatar', targetAvatarName);

        if (deleteChats) {
            const chatsDirectoryName = sanitize(targetAvatarName.replace(/\.png$/i, ''));
            const chatsPath = joinPath(dependencies, userDirectories.chats, chatsDirectoryName);
            await dependencies.removeDirectory(chatsPath);
        }
    } catch {
        await maybeRecordProjectionRepair(dependencies, {
            repairKey: canonicalResult.repairKey,
            repairType: 'character_projection',
            avatarName: targetAvatarName,
            operation: 'delete',
            reason: 'projection_failed',
            directories: userDirectories,
            handle: request.user.profile?.handle ?? null,
            details: buildProjectionRepairDetails({
                avatarName: targetAvatarName,
                deleteChats,
                sourceAvatarPath: avatarPath,
                chatsDirectoryName: sanitize(targetAvatarName.replace(/\.png$/i, '')),
            }),
        });
        return { ...projectionFailedResult(targetAvatarName, canonicalResult.repairKey), ...worldCleanup };
    }

    return { ...okResult(targetAvatarName), ...worldCleanup };
}
