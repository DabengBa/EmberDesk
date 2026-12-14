import { parseRuby } from '../ruby-engine.ts';
import { rubyCommand, rubyPreferences } from '../ruby-service.ts';
import { rubyBooksForChat } from '../ruby-store.ts';
import { getRegenerateChatPrefix } from '../server-generation-service.ts';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { ChatRouteContext } from './chat-route-context.ts';
import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import { ChatGenerationBusyError } from '../server-generation-lock.ts';
import type { GenerationChat, GenerationEvent } from '../server-generation-service.ts';
import { previewServerGeneration } from '../server-generation-pipeline.ts';
import { readServerPromptSnapshot, prepareGenerationUserMessage, ServerPromptError, type ServerPromptSnapshot } from '../server-prompt.ts';
import { readTemporaryPromptSnapshot, record, string } from '../server-prompt/snapshot.ts';
import { getCanonicalCharacter } from './character-store.ts';
import { getCanonicalChatSession } from './canonical-chat-store.ts';
import { getRequestSourceTabId, publishWorkspaceEvent } from './workspace-events.ts';
import type { GenerationService } from './chat-generation-routes-service.ts';
import {
    DEFAULT_GENERATION_USER_NAME,
    draftHeader,
    InvalidAttachmentError,
    InvalidWorldRuntimeError,
    parseWorldRuntime,
    previewAttachments,
    promptRuntime,
    sendAttachments,
} from './chat-generation-routes-support.ts';

type Action = 'send' | 'regenerate' | 'continue';
type GenerationCommand = ReturnType<typeof record>;

const isAction = (action: unknown): action is Action => action === 'send' || action === 'regenerate' || action === 'continue';
const isRequestId = (requestId: unknown): requestId is string => typeof requestId === 'string' && /^[\w-]{1,128}$/.test(requestId);
const errorResponse = (response: Response, status: number, error: string) => response.status(status).json({ error });

async function run(context: ChatRouteContext, request: Request, response: Response, write: boolean, action: (db: DatabaseSync, handle: string) => unknown) {
    const handle = request.user?.profile?.handle;
    if (!handle || !request.user.directories) return errorResponse(response, 401, 'authentication_required');
    try {
        const state = await (write ? context.getCanonicalChatWriteState : context.getCanonicalChatReadState)(request);
        if (!state.ok) return errorResponse(response, 503, state.reason ?? 'canonical_chat_unavailable');
        if (!response.destroyed) return await action(state.db, handle);
    } catch (error) {
        if (error instanceof InvalidAttachmentError) return errorResponse(response, 400, 'invalid_generation_attachment');
        if (error instanceof InvalidWorldRuntimeError) return errorResponse(response, 400, 'invalid_generation_world_runtime');
        if (error instanceof ServerPromptError) return errorResponse(response, error.code === 'source_not_found' ? 404 : 422, error.code);
        if (error instanceof ChatGenerationBusyError) return errorResponse(response, 409, error.message);
        if (error instanceof Error && ['chat_conflict', 'assistant_reply_required'].includes(error.message)) return errorResponse(response, 409, error.message);
        return errorResponse(response, 500, 'generation_request_failed');
    }
}

function target(context: ChatRouteContext, request: Request, db: DatabaseSync) {
    const { avatar_url, file_name, is_group } = record(request.body);
    if (is_group || typeof avatar_url !== 'string' || !/\.png$/i.test(avatar_url) || context.sanitize(avatar_url) !== avatar_url
        || typeof file_name !== 'string' || !file_name || context.sanitize(`${file_name}.jsonl`) !== `${file_name}.jsonl`) return null;
    const cardName = avatar_url.replace(/\.png$/i, '');
    if (!cardName || !getCanonicalCharacter(db, avatar_url, { includeChatStats: false })) throw new ServerPromptError('source_not_found', 'Character not found');
    const { directories } = request.user;
    const filePath = path.join(directories.chats, cardName, `${file_name}.jsonl`);
    if (!context.isPathUnderParent(directories.chats, filePath)) return null;
    const locator = context.getCanonicalChatLocator(directories, { ownerType: 'character', ownerId: cardName, filePath });
    return { locator, avatar: avatar_url, filePath, cardName };
}

