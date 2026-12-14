import type { WireMessageShape } from './wire-log-store.ts';
import { record } from './server-prompt/snapshot.ts';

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

export function deliverTools(input: { onTools?: (calls: ModelToolCall[], assistant: ModelAssistantMessage) => void }, assistant: ModelAssistantMessage) {
    const calls = assistant.tool_calls ?? [];
    if (calls.length && !input.onTools) throw new Error('Unexpected model tool calls');
    input.onTools?.(calls, assistant);
}

// JSON fields carried by delta may arrive in separate frames (including
// nested gateway metadata). Delta arrays carry ordered fragments. Only
// known text streams are concatenated; an opaque signature is a value.
export function mergeFields(previous: Record<string, unknown>, delta: Record<string, unknown>): Record<string, unknown> {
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

export function requestSkeleton(messages: readonly object[]): WireMessageShape[] {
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
