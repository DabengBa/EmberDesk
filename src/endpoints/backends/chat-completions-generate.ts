import type { Request } from 'express';
import type { RequestInit } from 'node-fetch';
import path from 'node:path';

import {
    CHAT_COMPLETION_SOURCES,
    OPENAI_FIXED_REASONING_EFFORT,
    OPENAI_REASONING_EFFORT_MAP,
    OPENAI_REASONING_EFFORT_MODELS,
    OPENAI_VERBOSITY_MODELS,
} from '../../constants.ts';
import { getConfigValue, tryParse, uuidv4 } from '../../util.ts';
import { embedOpenRouterMedia } from '../../prompt-converters.ts';
import { readSecret, SECRET_KEYS } from '../secrets.ts';
import { normalizeWireLogOptions, createWireLogRecorder } from '../../wire-log-recorder.ts';
import { readWireLogSettings } from '../wire-log.ts';

export const API_OPENAI = 'https://api.openai.com/v1';
const SAFE_TRANSPORT_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);

export type ChatBody = {
    chat_completion_source: string; custom_url?: string; secret_id?: string;
    messages: unknown; model: string; reasoning_effort?: string; verbosity?: string;
    json_schema?: { name: unknown; strict?: unknown; value: unknown };
    stop?: unknown; tools?: unknown; tool_choice?: unknown; stream?: unknown;
    temperature?: unknown; max_tokens?: unknown; max_completion_tokens?: unknown;
    presence_penalty?: unknown; frequency_penalty?: unknown; top_p?: unknown;
    top_k?: unknown; seed?: unknown; n?: unknown; _trace?: unknown;
};
type TraceContext = Record<string, unknown> & { chatId?: string };
type Recorder = ReturnType<typeof createWireLogRecorder>;
type Session = NonNullable<ReturnType<Recorder['begin']>>;
export type ChatRequest = Request<Record<string, string>, unknown, ChatBody> & {
    wireLogSession?: Session | null;
    wireLogRecorder?: Recorder;
};
export type PipeOptions = { onChunk?: (chunk: Buffer | string) => void; onComplete?: () => void; onError?: (error: unknown) => void };
export type FailureState = { failureCode?: string };
export type WireLog = {
    traceContext: TraceContext;
    wireLogSession: Session | null;
    wireLogRecorder: Recorder | null;
    responseHeaders?: Record<string, string[]>;
};
export type StatusSetup = { apiUrl: string; apiKey: string; headers: Record<string, string>; queryParams: Record<string, string> } | { error: true };

export function transportErrorCode(error: unknown): string {
    if (error instanceof Error && error.name === 'AbortError') return 'UPSTREAM_ABORTED';
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    return typeof code === 'string' && SAFE_TRANSPORT_CODES.has(code) ? code : 'UPSTREAM_TRANSPORT_ERROR';
}

export function logUpstreamError(status: number, code: string): void {
    console.warn('Chat completion upstream failure', { status, code });
}

export function buildStatusRequest(body: ChatBody | undefined, user: ChatRequest['user']): StatusSetup {
    let apiUrl = '';
    let apiKey = '';
    const headers: Record<string, string> = {};
    const queryParams: Record<string, string> = {};
    if (!body) return { error: true };
    if (body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI) {
        apiUrl = body.custom_url || API_OPENAI;
        apiKey = readSecret(user.directories, SECRET_KEYS.OPENAI, body.secret_id);
    } else {
        console.warn('This chat completion source is not supported yet.');
        return { error: true };
    }
    if (!apiKey && !body.custom_url) {
        console.warn('Chat Completion API key is missing.');
        return { error: true };
    }
    return { apiUrl, apiKey, headers, queryParams };
}

export function createGenerateWireLog(trace: unknown): WireLog {
    const wireLog: WireLog = { traceContext: {}, wireLogSession: null, wireLogRecorder: null };
    if (trace && typeof trace === 'object' && !Array.isArray(trace)) {
        wireLog.traceContext = trace as TraceContext;
    }
    return wireLog;
}

export type GenerateSetup = {
    apiUrl: string; apiKey: string; headers: Record<string, string>;
    bodyParams: Record<string, unknown>; endpointUrl: string;
} | { error: true };

