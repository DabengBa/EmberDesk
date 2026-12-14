/**
 * Wire log storage.
 *
 * Owns the on-disk shape of upstream request/response traces. One generation
 * is one JSON file under `<storeRoot>/<YYYY-MM-DD>/`, written through a
 * temp file plus rename so a crash never leaves a half-written record.
 *
 * Wire logs are derived diagnostic data, never canonical user data: losing or
 * purging them must be harmless, and nothing else in the app may read them as
 * a source of truth.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
    DEFAULT_MAX_FILE_BYTES,
    ID_PATTERN,
    assertDatePartition,
    assertRecordId,
    datePartition,
    readJsonFiles,
    readPartitions,
    redactHeaders,
    truncateBody,
} from './wire-log-store-shared.ts';
import { findRecordPath, sanitizeContext, toListItem } from './wire-log-store-projections.ts';
import type { ListOptions, RecordInput, RetentionOptions, WireRecord } from './wire-log-store-types.ts';

export type {
    ListOptions, RecordInput, RetentionOptions, WireLogContext, WireLogResponse, WireMessageShape, WireRecord,
} from './wire-log-store-types.ts';
export { redactHeaders, truncateBody } from './wire-log-store-shared.ts';
export { sanitizeContext } from './wire-log-store-projections.ts';

/**
 * @typedef {object} WireLogContext
 * @property {string} [type] Generation type (`normal`, `quiet`, ...)
 * @property {string} [model] Model id sent upstream
 * @property {string} [source] Chat completion source
 * @property {string} [chatId] Chat file the turn belongs to
 * @property {string} [charName] Character name
 * @property {string} [pipelineRun] Active reply-pipeline run id
 * @property {string} [pipelineStep] Active reply-pipeline step tool
 * @property {boolean} [regenerate] Whether the turn was a regenerate
 */

function buildRecordId(timestamp = Date.now()) {
    const iso = new Date(timestamp).toISOString().replace(/[-:.TZ]/g, '');
    return `wl_${iso}_${randomUUID().replaceAll('-', '').slice(0, 8)}`;
}


/**
 * Builds the pending record for one generation, before any response arrives.
 * @param {object} args
 * @param {string} args.url Upstream endpoint URL
 * @param {Record<string, unknown>} args.headers Request headers
 * @param {unknown} args.body Request body actually sent upstream
 * @param {WireLogContext} [args.context] Who initiated the generation
 * @param {string[]} [args.redact] Header names to mask
 * @param {number} [args.maxFileBytes] Body size limit
 * @returns {object} Record with `status: 'pending'`
 */
export function createWireRecord({
    url,
    headers,
    body,
    context = {},
    redact = [],
    maxFileBytes = DEFAULT_MAX_FILE_BYTES,
}: RecordInput): WireRecord {
    const ts = Date.now();
    const truncated = truncateBody(body, maxFileBytes);
    // Property access on arbitrary request bodies is intentionally as permissive as JS.
    const requestBody = body as { messages?: unknown; tools?: unknown } | null | undefined;
    return {
        id: buildRecordId(ts),
        ts,
        status: 'pending',
        request: {
            url: String(url ?? ''),
            method: 'POST',
            headers: redactHeaders(headers, redact),
            body: truncated.value,
            bytes: truncated.bytes,
            truncated: truncated.truncated,
            messageCount: Array.isArray(requestBody?.messages) ? requestBody.messages.length : 0,
            toolCount: Array.isArray(requestBody?.tools) ? requestBody.tools.length : 0,
        },
        response: null,
        error: null,
        context: sanitizeContext(context),
    };
}


/**
 * Writes a record atomically: temp file in the same directory, then rename.
 * @param {string} storeRoot Wire log root for the active user
 * @param {object} record Record to persist
 * @returns {Promise<string>} Written file path
 */
