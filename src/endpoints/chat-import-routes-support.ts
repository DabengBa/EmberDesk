import type { ChatRouteContext } from './chat-route-context.ts';
import { MAX_CHAT_EXCHANGE_BYTES, readChatExchange, registerChatExchangeAttachments } from './chat-exchange.ts';

type Request = Parameters<Parameters<ChatRouteContext['router']['post']>[1]>[0];
type Response = Parameters<Parameters<ChatRouteContext['router']['post']>[1]>[1];

export function validateChatImportRequest(request: Request, response: Response) {
    if (!request.body) return response.sendStatus(400);
    const importId = request.body.operationId;
    if (typeof importId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(importId)) {
        return response.status(400).send({ error: 'invalid_chat_operation_id' });
    }
    return null;
}

export async function readChatImportPayload(context: ChatRouteContext, request: Request, response: Response, format: unknown, pathToUpload: string): Promise<{ data: string; fingerprintData: string; exchange?: Awaited<ReturnType<typeof readChatExchange>> } | null> {
    if (format === 'zip') {
        if (context.fs.statSync(pathToUpload).size > MAX_CHAT_EXCHANGE_BYTES) {
            response.status(413).send({ error: 'chat_exchange_too_large' });
            return null;
        }
        const archive = context.fs.readFileSync(pathToUpload);
        let exchange: Awaited<ReturnType<typeof readChatExchange>>;
        try {
            exchange = await readChatExchange(archive);
        } catch {
            response.status(400).send({ error: 'invalid_chat_exchange' });
            return null;
        }
        return { data: exchange.jsonl, fingerprintData: cryptoHash(context, archive), exchange };
    }
    const data = context.fs.readFileSync(pathToUpload, 'utf8');
    return { data, fingerprintData: data };
}

function cryptoHash(context: ChatRouteContext, archive: Buffer) {
    return context.crypto.createHash('sha256').update(archive).digest('hex');
}

export function duplicateChatImport(context: ChatRouteContext, request: Request, response: Response, operations: Array<{ id: string; fingerprint: string }>, importPlan: { uploadCleanup: unknown; fileNames: string[] }, pathToUpload: string) {
    const operationDb = context.openRequestCoordinationDatabase(request);
    const previous = operations.map(operation => context.getCanonicalChatOperation(operationDb, operation));
    if (previous.some(result => result?.status === 'operation_mismatch')) {
        return response.status(409).send({ error: 'chat_operation_mismatch' });
    }
    if (previous.every(Boolean)) {
        if (importPlan.uploadCleanup === context.CHAT_IMPORT_UPLOAD_CLEANUP.AFTER_SUCCESS) context.fs.unlinkSync(pathToUpload);
        return response.send({ res: true, fileNames: importPlan.fileNames });
    }
    return null;
}

export async function writeChatImportPayloads(context: ChatRouteContext, request: Request, response: Response, options: {
    writeState: { db: Parameters<ChatRouteContext['writeCanonicalChatPayload']>[0]['db'] };
    importPlan: Extract<ReturnType<ChatRouteContext['createCharacterChatImportPlan']>, { ok: true }>;
    operations: Array<{ id: string; fingerprint: string }>;
    avatarUrl: string;
    exchange?: Awaited<ReturnType<typeof readChatExchange>>;
}) {
    const { writeState, importPlan, operations, avatarUrl, exchange } = options;
    // The ZIP payload already contains the full canonical history.
    // Resolve every target-owned attachment before creating a chat.
    const exchangePayload = exchange
        ? await registerChatExchangeAttachments(exchange, context.getRequestHandle(request), request.user.directories)
        : undefined;
    for (const [index, write] of importPlan.writes.entries()) {
        const jsonlData = write.kind === 'copy-upload'
            ? context.fs.readFileSync(write.uploadPath, 'utf8')
            : write.contents;
        const result = context.writeCanonicalChatPayload({
            db: writeState.db,
            locator: context.getCanonicalChatLocator(request.user.directories, {
                ownerType: 'character',
                ownerId: avatarUrl,
                filePath: write.filePath,
            }),
            payload: exchangePayload ?? context.parseCanonicalChatJsonl(jsonlData),
            operation: 'import',
            condition: { create: true },
            operationIdentity: operations[index],
            projection: context.getChatsProjectionMode(),
            projectJsonl(projectedJsonl) {
                context.writeFileAtomicSync(write.filePath, projectedJsonl, 'utf8');
            },
            onProjectionFailure() {
                context.invalidateCanonicalAuditStatus(writeState.db, {
                    scope: context.getCanonicalStorageSlice('chats').auditScope,
                    handle: context.getRequestHandle(request),
                    reason: 'audit_stale_after_chat_projection_failure',
                    source: 'chat:import',
                });
            },
        });
        if (!result.ok && !result.authorityCommitted) {
            if (result.reason === 'conflict' || result.reason === 'operation_mismatch') {
                return response.status(409).send({ error: result.reason === 'conflict' ? 'chat_conflict' : 'chat_operation_mismatch', completed: importPlan.fileNames.slice(0, index) });
            }
            return context.sendCanonicalChatWriteRejected(response, result);
        }
    }
    return null;
}

export function cleanupChatImportUpload(context: ChatRouteContext, pathToUpload: string) {
    try {
        context.fs.unlinkSync(pathToUpload);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Could not remove chat exchange upload.');
    }
}