export function buildGenerateBodyParams(request: ChatRequest): GenerateSetup {
    const body = request.body;
    let apiUrl;
    let apiKey;
    let headers;
    let bodyParams: Record<string, unknown>;

    if (body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI) {
        apiUrl = body.custom_url || API_OPENAI;
        apiKey = readSecret(request.user.directories, SECRET_KEYS.OPENAI, body.secret_id);
        headers = {};
        bodyParams = {};

        if (getConfigValue('openai.randomizeUserId', false, 'boolean')) {
            bodyParams['user'] = uuidv4();
        }

        // The JS helper's inferred default options are literal true, but it accepts booleans.
        (embedOpenRouterMedia as (messages: unknown, options: { audio: boolean; video: boolean }) => void)(body.messages, { audio: true, video: false });
        if (body.custom_url && body.json_schema) {
            bodyParams['response_format'] = {
                type: 'json_schema',
                json_schema: {
                    name: body.json_schema.name,
                    strict: body.json_schema.strict ?? true,
                    schema: body.json_schema.value,
                },
            };
        }
    } else {
        console.warn('This chat completion source is not supported yet.');
        return { error: true };
    }

    // A few of OpenAIs reasoning models support reasoning effort
    if (body.reasoning_effort && body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI) {
        if (OPENAI_REASONING_EFFORT_MODELS.includes(body.model)) {
            bodyParams['reasoning_effort'] = (OPENAI_FIXED_REASONING_EFFORT as Record<string, string>)[body.model] ?? (OPENAI_REASONING_EFFORT_MAP as Record<string, string>)[body.reasoning_effort] ?? body.reasoning_effort;
        }
        if (/^koboldcpp\/(.+)$/.test(body.model)) {
            bodyParams['reasoning_effort'] = body.reasoning_effort;
        }
    }

    if (body.verbosity && body.chat_completion_source === CHAT_COMPLETION_SOURCES.OPENAI) {
        if (OPENAI_VERBOSITY_MODELS.test(body.model)) {
            bodyParams['verbosity'] = body.verbosity;
        }
    }

    if (!apiKey && !body.custom_url) {
        console.warn('OpenAI API key is missing.');
        return { error: true };
    }

    // Add custom stop sequences
    if (Array.isArray(body.stop) && body.stop.length > 0) {
        bodyParams['stop'] = body.stop;
    }

    return { apiUrl, apiKey, headers, bodyParams, endpointUrl: `${apiUrl}/chat/completions` };
}

export function buildGenerateRequestBody(body: ChatBody, bodyParams: Record<string, unknown>) {
    return {
        'messages': body.messages,
        'model': body.model,
        'temperature': body.temperature,
        'max_tokens': body.max_tokens,
        'max_completion_tokens': body.max_completion_tokens,
        'stream': body.stream,
        'presence_penalty': body.presence_penalty,
        'frequency_penalty': body.frequency_penalty,
        'top_p': body.top_p,
        'top_k': body.top_k,
        'stop': body.stop,
        'seed': body.seed,
        'n': body.n,
        ...bodyParams,
    };
}

async function readWireLogSettingsFragment(request: Request) {
    try {
        const state = await readWireLogSettings(request);
        return state.ok ? state.raw : {};
    } catch (error) {
        console.warn('[wire-log] settings read failed', error instanceof Error ? error.message : error);
        return {};
    }
}

async function createRequestWireLog(request: Request): Promise<{ recorder: Recorder; raw: object }> {
    const raw = await readWireLogSettingsFragment(request) ?? {};
    const options = normalizeWireLogOptions(raw);
    const root = request.user?.directories?.root;
    if (!options.enabled || !root) {
        return { recorder: createWireLogRecorder({ enabled: false }), raw };
    }
    const recorder = createWireLogRecorder({
        storeRoot: path.join(root, 'wire-logs'),
        enabled: true,
        captureBody: options.captureBody,
        maxFileBytes: options.maxFileBytes,
        retentionDays: options.retentionDays,
        redact: options.redact,
    });
    return { recorder, raw };
}

