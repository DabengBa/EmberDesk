import type { Readable } from 'node:stream';

import { extractUsage, type createWireLogRecorder } from './wire-log-recorder.ts';
import { InvalidModelReply, deliverTools, mergeFields } from './server-generation-model-transport-support.ts';
import type { ModelAssistantMessage, ModelToolCall } from './server-generation-model-transport-support.ts';

export type StreamLog = ReturnType<ReturnType<typeof createWireLogRecorder>['begin']>;
export type StreamFrame = { usage?: unknown; choices?: { delta?: Record<string, unknown> & {
    tool_calls?: (Record<string, unknown> & { index: number; id?: string; function?: Record<string, unknown> & { name?: string; arguments?: string } })[];
} }[] };

type StreamState = {
    input: {
        emit: (text: string) => void;
        onTools?: (calls: ModelToolCall[], assistant: ModelAssistantMessage) => void;
    };
    logStream?: ReturnType<NonNullable<StreamLog>['stream']>;
    pending: string;
    result: string;
    tools: Map<number, ModelToolCall>;
    metadata: Record<string, unknown>;
};

function processDelta(state: StreamState, delta: NonNullable<NonNullable<StreamFrame['choices']>[number]['delta']>) {
    const { content: text, tool_calls, ...fields } = delta;
    for (const key of ['reasoning_content', 'reasoning']) {
        if (typeof state.metadata[key] !== 'string') continue;
        if (typeof fields[key] === 'string') fields[key] = String(state.metadata[key]) + fields[key];
        else if (fields[key] === null) delete fields[key];
    }
    state.metadata = mergeFields(state.metadata, fields);
    for (const { index, id, function: fn, ...extensions } of tool_calls ?? []) {
        const call = state.tools.get(index) ?? { id: '', type: 'function', function: { name: '', arguments: '' } };
        state.tools.set(index, { ...mergeFields(call, extensions), id: call.id + (id ?? ''), type: 'function',
            function: { ...mergeFields(call.function, fn ?? {}), name: call.function.name + (fn?.name ?? ''),
                arguments: call.function.arguments + (fn?.arguments ?? '') } });
    }
    if (typeof text === 'string' && text) {
        state.result += text;
        state.input.emit(text);
    }
}

function processLine(state: StreamState, line: string): string | undefined {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data) return;
    if (data === '[DONE]') {
        deliverTools(state.input, { ...state.metadata, role: 'assistant', content: state.result || null, tool_calls: [...state.tools.values()] });
        state.logStream?.finishStream();
        return state.result;
    }
    const frame = JSON.parse(data) as StreamFrame;
    state.logStream?.onUsage(extractUsage(frame));
    const delta = frame.choices?.[0]?.delta;
    if (delta) processDelta(state, delta);
}

export async function readCompletionStream(body: Readable, input: StreamState['input'], logStream: StreamState['logStream']) {
    const state: StreamState = { input, logStream, pending: '', result: '', tools: new Map(), metadata: {} };
    const decoder = new TextDecoder();
    for await (const chunk of body) {
        logStream?.onChunk(chunk as Buffer);
        state.pending += decoder.decode(chunk as Buffer, { stream: true });
        const lines = state.pending.split(/\r?\n/);
        state.pending = lines.pop() ?? '';
        for (const line of lines) {
            const result = processLine(state, line);
            if (result !== undefined) return result;
        }
    }
    throw new Error('Model stream incomplete');
}

export function readJsonCompletion(completion: unknown, input: StreamState['input']) {
    const message = (completion as { choices?: { message?: ModelAssistantMessage }[] } | null)?.choices?.[0]?.message;
    if (!message || typeof message !== 'object') throw new InvalidModelReply('Invalid model completion');
    const text = typeof message.content === 'string' ? message.content : '';
    if (text) input.emit(text);
    deliverTools(input, { ...message, role: 'assistant' });
    return text;
}