export async function writeRecord(storeRoot: string, record: WireRecord): Promise<string> {
    const id = assertRecordId(record?.id);
    const directory = path.join(storeRoot, datePartition(record.ts ?? Date.now()));
    await fs.mkdir(directory, { recursive: true });
    const target = path.join(directory, `${id}.json`);
    const temporary = `${target}.${process.pid}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(record, null, 2), 'utf8');
    try {
        await fs.rename(temporary, target);
    } catch (error) {
        await fs.rm(temporary, { force: true });
        throw error;
    }
    return target;
}


/**
 * Reads one full record.
 * @param {string} storeRoot Wire log root
 * @param {string} id Record id
 * @returns {Promise<object|null>} Record, or null when it does not exist
 */
export async function readRecord(storeRoot: string, id: string): Promise<WireRecord | null> {
    const safeId = assertRecordId(id);
    const filePath = await findRecordPath(storeRoot, safeId);
    if (!filePath) {
        return null;
    }
    try {
        return JSON.parse(await fs.readFile(filePath, 'utf8'));
    } catch {
        // A corrupted record must not break the viewer listing.
        return null;
    }
}


/**
 * Lists record metadata, newest first.
 * @param {string} storeRoot Wire log root
 * @param {object} [options] Filters
 * @param {string} [options.date] Restrict to one `YYYY-MM-DD` partition
 * @param {string} [options.status] Restrict to one status
 * @param {string} [options.type] Restrict to one generation type
 * @param {string} [options.chatId] Restrict to one chat session
 * @param {number} [options.limit] Maximum entries to return
 * @returns {Promise<object[]>} Metadata entries
 */
export async function listRecords(storeRoot: string, { date, status, type, chatId, limit }: ListOptions = {}) {
    const partitions = date
        ? [assertDatePartition(date)]
        : await readPartitions(storeRoot);
    const chatFilter = typeof chatId === 'string' && chatId ? chatId : null;
    /** @type {object[]} */
    const entries = [];

    for (const partition of partitions) {
        const directory = path.join(storeRoot, partition);
        for (const file of await readJsonFiles(directory)) {
            const id = file.slice(0, -'.json'.length);
            if (!ID_PATTERN.test(id)) {
                continue;
            }
            const record = await readRecord(storeRoot, id);
            if (!record) {
                continue;
            }
            if (status && record.status !== status) {
                continue;
            }
            if (type && record.context?.type !== type) {
                continue;
            }
            if (chatFilter && record.context?.chatId !== chatFilter && record.context?.chatName !== chatFilter) {
                continue;
            }
            entries.push(toListItem(record));
        }
        // Partitions are date-ordered; within a partition the id carries the
        // timestamp, so a plain descending sort is enough for a global order.
        if (entries.length > 0 && (limit == null || entries.length >= limit)) {
            break;
        }
    }

    entries.sort((left, right) => (right.ts ?? 0) - (left.ts ?? 0));
    return typeof limit === 'number' && limit > 0 ? entries.slice(0, limit) : entries;
}

/**
 * Deletes one record.
 * @param {string} storeRoot Wire log root
 * @param {string} id Record id
 * @returns {Promise<boolean>} Whether a file was removed
 */
export async function deleteRecord(storeRoot: string, id: string): Promise<boolean> {
    const safeId = assertRecordId(id);
    const filePath = await findRecordPath(storeRoot, safeId);
    if (!filePath) {
        return false;
    }
    await fs.rm(filePath, { force: true });
    return true;
}

/**
 * Removes individual records whose timestamp is older than the retention
 * window. `purgeExpired` only drops whole day partitions, which is correct for
 * "clear yesterday and older" but leaves files from up to ~72h ago behind when
 * the window is 48h. This is the sweep that actually honours the TTL.
 * @param {string} storeRoot Wire log root
 * @param {object} [options]
 * @param {number} [options.retentionDays] Days to keep, counted back from `now`
 * @param {Date} [options.now] Reference clock
 * @returns {Promise<number>} Number of records removed
 */
export async function purgeExpiredRecords(storeRoot: string, { retentionDays = 2, now = new Date() }: RetentionOptions = {}): Promise<number> {
    if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
        return 0;
    }
    const cutoff = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;
    let removed = 0;
    for (const partition of await readPartitions(storeRoot)) {
        const directory = path.join(storeRoot, partition);
        for (const file of await readJsonFiles(directory)) {
            const record = await readRecord(storeRoot, file.slice(0, -'.json'.length));
            // An unreadable record has no trustworthy timestamp, so it is left
            // for the partition sweep rather than deleted on a guess.
            const ts = Number(record?.ts);
            if (!Number.isFinite(ts) || ts >= cutoff) {
                continue;
            }
            await fs.rm(path.join(directory, file), { force: true });
            removed += 1;
        }
    }
    return removed;
}

/**
 * Removes date partitions older than the retention window. Day granularity is
 * the whole point: a user reasons in days, not bytes.
 * @param {string} storeRoot Wire log root
 * @param {object} [options]
 * @param {number} [options.retentionDays] Days to keep, including today
 * @param {Date} [options.now] Reference clock
 * @returns {Promise<number>} Number of partitions removed
 */
export async function purgeExpired(storeRoot: string, { retentionDays = 2, now = new Date() }: RetentionOptions = {}): Promise<number> {
    if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
        return 0;
    }
    const partitions = await readPartitions(storeRoot);
    const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
    const cutoffPartition = datePartition(cutoff.getTime());
    // Keep the cutoff day for record-level cleanup; delete only older days.

    let removed = 0;
    for (const partition of partitions) {
        if (partition >= cutoffPartition) {
            continue;
        }
        await fs.rm(path.join(storeRoot, partition), { recursive: true, force: true });
        removed += 1;
    }
    return removed;
}