function temporarySnapshot(db: DatabaseSync, handle: string, history: unknown) {
    if (!Array.isArray(history)) throw new ServerPromptError('invalid_config', 'Temporary history must be an array');
    const chat = history.map(item => {
        const { is_user, is_system, mes, extra } = record(item);
        const { api, type, tool_invocations } = record(extra);
        if (typeof is_user !== 'boolean' || typeof mes !== 'string') throw new ServerPromptError('invalid_config', 'Invalid temporary message');
        return { is_user, is_system: is_system === true, mes, name: is_user ? DEFAULT_GENERATION_USER_NAME : 'Assistant',
            extra: { ...sendAttachments(db, extra), tool_invocations,
                ...(api === 'manual' ? { api } : {}), ...(type === 'narrator' ? { type } : {}) } };
    });
    return readTemporaryPromptSnapshot(db, handle, [draftHeader(), ...chat]);
}

function createTemporaryGeneration(service: GenerationService, request: Request, response: Response,
    db: DatabaseSync, handle: string, command: GenerationCommand, requestId: string, action: Action, history: Parameters<typeof temporarySnapshot>[2]) {
    const { text, attachments, locale, worldInfo, scanPrompts } = command;
    const worldRuntime = parseWorldRuntime(worldInfo, scanPrompts);
    const { snapshot, original, user } = withCanonicalTransaction(db, txn => {
        const source = temporarySnapshot(txn, handle, history);
        if (action === 'send') {
            const extra = sendAttachments(txn, attachments);
            if (!Object.keys(extra).length && !string(text).trim()) throw new ServerPromptError('invalid_config', 'Send requires text or attachments');
            const user = { ...prepareGenerationUserMessage(source, string(text)), send_date: Date.now(), extra };
            return { snapshot: { ...source, chat: [...source.chat, user] }, original: null, user };
        }
        const tail = source.chat.at(-1);
        if (source.chat.length < 2 || action === 'continue' && (record(tail).is_user !== false || record(tail).is_system)) {
            throw new Error('assistant_reply_required');
        }
        return { snapshot: source, original: action === 'continue' ? tail ?? null : null };
    });
    const result = service.createTemporary(db, requestId, action, original, {
        snapshot, directories: request.user.directories, handle, locale: string(locale), worldRuntime,
    }, user);
    return response.status(202).json(result);
}

function registerGenerationPreviewRoute(context: ChatRouteContext) {
    context.router.post('/generation/preview', (request, response) => run(context, request, response, false, async (db, handle) => {
        const { action, text, locale, attachments, draftAttachments, worldInfo, scanPrompts, round = 0, temporary, history } = record(request.body);
        const chat = temporary === true ? null : target(context, request, db);
        if ((!chat && temporary !== true) || !isAction(action) || (text !== undefined && typeof text !== 'string') || typeof round !== 'number' || !Number.isInteger(round) || round < 0) return errorResponse(response, 400, 'invalid_generation_command');
        const worldRuntime = parseWorldRuntime(worldInfo, scanPrompts);
        const draft = action === 'send' && draftAttachments !== undefined ? previewAttachments(draftAttachments) : undefined;
        const { snapshot, extra } = withCanonicalTransaction(db, txn => ({
            snapshot: chat ? readServerPromptSnapshot(txn, {
                ...chat, userId: handle, draftHeader: action === 'send' ? draftHeader() : undefined,
            }) : temporarySnapshot(txn, handle, history),
            extra: action === 'send' ? draft?.extra ?? sendAttachments(txn, attachments) : {},
        }));
        if (chat && action === 'regenerate') snapshot.books = rubyBooksForChat(db, chat.locator, getRegenerateChatPrefix(snapshot.chat), snapshot.books);
        const prompt = await previewServerGeneration(snapshot, { action, temporary: temporary === true,
            pendingUserText: action === 'send' ? (text as string | undefined) ?? (Object.keys(extra).length ? '' : undefined) : undefined,
            pendingUserExtra: extra,
        }, promptRuntime(db, request.user.directories, string(locale), worldRuntime, draft?.blobs), round);
        return response.json(prompt);
    }));
}