export async function createGenerateWireLogSession(request: ChatRequest, wireLog: WireLog, config: RequestInit, endpointUrl: string, requestBody: Record<string, unknown>) {
    // Wire log session: `begin` returns null when the switch is off, so
    // every branch below stays a no-op in that case.
    try {
        const { recorder } = await createRequestWireLog(request);
        const context = {
            ...wireLog.traceContext,
            model: request.body.model,
            source: request.body.chat_completion_source,
        };
        const session = recorder.begin({
            url: endpointUrl,
            headers: config.headers as Record<string, string>,
            body: requestBody,
            context,
            // The endpoint owns the fallback when the client sent no
            // `_trace.chatId`; the tap folds it into the record's trace.
            chatId: wireLog.traceContext.chatId,
        });
        wireLog.wireLogSession = session;
        wireLog.wireLogRecorder = (session ? recorder : null) as WireLog['wireLogRecorder'];
        if (wireLog.wireLogRecorder) {
            request.wireLogSession = session;
            request.wireLogRecorder = wireLog.wireLogRecorder as ChatRequest['wireLogRecorder'];
        }
    } catch (error) {
        console.warn('[wire-log] session setup failed', error instanceof Error ? error.message : error);
    }
}

export function createStreamPipeOptions(wireLog: WireLog, status: number, statusText: string): PipeOptions {
    const pipeOptions: PipeOptions = {};
    if (wireLog.wireLogSession) {
        const session = wireLog.wireLogSession;
        const tap = session.stream({
            status,
            statusText,
            headers: wireLog.responseHeaders ?? {},
        });
        pipeOptions.onChunk = tap.onChunk;
        pipeOptions.onComplete = () => session.completeStream();
    }
    const onError = (error: unknown) => {
        const code = transportErrorCode(error);
        logUpstreamError(status, code);
        wireLog.wireLogSession?.fail({ message: 'Upstream stream interrupted', code });
    };
    pipeOptions.onError = onError;
    return pipeOptions;
}

export async function handleFailedStreamResponse(fetchResponse: import('node-fetch').Response, response: import('express').Response, wireLog: WireLog, status: number, statusText: string, pipeOptions: PipeOptions) {
    // Keep forwarding the provider's error body to the caller, not to the terminal.
    // As in forwardFetchResponse, a 401 must not reset the caller's Basic auth.
    response.statusCode = status === 401 ? 400 : status;
    if (statusText) response.statusMessage = statusText;
    let text: string;
    try {
        text = await fetchResponse.text();
    } catch (error) {
        try { pipeOptions.onError?.(error); } catch { /* Diagnostics must not affect transport. */ }
        return response.end();
    }
    try { pipeOptions.onChunk?.(text); } catch { /* Diagnostics must not affect transport. */ }
    try { pipeOptions.onComplete?.(); } catch { /* Diagnostics must not affect transport. */ }
    return response.end(text, 'utf-8');
}

export async function handleSuccessfulResponse(fetchResponse: import('node-fetch').Response, response: import('express').Response, wireLog: WireLog, state: FailureState, status: number, statusText: string) {
    // Read the text once: a Response body can only be consumed a single
    // time, and both the client response and the wire log need it.
    const responseText = await fetchResponse.text();
    let json;
    try {
        json = JSON.parse(responseText);
    } catch (error) {
        // Preserve the original JSON-only generation contract.
        state.failureCode = 'INVALID_UPSTREAM_JSON';
        wireLog.wireLogSession?.fail({ message: 'Invalid upstream JSON', code: state.failureCode }, {
            status,
            statusText,
            headers: fetchResponse.headers.raw(),
            body: responseText,
        });
        throw error;
    }
    if (wireLog.wireLogSession) {
        try {
            wireLog.wireLogSession.complete({
                status,
                statusText,
                headers: fetchResponse.headers.raw(),
                body: json,
            });
        } catch (error) {
            console.warn('[wire-log] completion failed', error instanceof Error ? error.message : error);
        }
    }
    return response.send(json);
}

export async function handleFailedNonStreamResponse(fetchResponse: import('node-fetch').Response, response: import('express').Response, wireLog: WireLog, status: number, statusText: string) {
    const responseText = await fetchResponse.text();
    const errorData = tryParse(responseText);

    const message = statusText || 'Unknown error occurred';
    const quota_error = status === 429 && errorData?.error?.type === 'insufficient_quota';
    if (wireLog.wireLogSession) {
        try {
            wireLog.wireLogSession.complete({
                status,
                statusText,
                headers: fetchResponse.headers.raw(),
                body: errorData ?? responseText,
            });
        } catch (error) {
            console.warn('[wire-log] completion failed', error instanceof Error ? error.message : error);
        }
    }

    if (!response.headersSent) {
        response.send({ error: { message }, quota_error: quota_error });
    } else if (!response.writableEnded) {
        response.write(responseText);
    } else {
        response.end();
    }
}
