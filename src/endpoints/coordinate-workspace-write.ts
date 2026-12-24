import { openCanonicalDatabase } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { executeWorkspaceWrite, executeReplaceIntent } from '../character-replace-write-coordinator.ts';
import { getCanonicalSqliteFeatureFlags } from '../storage-feature-flags.ts';
import type { Request, Response, NextFunction } from 'express';

type Handler = (request: Request, response: Response, next: NextFunction) => unknown;
type BufferedResponse = { body: unknown; status: number };
type Execution = { claimed: false; status?: unknown; outcome?: unknown } | { claimed: true; value: BufferedResponse } | { claimed: boolean; [key: string]: unknown };
type ReplaceBody = { partial?: unknown; outcomeUnknown?: unknown; areas?: Record<string, { status?: string }>; applied?: Record<string, unknown> };

export function openRequestCoordinationDatabase(request: Request) {
    const handle = request.user?.profile?.handle;
    const directories = request.user?.directories;
    if (!handle || !directories?.root) throw new Error('Workspace write requires an authenticated user');
    const featureFlags = getCanonicalSqliteFeatureFlags();
    if (!featureFlags.enabled) throw new Error('Canonical storage is disabled');
    const db = openCanonicalDatabase({ handle, directories, featureFlags });
    if (!db || !runCanonicalMigrations(db, { strict: true }).ok) throw new Error('Canonical storage is unavailable');
    return db;
}

/**
 * Wrap a handler whose work is fully awaited and whose response is sent with
 * Express's send/json/sendStatus methods. The actual response is delayed until
 * after its durable terminal record; a disconnected socket is not a signal
 * that the handler has stopped writing.
 */
export function coordinateWorkspaceWrite(kind: string, targetOf: (request: Request) => string | null | undefined, handler: Handler) {
    return async function (request: Request, response: Response, next: NextFunction) {
        const sessionId = request.get('x-emberdesk-write-session');
        const operationId = request.get('x-emberdesk-write-operation');
        if (!sessionId && !operationId) return handler(request, response, next);
        if (!sessionId || !operationId) return response.status(400).json({ error: 'incomplete_workspace_write_identity' });

        let db;
        try {
            db = openRequestCoordinationDatabase(request);
        } catch (error) {
            console.error('Workspace write coordination storage unavailable:', error);
            return response.status(503).json({ error: 'canonical_storage_unavailable' });
        }

        const { buffered, handlerError, preventStreaming, restore } = interceptCoordinatedResponses(response, {
            sendError: 'Coordinated write handler sent more than one response',
            streamError: 'Coordinated write handlers cannot stream responses',
            stream: true,
        });

        const callback = () => runCoordinatedHandler(handlerError, async () => {
            await handler(request, response, preventStreaming);
            if (!buffered.current) throw new Error('Coordinated write handler did not send a response');
            return {
                outcome: buffered.current.status >= 200 && buffered.current.status < 300 ? 'committed' : 'unknown',
                value: buffered.current,
            };
        });
        const { execution, failure } = await runCoordinatedExecution(
            next => executeWorkspaceWrite(db, { sessionId, operationId, kind, target: targetOf(request) ?? null }, next),
            callback,
            restore,
        );

        return respondToCoordinationOutcome(response, execution as Execution | undefined, failure, handlerError.current, {
            message: 'workspace_write_coordination_failed',
            notClaimedError: 'workspace_write_not_claimed',
            logLabel: 'Coordinated workspace write failed:',
            classifyFailure: (failureValue, handlerErrorValue) => failureValue === handlerErrorValue ? 500 : failureValue instanceof TypeError ? 400 : 503,
        });
    };
}

function interceptCoordinatedResponses(response: Response, { sendError, streamError, stream = false }: { sendError: string; streamError?: string; stream?: boolean }) {
    const originalSend = response.send;
    const savedStreamMethods = stream ? (['end', 'write', 'writeHead'] as const).map(key => ({
        key,
        hasOwn: Object.hasOwn(response, key),
        value: Reflect.get(response, key) as unknown,
    })) : [];
    const buffered: { current?: BufferedResponse } = {};
    const handlerError: { current?: unknown } = {};
    const preventStreaming = () => { throw new Error(streamError); };
    response.send = function (body) {
        if (buffered.current) throw new Error(sendError);
        buffered.current = { body, status: this.statusCode };
        return this;
    };
    if (stream) {
        response.end = preventStreaming;
        response.write = preventStreaming;
        response.writeHead = preventStreaming;
    }
    const restore = () => {
        response.send = originalSend;
        for (const { key, hasOwn, value } of savedStreamMethods) {
            if (hasOwn) {
                Reflect.set(response, key, value);
            } else {
                Reflect.deleteProperty(response, key);
            }
        }
    };
    return { buffered, handlerError, preventStreaming, restore };
}