function registerGenerationCreateRoute(context: ChatRouteContext, service: GenerationService) {
    context.router.post('/generation/create', (request, response) => run(context, request, response, true, (db, handle) => {
        const command = record(request.body);
        const { action, text, requestId, version, locale, attachments, worldInfo, scanPrompts, temporary } = command;
        const chat = temporary === true ? null : target(context, request, db);
        if ((!chat && temporary !== true) || !isAction(action) || !isRequestId(requestId)
            || (version !== undefined && (typeof version !== 'string' || !/^[0-9a-f]{32}$/.test(version)))
            || (action === 'send' ? typeof text !== 'string' : chat !== null && typeof version !== 'string')) {
            return errorResponse(response, 400, 'invalid_generation_command');
        }
        const validatedRequestId: string = requestId;
        const validatedAction: Action = action;
        if (!chat) return createTemporaryGeneration(service, request, response, db, handle, command, validatedRequestId, validatedAction, record(command).history);
        const { directories } = request.user;
        let sendSnapshot: ServerPromptSnapshot | undefined;
        const sourceTabId = getRequestSourceTabId(request);
        const chatName = path.parse(chat.filePath).name;
        const common = {
            requestId: validatedRequestId, locator: chat.locator,
            capturePrompt(txn: DatabaseSync, generation: GenerationChat) {
                const source = sendSnapshot ?? readServerPromptSnapshot(txn, { ...chat, userId: handle });
                const snapshot = { ...source, chat: generation.payload, version: generation.version };
                if (generation.kind === 'regenerate') snapshot.books = rubyBooksForChat(txn, chat.locator, generation.payload, snapshot.books);
                return { snapshot, directories, handle, locale: string(locale), worldRuntime: parseWorldRuntime(worldInfo, scanPrompts), chatName };
            },
            projection: {
                projection: context.getChatsProjectionMode(),
                projectJsonl(jsonl: string) { context.writeChatProjection(jsonl, chat.filePath, handle, chat.cardName, directories.backups); },
                onAuthorityCommitted(jsonl: string) {
                    context.getBackupFunction(handle)(directories.backups, chat.cardName, jsonl);
                    context.syncCanonicalChatStatsAfterCharacterChatMutation(handle, directories, chat.avatar, 'server generation');
                    const committedVersion = getCanonicalChatSession(db, chat.locator)?.concurrency_token ?? null;
                    publishWorkspaceEvent(handle, {
                        type: 'chat.updated', avatar: chat.avatar, chat: chatName, version: committedVersion,
                        action: 'generation', sourceTabId,
                    });
                },
                onProjectionFailure() {
                    context.invalidateCanonicalAuditStatus(db, { scope: context.getCanonicalStorageSlice('chats').auditScope, handle,
                        reason: 'audit_stale_after_chat_projection_failure', source: 'chat:generation' });
                },
            },
        };
        if (action !== 'send') return response.status(202).json(service.create(db, { ...common, kind: action, version: version as string }));
        const userMessage = (txn: DatabaseSync) => {
            const extra = sendAttachments(txn, attachments);
            if (!Object.keys(extra).length && !string(text).trim()) throw new ServerPromptError('invalid_config', 'Send requires text or attachments');
            sendSnapshot = readServerPromptSnapshot(txn, { ...chat, userId: handle, draftHeader: draftHeader() });
            return { ...prepareGenerationUserMessage(sendSnapshot, string(text)), send_date: Date.now(), extra };
        };
        const result = version === undefined
            ? service.create(db, { ...common, kind: action, header: draftHeader(), userMessage })
            : service.create(db, { ...common, kind: action, version: version as string, userMessage });
        return response.status(202).json(result);
    }));
}

