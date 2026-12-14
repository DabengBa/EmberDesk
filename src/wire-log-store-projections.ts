/**
 * Record projection and file-discovery helpers for wire log storage.
 * Split out of `wire-log-store.ts` to keep that module under the file size
 * limit; exports are re-exported by the store to preserve its public API.
 */
import type { WireRecord } from './wire-log-store-types.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readPartitions } from './wire-log-store-shared.ts';

export type { WireLogContext, WireLogResponse, WireRecord, WireMessageShape, RecordInput, ListOptions, RetentionOptions } from './wire-log-store-types.ts';

/** Keeps only the known context fields so a client-supplied `_trace` cannot inject arbitrary structure. */
export function sanitizeContext(context: unknown): import('./wire-log-store-types.ts').WireLogContext {
    if (!context || typeof context !== 'object' || Array.isArray(context)) {
        return {};
    }
    /** @type {WireLogContext} */
    const result: import('./wire-log-store-types.ts').WireLogContext = {};
    const source = context as Record<string, unknown>;
    const stringFields = ['type', 'model', 'source', 'chatId', 'chatName', 'charName', 'pipelineRun', 'pipelineStep'] as const;
    for (const field of stringFields) {
        const value = source[field];
        if (typeof value === 'string' && value) {
            result[field] = value.slice(0, 512);
        }
    }
    if (typeof source.regenerate === 'boolean') {
        result.regenerate = source.regenerate;
    }
    return result;
}

/** Locates an existing record file by scanning date partitions newest-first. */
export async function findRecordPath(storeRoot: string, id: string): Promise<string | null> {
    for (const partition of await readPartitions(storeRoot)) {
        const candidate = path.join(storeRoot, partition, `${id}.json`);
        try {
            await fs.access(candidate);
            return candidate;
        } catch {
            continue;
        }
    }
    return null;
}

/** Builds the list projection of a record: metadata only, no request/response bodies. */
export function toListItem(record: WireRecord) {
    return {
        id: record.id,
        ts: record.ts,
        status: record.status,
        error: record.error ? String(record.error.message ?? record.error).slice(0, 300) : null,
        context: record.context ?? {},
        request: {
            url: record.request?.url ?? '',
            bytes: record.request?.bytes ?? 0,
            truncated: Boolean(record.request?.truncated),
            toolCount: record.request?.toolCount ?? 0,
            messageCount: record.request?.messageCount ?? 0,
        },
        response: record.response
            ? {
                status: record.response.status ?? null,
                streamed: Boolean(record.response.streamed),
                bytes: record.response.bytes ?? 0,
                durationMs: record.response.durationMs ?? null,
                ttftMs: record.response.ttftMs ?? null,
                chunks: record.response.chunks ?? null,
                // Token counts are metadata, not prompt text, so they belong on
                // the row. Older records predate the field: null, never 0.
                usage: record.response.usage ?? null,
            }
            : null,
    };
}