async function runCoordinatedHandler<T>(handlerError: { current?: unknown }, run: () => Promise<T>): Promise<T> {
    try {
        return await run();
    } catch (error) {
        handlerError.current = error;
        throw error;
    }
}

async function runCoordinatedExecution<TCallback extends () => Promise<unknown>>(execute: (callback: TCallback) => Promise<unknown>, callback: TCallback, restore: () => void) {
    let execution: unknown;
    let failure: unknown;
    try {
        execution = await execute(callback);
    } catch (error) {
        failure = error;
    } finally {
        restore();
    }
    return { execution, failure };
}

type CoordinationFailure = { message: string; notClaimedError: string; logLabel: string; classifyFailure: (failure: unknown, handlerError: unknown) => number };

function respondToCoordinationOutcome(response: Response, execution: Execution | undefined, failure: unknown, handlerError: unknown, { message, notClaimedError, logLabel, classifyFailure }: CoordinationFailure) {
    if (response.destroyed) return;
    if (failure) {
        console.error(logLabel, failure);
        const status = classifyFailure(failure, handlerError);
        return response.status(status).json({ error: message });
    }
    const claimed = execution as { claimed?: unknown; value?: unknown; status?: unknown; outcome?: unknown } | undefined;
    if (!claimed?.claimed) {
        return response.status(409).json({ error: notClaimedError, status: claimed?.status, outcome: claimed?.outcome ?? null });
    }
    const value = claimed.value as BufferedResponse;
    response.status(value.status);
    return response.send(value.body);
}

/**
 * Wrap the /text-replace/apply handler so that a durable replace intent fences
 * the execution. Call only when the request carries x-emberdesk-write-session
 * and x-emberdesk-replace-intent headers; falls through to the bare handler
 * when headers are absent.
 *
 * The avatar in the request body must match the stored intent target; a mismatch
 * returns 409 before the writer is claimed so the intent stays claimable.
 *
 * A deterministic 4xx preflight error (e.g. empty query) counts as 'completed'
 * because no canonical write was attempted.
 */
export function coordinateReplaceIntent(handler: Handler) {
    return async function (request: Request, response: Response, next: NextFunction) {
        const sessionId = request.get('x-emberdesk-write-session');
        const intentId = request.get('x-emberdesk-replace-intent');
        if (!sessionId && !intentId) return handler(request, response, next);
        if (!sessionId || !intentId) return response.status(400).json({ error: 'incomplete_replace_intent_identity' });

        let db;
        try {
            db = openRequestCoordinationDatabase(request);
        } catch (error) {
            console.error('Replace intent coordination storage unavailable:', error);
            return response.status(503).json({ error: 'canonical_storage_unavailable' });
        }

        // Target mismatch check: compare stored intent avatar against request body.
        // Done before claiming so the intent remains claimable after a mismatch.
        const { getReplaceIntent } = await import('../character-replace-write-coordinator.ts');
        const stored = getReplaceIntent(db, { sessionId, intentId });
        if (stored && stored.target) {
            const requestAvatar = String(request.body?.avatar_url ?? '');
            if (stored.target.avatar !== requestAvatar) {
                return response.status(409).json({ error: 'replacement_target_mismatch' });
            }
        }

        const { buffered, handlerError, restore } = interceptCoordinatedResponses(response, {
            sendError: 'Coordinated replace intent handler sent more than one response',
        });

        const callback = () => runCoordinatedHandler(handlerError, async () => {
            await handler(request, response, next);
            if (!buffered.current) throw new Error('Replace intent handler did not send a response');
            let body: ReplaceBody | null;
            try { body = typeof buffered.current.body === 'string' ? JSON.parse(buffered.current.body) : buffered.current.body as ReplaceBody | null; } catch { body = null; }
            const outcome = buffered.current.status >= 500 || body?.partial || body?.outcomeUnknown ? 'unknown_partial' : 'completed';
            const areas: Record<string, string> = {};
            for (const [key, source] of [['card', 'card'], ['chat', 'chats'], ['worldBook', 'worldBook']]) {
                const area = body?.areas?.[source];
                if (!area) continue;
                areas[key] = body!.applied?.[key] ? 'committed'
                    : area.status === 'unknown' ? 'unknown'
                        : area.status === 'failed' ? 'not_committed'
                            : area.status === 'unchanged' ? 'unchanged' : 'not_attempted';
            }
            return { outcome, areas, value: buffered.current };
        });
        const { execution, failure } = await runCoordinatedExecution(
            next => executeReplaceIntent(db, { sessionId, intentId }, next),
            callback,
            restore,
        );

        return respondToCoordinationOutcome(response, execution as Execution | undefined, failure, handlerError.current, {
            message: 'replace_intent_coordination_failed',
            notClaimedError: 'replacement_not_claimed',
            logLabel: 'Replace intent coordination failed:',
            classifyFailure: (failureValue, handlerErrorValue) => failureValue === handlerErrorValue ? 500 : 503,
        });
    };
}
