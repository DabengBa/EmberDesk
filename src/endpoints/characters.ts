import express from 'express';

import validateAvatarUrlMiddleware, { getFileNameValidationFunction } from '../middleware/validateFileName.ts';
import { getRequestSourceTabId, publishWorkspaceEvent } from './workspace-events.ts';
import cacheBuster from '../middleware/cacheBuster.ts';
import { characterLibraryEventsHandler } from './character-library-events.ts';
import type { Request, Response } from 'express';

import { applyInteractionPerfHeaders, diskCache, useShallowCharacters } from './characters-cache.ts';
import { applyAvatarCropResize, buildCharacterSnapshotRowForBackend } from './characters-image.ts';
import {
    canonicalCharacterExistsSafe,
    getCanonicalCharacterCardJsonSafe,
    getCanonicalWorldBindingScanState,
    getCharacterAvatarBlobContentsSafe,
    listCanonicalAvatarFilenamesSafe,
    listCanonicalCharacterChatsSafe,
} from './characters-backend.ts';
import { createCharacterReadDependencies } from './characters-hydrate.ts';
import { createCharacterWriteDependencies } from './characters-write-deps.ts';
import {
    canonicalReadErrorReason,
    sendCanonicalReadUnavailable,
    sendCharacterListResponse,
} from './characters-read-response.ts';
import { importCharacterUpload } from './characters-import.ts';
import { createCharacterImportHandler } from './character-import-routes.ts';
import { createCharacterWriteHandlers } from './character-write-routes.ts';
import { createCharacterReadHandlers } from './character-read-routes.ts';
import { createCharacterTransferHandlers } from './character-transfer-routes.ts';
import { createCharacterEditHandlers } from './character-edit-routes.ts';
import { createCharacterMergeHandler } from './character-merge-routes.ts';
import { createCharacterDeletePreflightHandler } from './character-delete-preflight-routes.ts';
import { createCharacterTextReplaceHandlers } from './character-replace-routes.ts';
import { coordinateWorkspaceWrite, coordinateReplaceIntent } from './coordinate-workspace-write.ts';

export { diskCache };
export { applyAvatarCropResize, buildCharacterSnapshotRowForBackend };

export const router = express.Router();
router.get('/events', characterLibraryEventsHandler);

function notifyCharacterUpdatedOnSuccess(action: 'create' | 'edit' | 'rename' | 'delete') {
    return (request: Request, response: Response, next: express.NextFunction) => {
        response.once('finish', () => {
            if (response.statusCode >= 200 && response.statusCode < 300) {
                const user = request.user as (typeof request.user & { handle?: string }) | undefined;
                const handle = user?.profile?.handle ?? user?.handle ?? 'default-user';
                const avatar = typeof request.body?.avatar_url === 'string'
                    ? request.body.avatar_url
                    : typeof request.body?.avatar === 'string'
                        ? request.body.avatar
                        : undefined;
                publishWorkspaceEvent(handle, {
                    type: 'character.updated',
                    ...(avatar ? { avatar } : {}),
                    action,
                    sourceTabId: getRequestSourceTabId(request),
                });
            }
        });
        next();
    };
}

const writeHandlers = createCharacterWriteHandlers({
    createWriteDependencies: createCharacterWriteDependencies,
    getBustCache: () => cacheBuster.bust.bind(cacheBuster),
});
router.post('/create', getFileNameValidationFunction('file_name'), notifyCharacterUpdatedOnSuccess('create'), writeHandlers.create);
router.post('/rename', validateAvatarUrlMiddleware, notifyCharacterUpdatedOnSuccess('rename'), writeHandlers.rename);
router.post('/edit', validateAvatarUrlMiddleware, notifyCharacterUpdatedOnSuccess('edit'), coordinateWorkspaceWrite('card', request => request.body?.avatar_url, writeHandlers.edit));

const editHandlers = createCharacterEditHandlers({ canonicalCharacterExistsSafe, getCanonicalCharacterCardJsonSafe, createCharacterWriteDependencies, cacheBuster });
router.post('/edit-avatar', validateAvatarUrlMiddleware, notifyCharacterUpdatedOnSuccess('edit'), editHandlers.editAvatar);
router.post('/edit-attribute', validateAvatarUrlMiddleware, notifyCharacterUpdatedOnSuccess('edit'), editHandlers.editAttribute);

router.post('/merge-attributes', getFileNameValidationFunction('avatar'), notifyCharacterUpdatedOnSuccess('edit'), createCharacterMergeHandler({ getCanonicalCharacterCardJsonSafe, listCanonicalAvatarFilenamesSafe, createCharacterWriteDependencies }));

const textReplaceHandlers = createCharacterTextReplaceHandlers({
    getCanonicalCharacterCardJson: getCanonicalCharacterCardJsonSafe,
    getCharacterWriteDependencies: () => createCharacterWriteDependencies({ bustCache: cacheBuster.bust.bind(cacheBuster) }),
});
router.post('/text-replace/preview', validateAvatarUrlMiddleware, textReplaceHandlers.preview);
router.post('/text-replace/apply', validateAvatarUrlMiddleware, notifyCharacterUpdatedOnSuccess('edit'), coordinateReplaceIntent(textReplaceHandlers.apply));

router.post('/delete-preflight', createCharacterDeletePreflightHandler(getCanonicalWorldBindingScanState));

router.post('/delete', validateAvatarUrlMiddleware, notifyCharacterUpdatedOnSuccess('delete'), writeHandlers.delete);

const readHandlers = createCharacterReadHandlers({
    shallow: useShallowCharacters,
    createReadDependencies: createCharacterReadDependencies,
    sendCanonicalReadUnavailable,
    canonicalReadErrorReason,
    applyInteractionPerfHeaders,
    sendCharacterListResponse,
    listCanonicalCharacterChats: listCanonicalCharacterChatsSafe,
});
router.post('/all', readHandlers.all);
router.post('/list', readHandlers.list);
router.post('/get', validateAvatarUrlMiddleware, readHandlers.get);
router.post('/chats', validateAvatarUrlMiddleware, readHandlers.chats);

router.post('/import', createCharacterImportHandler(importCharacterUpload));

const transferHandlers = createCharacterTransferHandlers({
    canonicalCharacterExistsSafe, listCanonicalAvatarFilenamesSafe, getCanonicalCharacterCardJsonSafe,
    getCharacterAvatarBlobContentsSafe, createCharacterWriteDependencies,
});
router.post('/duplicate', validateAvatarUrlMiddleware, transferHandlers.duplicate);
router.post('/export', validateAvatarUrlMiddleware, transferHandlers.exportCharacter);