function registerGenerationQueryRoutes(context: ChatRouteContext, service: GenerationService) {
    context.router.post('/generation/find', (request, response) => run(context, request, response, false, db => {
        const chat = target(context, request, db);
        return chat ? response.json(service.find(db, chat.locator)) : errorResponse(response, 400, 'invalid_generation_target');
    }));
    context.router.post('/generation/cancel', (request, response) => run(context, request, response, false, db => {
        const { temporary, requestId } = record(request.body);
        if (temporary !== true || !isRequestId(requestId)) return errorResponse(response, 400, 'invalid_generation_command');
        service.cancelTemporaryRequest(db, requestId);
        return response.status(204).end();
    }));
    context.router.get('/generation/:id', (request, response) => run(context, request, response, false, db => {
        const id = String(request.params.id);
        if (request.query.snapshot === '1') {
            const snapshot = service.snapshot(db, id);
            return snapshot ? response.set('Cache-Control', 'no-store').json(snapshot) : errorResponse(response, 404, 'generation_not_found');
        }
        const result = service.query(db, id);
        return result ? response.json({ ...result, step: service.getStep(db, id) }) : errorResponse(response, 404, 'generation_not_found');
    }));
    context.router.post('/generation/:id/step', (request, response) => run(context, request, response, false, db => {
        const { stepId, result } = record(request.body);
        if (typeof stepId !== 'string' || typeof result !== 'string') return errorResponse(response, 400, 'invalid_generation_step');
        const status = service.submitStep(db, String(request.params.id), stepId, result);
        if (status === 'accepted') return response.status(204).end();
        return status === 'missing' ? errorResponse(response, 404, 'generation_not_found') : errorResponse(response, 409, 'generation_step_stale');
    }));
    context.router.post('/generation/:id/cancel', (request, response) => run(context, request, response, false, db => {
        const result = service.cancel(db, String(request.params.id));
        return result ? response.json(result) : errorResponse(response, 404, 'generation_not_found');
    }));
}

function registerGenerationEventsRoute(context: ChatRouteContext, service: GenerationService) {
    context.router.get('/generation/:id/events', (request, response) => run(context, request, response, false, db => {
        let heartbeat: NodeJS.Timeout | undefined;
        const stopHeartbeat = () => {
            if (heartbeat) {
                clearInterval(heartbeat);
                heartbeat = undefined;
            }
        };
        const detach = service.subscribe(db, String(request.params.id), (event: GenerationEvent) => {
            if (event.type === 'snapshot') {
                response.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
                response.write('retry: 2000\n\n');
                if (event.run.status === 'running') {
                    heartbeat = setInterval(() => {
                        if (!response.writableEnded) response.write('event: ping\ndata: {}\n\n');
                    }, 15_000);
                    heartbeat.unref();
                }
            }
            response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
            if (event.type === 'terminal' || (event.type === 'snapshot' && event.run.status !== 'running')) {
                stopHeartbeat();
                response.end();
            }
        });
        if (!detach) return errorResponse(response, 404, 'generation_not_found');
        response.once('close', () => {
            stopHeartbeat();
            detach();
        });
    }));
}

export function registerChatGenerationRouteHandlers(context: ChatRouteContext, service: GenerationService) {
    context.router.post('/ruby/preferences', (request, response) => run(context, request, response, true, (db, handle) => {
        const { avatar_url, enabled } = record(request.body);
        if (enabled !== undefined && typeof enabled !== 'boolean') return errorResponse(response, 400, 'invalid_ruby_preference');
        if (avatar_url === undefined) return response.json(rubyPreferences(db, handle, '', enabled));
        if (typeof avatar_url !== 'string' || !/^.+\.png$/i.test(avatar_url) || context.sanitize(avatar_url) !== avatar_url) return errorResponse(response, 400, 'invalid_ruby_target');
        const character = getCanonicalCharacter(db, avatar_url, { includeChatStats: false });
        if (!character) return errorResponse(response, 404, 'source_not_found');
        const count = parseRuby(character).presets.length;
        if (!count) return response.json({ count });
        return response.json({ count, ...rubyPreferences(db, handle, avatar_url.slice(0, -4), enabled) });
    }));
    context.router.post('/ruby', (request, response) => run(context, request, response, true, (db, handle) => {
        const chat = target(context, request, db);
        if (!chat) return errorResponse(response, 400, 'invalid_ruby_target');
        const view = rubyCommand({ db, handle, directories: request.user.directories, locator: chat.locator }, record(request.body));
        return view ? response.json(view) : errorResponse(response, 400, 'invalid_ruby_command');
    }));
    registerGenerationPreviewRoute(context);
    registerGenerationCreateRoute(context, service);
    registerGenerationQueryRoutes(context, service);
    registerGenerationEventsRoute(context, service);
}
