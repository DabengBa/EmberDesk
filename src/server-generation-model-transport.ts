import http from 'node:http';
import https from 'node:https';
import type { Readable } from 'node:stream';
import { Agent } from 'agent-base';
import fetch, { FetchError } from 'node-fetch';
import { ProxyAgent } from 'proxy-agent';
import { PrivateRequestAgent } from './private-request-filter.ts';
import { extractUsage, type createWireLogRecorder } from './wire-log-recorder.ts';
import type { WireLogContext, WireMessageShape } from './wire-log-store.ts';
import { record } from './server-prompt/snapshot.ts';
import { CHAT_COMPLETION_SOURCES, isChatCompletionStreaming } from '../public/scripts/openai-provider-capabilities.js';

type ModelStream = {
    baseUrl: string; model: string; messages: readonly object[]; maxTokens: number;
    signal: AbortSignal; emit: (text: string) => void; apiKey?: string; stream?: false;
    temperature?: number; frequencyPenalty?: number; presencePenalty?: number; topP?: number;
    tools?: readonly object[]; toolChoice?: 'auto' | 'required' | 'none'; reasoningEffort?: string; verbosity?: string;
    onTools?: (calls: ModelToolCall[], assistant: ModelAssistantMessage) => void;
    diagnostics: { recorder: ReturnType<typeof createWireLogRecorder>; mode: 'skeleton' | 'standard'; context: WireLogContext };

};
export type ModelToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } } & Record<string, unknown>;
export type ModelAssistantMessage = { role: 'assistant'; content?: unknown; tool_calls?: ModelToolCall[] } & Record<string, unknown>;

export class InvalidModelReply extends Error {}

export class ModelResponseStatusError extends Error {
    readonly status: number;
    constructor(status: number) {
        super(`Model got response status ${status}`);
        this.status = status;
    }
}

function buildRequest(input: ModelStream) {
    const { model, reasoningEffort } = input;
    const stream = input.stream ?? isChatCompletionStreaming({ chat_completion_source: CHAT_COMPLETION_SOURCES.OPENAI, stream_openai: true }, model, 'normal');
    // Match the legacy OpenAI request rules using this attempt's model, not the configured default.
    const o1 = model.startsWith('o1');
    const oSeries = o1 || model.startsWith('o3') || model.startsWith('o4');
    const gpt5 = /gpt-5/.test(model);
    const gpt5ChatLatest = /gpt-5-chat-latest/.test(model);
    const usesCompletionTokens = oSeries || gpt5;
    const allowsPenalties = !oSeries && (!gpt5 || gpt5ChatLatest);
    const allowsSampling = allowsPenalties || (!oSeries && /gpt-5\.(1|2|3|4)/.test(model) && !/chat-latest/.test(model) && !reasoningEffort);
    const allowsTools = !o1 && !gpt5ChatLatest;
    return {
        model,
        messages: o1 ? input.messages.map(message => 'role' in message && message.role === 'system' ? { ...message, role: 'user' } : message) : input.messages,
        ...(usesCompletionTokens ? { max_completion_tokens: input.maxTokens } : { max_tokens: input.maxTokens }),
        stream,
        temperature: allowsSampling ? input.temperature : undefined,
        top_p: allowsSampling ? input.topP : undefined,
        frequency_penalty: allowsPenalties ? input.frequencyPenalty : undefined,
        presence_penalty: allowsPenalties ? input.presencePenalty : undefined,
        tools: allowsTools ? input.tools : undefined,
        tool_choice: allowsTools ? input.toolChoice : undefined,
        reasoning_effort: reasoningEffort,
        verbosity: input.verbosity,
    };
}

function deliverTools(input: ModelStream, assistant: ModelAssistantMessage) {
    const calls = assistant.tool_calls ?? [];
    if (calls.length && !input.onTools) throw new Error('Unexpected model tool calls');
    input.onTools?.(calls, assistant);
}

