import type {} from 'multer';
import type { ChatRouteContext } from './chat-route-context.ts';
import type { Request, Response } from 'express';
import { cleanupChatImportUpload, duplicateChatImport, readChatImportPayload, validateChatImportRequest, writeChatImportPayloads } from './chat-import-routes-support.ts';

export function registerChatImportRoute(context: ChatRouteContext): void {
    const { router, fs, path, crypto, sanitize, validateAvatarUrlMiddleware, getCanonicalChatWriteState, sendCanonicalChatWriteBlocked, isPathUnderParent, createCharacterChatImportPlan, CHAT_IMPORT_UPLOAD_CLEANUP, warnAboutChatImportFailure, syncCanonicalChatStatsAfterCharacterChatMutation } = context;
    router.post('/import', validateAvatarUrlMiddleware, async function (request: Request, response: Response) {
        const invalid = validateChatImportRequest(request, response);
        if (invalid) return invalid;
        const importId = request.body.operationId;
        const format = request.body.file_type;
        const avatarUrl = request.body.avatar_url.replace('.png', '');
        const characterName = sanitize(request.body.character_name) || 'Character';
        const userName = sanitize(request.body.user_name) || 'User';
        const fileNames: string[] = [];
        if (!request.file) return response.sendStatus(400);
        const directoryPath = path.join(request.user.directories.chats, avatarUrl);
        if (!isPathUnderParent(request.user.directories.chats, directoryPath)) return response.sendStatus(400);
        const pathToUpload = path.join(request.file.destination, request.file.filename);
        try {
            const payload = await readChatImportPayload(context, request, response, format, pathToUpload);
            if (!payload) return response;
            const { data, fingerprintData, exchange } = payload;
            const fingerprint = crypto.createHash('sha256').update(JSON.stringify(['chat-import', avatarUrl, characterName, userName, format, fingerprintData])).digest('hex');
            const importKey = crypto.createHash('sha256').update(importId).digest('hex');
            let importIndex = 0;
            if (format === 'json') fs.unlinkSync(pathToUpload);
            const importPlan = createCharacterChatImportPlan({
                format, data, directories: request.user.directories, avatarUrl, characterName, userName,
                timestampLabel: () => `${importKey}-${importIndex++}`, uploadPath: pathToUpload,
            });
            if (!importPlan.ok) {
                warnAboutChatImportFailure(importPlan);
                return response.send({ error: true, report: { reason: importPlan.errorKind } });
            }
            if (!importPlan.writes.length) return response.status(400).send({ error: 'empty_chat_import' });
            const operations = importPlan.writes.map((_, index) => ({ id: `import-${importKey}-${index}`, fingerprint }));
            const duplicate = duplicateChatImport(context, request, response, operations, importPlan, pathToUpload);
            if (duplicate) return duplicate;
            const writeState = await getCanonicalChatWriteState(request);
            if (writeState.blocked) return sendCanonicalChatWriteBlocked(response, writeState);
            if (writeState.ok) {
                const failure = await writeChatImportPayloads(context, request, response, { writeState, importPlan, operations, avatarUrl, exchange });
                if (failure) return failure;
                fileNames.push(...importPlan.fileNames);
                if (importPlan.uploadCleanup === CHAT_IMPORT_UPLOAD_CLEANUP.AFTER_SUCCESS) fs.unlinkSync(pathToUpload);
                if (importPlan.shouldMarkChatStatsDirty) {
                    syncCanonicalChatStatsAfterCharacterChatMutation(request.user.profile?.handle ?? null, request.user.directories, request.body.avatar_url, 'chat import');
                }
                return response.send({ res: true, fileNames });
            }
            return sendCanonicalChatWriteBlocked(response, writeState);
        } catch (error) {
            if (format === 'zip') return response.status(400).send({ error: 'chat_exchange_import_failed' });
            console.error(error);
            return response.send({ error: true });
        } finally {
            if (format === 'zip') cleanupChatImportUpload(context, pathToUpload);
        }
    });
}
