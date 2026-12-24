import type { DatabaseSync } from 'node:sqlite';

import { uuidv4 } from '../util.ts';
import { getCanonicalSettingsDocument, hashSettingsPayload, parseRequiredJson, stableSettingsPayloadJson } from './settings-store-payload.ts';
import type { SnapshotOptions, UserOptions } from './settings-store-payload.ts';
import { toSafeString } from '../object-utils.ts';

export function createSettingsSnapshot(db: DatabaseSync, {
    userId,
    sourceRevision = null,
    payload = null,
    payloadJson = null,
    name = '',
    nowMs = Date.now(),
    id = null,
}: SnapshotOptions = {}) {
    let resolvedPayloadJson = payloadJson;
    let resolvedSourceRevision = sourceRevision;
    let contentHash = null;

    if (resolvedPayloadJson == null || resolvedSourceRevision == null) {
        const document = getCanonicalSettingsDocument(db, { userId });
        if (!document) {
            throw new Error(`No canonical settings document for user: ${String(userId)}`);
        }
        resolvedPayloadJson = document.payloadJson;
        resolvedSourceRevision = document.revision;
        contentHash = document.contentHash;
    } else {
        contentHash = hashSettingsPayload(resolvedPayloadJson);
    }

    if (payload != null && resolvedPayloadJson == null) {
        resolvedPayloadJson = stableSettingsPayloadJson(payload);
        contentHash = hashSettingsPayload(resolvedPayloadJson);
    }

    const snapshotId = id ?? uuidv4();
    db.prepare(`
        INSERT INTO settings_snapshots (
            id,
            user_id,
            source_revision,
            payload_json,
            content_hash,
            name,
            created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
        snapshotId,
        String(userId),
        Number(resolvedSourceRevision),
        String(resolvedPayloadJson),
        contentHash,
        toSafeString(name ?? ''),
        Number(nowMs),
    );

    return {
        id: snapshotId,
        userId: String(userId),
        sourceRevision: Number(resolvedSourceRevision),
        payloadJson: String(resolvedPayloadJson),
        contentHash,
        name: toSafeString(name ?? ''),
        createdAtMs: Number(nowMs),
    };
}

export function listSettingsSnapshots(db: DatabaseSync, { userId }: UserOptions = {}) {
    let rows = [];
    try {
        rows = db.prepare(`
            SELECT id, user_id, source_revision, payload_json, content_hash, name, created_at_ms
            FROM settings_snapshots
            WHERE user_id = ?
            ORDER BY created_at_ms DESC, id ASC
        `).all(String(userId));
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_snapshots')) {
            return [];
        }
        throw error;
    }

    return rows.map(row => ({
        id: String(row.id),
        userId: String(row.user_id),
        sourceRevision: Number(row.source_revision),
        payloadJson: String(row.payload_json),
        contentHash: String(row.content_hash),
        name: String(row.name ?? ''),
        createdAtMs: Number(row.created_at_ms),
        size: Buffer.byteLength(String(row.payload_json), 'utf8'),
    }));
}

export function getSettingsSnapshot(db: DatabaseSync, { userId, id }: UserOptions & { id?: unknown } = {}) {
    let row = null;
    try {
        row = db.prepare(`
            SELECT id, user_id, source_revision, payload_json, content_hash, name, created_at_ms
            FROM settings_snapshots
            WHERE user_id = ? AND id = ?
        `).get(String(userId), String(id));
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_snapshots')) {
            return null;
        }
        throw error;
    }
    if (!row) {
        return null;
    }
    return {
        id: String(row.id),
        userId: String(row.user_id),
        sourceRevision: Number(row.source_revision),
        payloadJson: String(row.payload_json),
        payload: parseRequiredJson(row.payload_json, 'payload_json'),
        contentHash: String(row.content_hash),
        name: String(row.name ?? ''),
        createdAtMs: Number(row.created_at_ms),
        size: Buffer.byteLength(String(row.payload_json), 'utf8'),
    };
}