// JSON fields carried by delta may arrive in separate frames (including
// nested gateway metadata). Delta arrays carry ordered fragments. Only
// known text streams are concatenated; an opaque signature is a value.
function mergeFields(previous: Record<string, unknown>, delta: Record<string, unknown>): Record<string, unknown> {
    return { ...previous, ...Object.fromEntries(Object.entries(delta).map(([key, value]) => {
        const old = previous[key];
        if (Array.isArray(old) && Array.isArray(value)) return [key, [...old, ...value]];
        if (old && value && typeof old === 'object' && typeof value === 'object' && !Array.isArray(old) && !Array.isArray(value)) {
            return [key, mergeFields(old as Record<string, unknown>, value as Record<string, unknown>)];
        }
        return [key, value];
    })) };
}

function hasSignature(value: unknown): boolean {
    if (Array.isArray(value)) return value.some(hasSignature);
    return Object.entries(record(value)).some(([key, field]) => (/^thought_?signature$/i.test(key) && field != null) || hasSignature(field));
}

function requestSkeleton(messages: readonly object[]): WireMessageShape[] {
    const origins = new Map<unknown, number>();
    let nextOrigin = 0;
    return messages.map(value => {
        const { role, content: _content, name: _name, tool_call_id, tool_calls, ...fields } = record(value);
        const origin = Array.isArray(tool_calls) && tool_calls.length ? ++nextOrigin : undefined;
        const calls = origin === undefined ? [] : (tool_calls as unknown[]).map(value => {
            const { id, type: _type, function: fn, ...extensions } = record(value);
            const { name, arguments: _arguments, ...functionExtensions } = record(fn);
            origins.set(id, origin);
            return { name: typeof name === 'string' && /^[\w-]{1,128}$/.test(name) ? name : '', origin,
                extensions: Object.keys(extensions).length > 0 || Object.keys(functionExtensions).length > 0,
                signature: hasSignature(extensions) || hasSignature(functionExtensions) };
        });
        const receipt = role === 'tool';
        return { role: typeof role === 'string' ? role : '?', call: calls.length > 0, receipt,
            ...(receipt && { origin: origins.get(tool_call_id) }), messageExtensions: Object.keys(fields).length > 0, calls };
    });
}
function responseHeaders(response: { headers: { raw(): Record<string, string[]> } }): Record<string, string> {
    return Object.fromEntries(Object.entries(response.headers.raw()).map(([key, values]) => [key, values.join(', ')]));
}
/** Read one OpenAI-compatible completion from a configured model connection. */
export async function streamServerModel(input: ModelStream): Promise<string> {
    let target = new URL(`${input.baseUrl.replace(/\/+$/, '')}/chat/completions`);
    const origin = target.origin;
    const parameters = buildRequest(input);
    const body = JSON.stringify(parameters);
    const diagnostics = input.diagnostics;
    const skeleton = diagnostics?.mode === 'skeleton';
    const session = diagnostics?.recorder.begin({ url: `${origin}/chat/completions`,
        headers: skeleton ? {} : { 'content-type': 'application/json',
            ...(input.apiKey ? { authorization: `Bearer ${input.apiKey}` } : {}) },
        body: skeleton ? null : parameters,
        context: { ...diagnostics?.context, model: input.model }, chatId: diagnostics?.context.chatId,
        shape: { ...(skeleton ? { skeleton: requestSkeleton(parameters.messages) } : {}), bytes: Buffer.byteLength(body),
            messageCount: parameters.messages.length, toolCount: parameters.tools?.length ?? 0 } });
    let responseDetails: { status: number; statusText: string; headers: Record<string, string> } | undefined;
    const httpAgent = new http.Agent();
    const httpsAgent = new https.Agent();
    try {
        for (let redirects = 0; redirects <= 5; redirects++) {
            if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) throw new Error('Invalid model URL');
            const current = target;
            const agent = new class extends Agent {
                async connect(request: http.ClientRequest): Promise<http.Agent> {
                    const secure = current.protocol === 'https:';
                    let directAgent = secure ? https.globalAgent : http.globalAgent;
                    if (directAgent instanceof ProxyAgent) {
                        if (await directAgent.getProxyForUrl(current.href, request)) {
                            throw new Error('Model request through an unverified proxy is not permitted');
                        }
                        directAgent = secure ? directAgent.httpsAgent : directAgent.httpAgent;
                    }
                    if (directAgent instanceof PrivateRequestAgent) return directAgent;
                    return secure ? httpsAgent : httpAgent;
                }
            }();
            const headers: Record<string, string> = { 'content-type': 'application/json' };
            if (input.apiKey && current.origin === origin) headers.authorization = `Bearer ${input.apiKey}`;
            const response = await fetch(current, { method: 'POST', body, headers, signal: input.signal, redirect: 'manual', agent });
            responseDetails = { status: response.status, statusText: response.statusText, headers: responseHeaders(response) };
            if ([301, 302, 303, 307, 308].includes(response.status)) {
                const location = response.headers.get('location');
                (response.body as Readable | null)?.destroy();
                if (!location || redirects === 5) throw new Error('Invalid model redirect');
                target = new URL(location, current);
                continue;
            }
            if (!response.ok || !response.body) {
                (response.body as Readable | null)?.destroy();
                throw new ModelResponseStatusError(response.status);
            }
            const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
            if (!parameters.stream || contentType === 'application/json' || contentType?.endsWith('+json')) {
                const completion = await response.json() as { choices?: { message?: ModelAssistantMessage }[] } | null;
                const message = completion?.choices?.[0]?.message;
                if (!message || typeof message !== 'object') throw new InvalidModelReply('Invalid model completion');
                const text = typeof message.content === 'string' ? message.content : '';
                if (text) input.emit(text);
                deliverTools(input, { ...message, role: 'assistant' });
                session?.complete({ ...responseDetails, ...(skeleton ? {
                    body: null, usage: extractUsage(completion), bytes: Buffer.byteLength(JSON.stringify(completion)),
                } : { body: completion }) });
                return text;
            }
            const logStream = session?.stream(responseDetails, !skeleton);
            let pending = '';
            let result = '';
            const tools = new Map<number, ModelToolCall>();
            let metadata: Record<string, unknown> = {};

            const decoder = new TextDecoder();
            for await (const chunk of response.body) {
                logStream?.onChunk(chunk as Buffer);
                pending += decoder.decode(chunk as Buffer, { stream: true });
                const lines = pending.split(/\r?\n/);
                pending = lines.pop() ?? '';
                for (const line of lines) {
                    if (!line.startsWith('data:')) continue;
                    const data = line.slice(5).trim();
                    if (!data) continue;
                    if (data === '[DONE]') {
                        deliverTools(input, { ...metadata, role: 'assistant', content: result || null, tool_calls: [...tools.values()] });
                        logStream?.finishStream();

                        return result;
                    }
                    const frame = JSON.parse(data) as { usage?: unknown; choices?: { delta?: Record<string, unknown> & {
                        tool_calls?: (Record<string, unknown> & { index: number; id?: string; function?: Record<string, unknown> & { name?: string; arguments?: string } })[];
                    } }[] };
                    logStream?.onUsage(extractUsage(frame));
                    const delta = frame.choices?.[0]?.delta;
                    if (!delta) continue;
                    const { content: text, tool_calls, ...fields } = delta;
                    for (const key of ['reasoning_content', 'reasoning']) {
                        if (typeof metadata[key] !== 'string') continue;
                        if (typeof fields[key] === 'string') fields[key] = String(metadata[key]) + fields[key];
                        else if (fields[key] === null) delete fields[key];
                    }
                    metadata = mergeFields(metadata, fields);
                    for (const { index, id, function: fn, ...extensions } of tool_calls ?? []) {
                        const call = tools.get(index) ?? { id: '', type: 'function', function: { name: '', arguments: '' } };
                        tools.set(index, { ...mergeFields(call, extensions), id: call.id + (id ?? ''), type: 'function',
                            function: { ...mergeFields(call.function, fn ?? {}), name: call.function.name + (fn?.name ?? ''),
                                arguments: call.function.arguments + (fn?.arguments ?? '') } });
                    }
                    if (typeof text === 'string' && text) { result += text; input.emit(text); }
                }
            }
            throw new Error('Model stream incomplete');
        }
        throw new Error('Invalid model redirect');
    } catch (error) {

        session?.fail(Object.assign(
            new Error('Model request failed'),
            { code: error instanceof ModelResponseStatusError ? `HTTP_${error.status}` : 'MODEL_REQUEST_FAILED' },
        ), responseDetails ?? null);
        if (error instanceof FetchError && error.type === 'system' && error.code) {
            throw new Error('Model network request failed', { cause: error });
        }
        throw error;
    } finally {
        httpAgent.destroy();
        httpsAgent.destroy();
    }
}
