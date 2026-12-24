import http from 'node:http';
import https from 'node:https';
import type { Readable } from 'node:stream';
import { FetchError } from 'node-fetch';
import { extractUsage, type createWireLogRecorder } from './wire-log-recorder.ts';
import type { WireLogContext } from './wire-log-store.ts';
import { CHAT_COMPLETION_SOURCES, isChatCompletionStreaming } from '../app/lib/generation/openai/openai-provider-capabilities.ts';
import {
    ModelResponseStatusError, requestSkeleton,
    type ModelAssistantMessage, type ModelToolCall,
} from './server-generation-model-transport-support.ts';

import { requestCompletion } from './server-generation-model-transport-request.ts';
import { readCompletionStream, readJsonCompletion } from './server-generation-model-transport-sse.ts';

export {
    InvalidModelReply, ModelResponseStatusError,
    type ModelAssistantMessage, type ModelToolCall,
} from './server-generation-model-transport-support.ts';



type ModelStream = {
    baseUrl: string; model: string; messages: readonly object[]; maxTokens: number;
    signal: AbortSignal; emit: (text: string) => void; apiKey?: string; stream?: false;
    temperature?: number; frequencyPenalty?: number; presencePenalty?: number; topP?: number;
    tools?: readonly object[]; toolChoice?: 'auto' | 'required' | 'none'; reasoningEffort?: string; verbosity?: string;
    onTools?: (calls: ModelToolCall[], assistant: ModelAssistantMessage) => void;
    diagnostics: { recorder: ReturnType<typeof createWireLogRecorder>; mode: 'skeleton' | 'standard'; context: WireLogContext };

};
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
            const headers: Record<string, string> = { 'content-type': 'application/json' };
            if (input.apiKey && current.origin === origin) headers.authorization = `Bearer ${input.apiKey}`;
            const response = await requestCompletion(current, { signal: input.signal, headers, body }, httpAgent, httpsAgent);
            responseDetails = { status: response.status, statusText: response.statusText, headers: response.headers };
            if ([301, 302, 303, 307, 308].includes(response.status)) {
                (response.body as Readable | null)?.destroy();
                if (!response.location || redirects === 5) throw new Error('Invalid model redirect');
                target = new URL(response.location, current);
                continue;
            }
            if (!response.ok || !response.body) {
                (response.body as Readable | null)?.destroy();
                throw new ModelResponseStatusError(response.status);
            }
            if (!parameters.stream || response.contentType === 'application/json' || response.contentType?.endsWith('+json')) {
                const completion = await response.json();
                const text = readJsonCompletion(completion, input);
                session?.complete({ ...responseDetails, ...(skeleton ? {
                    body: null, usage: extractUsage(completion), bytes: Buffer.byteLength(JSON.stringify(completion)),
                } : { body: completion }) });
                return text;
            }
            const logStream = session?.stream(responseDetails, !skeleton);
            return await readCompletionStream(response.body, input, logStream);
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
