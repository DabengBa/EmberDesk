/**
 * Shared primitives for wire log storage.
 *
 * Split out of `wire-log-store.ts` so the store stays under the file size
 * limit. Public behavior is unchanged: these helpers are re-exported from the
 * store module to preserve its public API.
 */
import fs from 'node:fs/promises';

export const REDACTION_MASK = '***redacted***';
export const ID_PATTERN = /^wl_[A-Za-z0-9_-]{6,64}$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024;

/**
 * Masks sensitive header values. Comparison is case-insensitive while the
 * original header casing is preserved for readability.
 */
export function redactHeaders(headers: unknown, names: string[] = []): Record<string, string> {
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) {
        return {};
    }
    const masked = new Set((Array.isArray(names) ? names : []).map(name => String(name).toLowerCase()));
    /** @type {Record<string, string>} */
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
        result[key] = masked.has(key.toLowerCase()) ? REDACTION_MASK : String(value);
    }
    return result;
}

/**
 * Replaces an oversized body with a marker so one pathological request cannot
 * fill the disk while still leaving evidence that something was dropped.
 */
export function truncateBody(body: unknown, limitBytes = DEFAULT_MAX_FILE_BYTES): { value: unknown; truncated: boolean; bytes: number } {
    let serialized = '';
    try {
        serialized = JSON.stringify(body ?? null) ?? '';
    } catch {
        // A body that cannot serialize (cycles) is itself the anomaly: keep a
        // marker rather than throwing on the logging path.
        return { value: { __unserializable: true }, truncated: true, bytes: 0 };
    }
    const bytes = Buffer.byteLength(serialized, 'utf8');
    if (bytes <= limitBytes) {
        return { value: body ?? null, truncated: false, bytes };
    }
    return {
        value: { __truncated: true, bytes, limit: limitBytes },
        truncated: true,
        bytes,
    };
}

/** Validates a record id before it is used as a path segment. */
export function assertRecordId(id: unknown): string {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
        throw new Error(`invalid wire log id: ${String(id)}`);
    }
    return id;
}

/** Validates a date partition before it is used as a path segment. */
export function assertDatePartition(date: unknown): string {
    if (typeof date !== 'string' || !DATE_PATTERN.test(date)) {
        throw new Error(`invalid wire log date: ${String(date)}`);
    }
    return date;
}

/** Returns the `YYYY-MM-DD` partition for a timestamp. */
export function datePartition(timestamp: number): string {
    return new Date(timestamp).toISOString().slice(0, 10);
}

/** Lists existing `YYYY-MM-DD` partitions newest-first. */
export async function readPartitions(storeRoot: string): Promise<string[]> {
    let entries = [];
    try {
        entries = await fs.readdir(storeRoot, { withFileTypes: true });
    } catch {
        return [];
    }
    return entries
        .filter(entry => entry.isDirectory() && DATE_PATTERN.test(entry.name))
        .map(entry => entry.name)
        .sort((left, right) => right.localeCompare(left));
}

/**
 * Reads the `.json` filenames in one date partition, returning an empty list
 * when the partition cannot be read. Shared by listing and record-level purge
 * so both scan files in exactly the same way.
 */
export async function readJsonFiles(directory: string): Promise<string[]> {
    let files: string[] = [];
    try {
        files = await fs.readdir(directory);
    } catch {
        return [];
    }
    return files.filter(file => file.endsWith('.json'));
}
