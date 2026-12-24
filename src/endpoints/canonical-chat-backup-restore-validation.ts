import type { DatabaseSync } from 'node:sqlite';
import type { CanonicalChatLocator } from './canonical-chat-read-service.ts';
import type { CanonicalChatProjectionPathInput } from './canonical-chat-projection-path.ts';

import { createCanonicalChatSessionRecord } from './canonical-chat-store.ts';
import { parseCanonicalChatJsonl } from './canonical-chat-write-service.ts';
import { resolveCanonicalChatProjectionPath } from './canonical-chat-projection-path.ts';
import { toSafeString } from '../object-utils.ts';

export type Directories = CanonicalChatProjectionPathInput['directories'];
export type ChatRecord = ReturnType<typeof createCanonicalChatSessionRecord>;
export type ErrorView = { message?: unknown; code?: string } | null | undefined;
export type BackupView = {
    manifestVersion: number;
    createdAtMs: number;
    databaseRevision: unknown;
    projectionState: { repairKeys: unknown[]; openRepairCount: number };
    attachmentManifest: { version: number; entries: { blobId: unknown; compatibilityPath: unknown }[] };
    sessions: { ownerType: unknown; ownerId: unknown; sourcePath: unknown; jsonl: unknown; sourceMtimeMs: unknown }[];
    projectionRepairs: { repairKey: unknown; sessionId: unknown; ownerType: unknown; ownerId: unknown; sourcePath: unknown; operation: unknown; reason: unknown; details: object }[];
    tombstones: { owner_type: string; owner_id: string; source_path: string }[];
    operationResults: { operation_id: string; fingerprint: string; result_json: string }[];
};

export function listAttachmentManifestEntries(db: DatabaseSync) {
    return db.prepare(`
        SELECT DISTINCT
            reference.blob_id,
            media.compatibility_path
        FROM chat_attachment_refs AS reference
        JOIN media_references AS media
            ON media.blob_id = reference.blob_id
            AND media.compatibility_path = json_extract(reference.compatibility_json, '$.path')
            AND media.deleted_at_ms IS NULL
        ORDER BY reference.blob_id ASC, media.compatibility_path ASC
    `).all().map(row => ({
        blobId: String(row.blob_id),
        compatibilityPath: row.compatibility_path == null ? null : String(row.compatibility_path),
    }));
}

export function validateBackupShape(backup: BackupView, attachmentManifestVersion: number, backupManifestVersion: number) {
    if (!backup || typeof backup !== 'object') {
        return { ok: false, reasonCode: 'invalid_backup_manifest' };
    }
    if (![1, backupManifestVersion].includes(Number(backup.manifestVersion))) {
        return { ok: false, reasonCode: 'unsupported_backup_manifest_version' };
    }
    if (Number(backup.manifestVersion) === 2 && (
        !Array.isArray(backup.tombstones) || !Array.isArray(backup.operationResults)
        || backup.tombstones.some(row => !row || typeof row.owner_type !== 'string' || typeof row.owner_id !== 'string' || typeof row.source_path !== 'string')
        || backup.operationResults.some(row => !row || typeof row.operation_id !== 'string' || typeof row.fingerprint !== 'string' || typeof row.result_json !== 'string')
    )) {
        return { ok: false, reasonCode: 'incomplete_backup_manifest' };
    }
    if (!Array.isArray(backup.sessions) || !backup.databaseRevision || !backup.projectionState || !backup.attachmentManifest) {
        return { ok: false, reasonCode: 'incomplete_backup_manifest' };
    }
    if (Number(backup.attachmentManifest.version) !== attachmentManifestVersion
        || !Array.isArray(backup.attachmentManifest.entries)) {
        return { ok: false, reasonCode: 'incomplete_attachment_manifest' };
    }
    const repairKeys = backup.projectionState.repairKeys;
    const recordedRepairKeys = backup.projectionRepairs?.map(repair => repair?.repairKey);
    if (!Number.isInteger(backup.projectionState.openRepairCount)
        || !Array.isArray(repairKeys)
        || !Array.isArray(recordedRepairKeys)
        || !repairKeys.every((key): key is string => typeof key === 'string')
        || !recordedRepairKeys.every((key): key is string => typeof key === 'string')
        || backup.projectionState.openRepairCount !== recordedRepairKeys.length
        || JSON.stringify([...repairKeys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) !== JSON.stringify([...recordedRepairKeys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))) {
        return { ok: false, reasonCode: 'incomplete_projection_state' };
    }
    return { ok: true };
}

export function validateAttachmentManifest(db: DatabaseSync, attachmentManifest: BackupView['attachmentManifest']) {
    for (const entry of attachmentManifest.entries) {
        if (!entry?.blobId || !entry?.compatibilityPath) {
            return { ok: false, reasonCode: 'incomplete_attachment_manifest' };
        }
        const active = db.prepare(`
            SELECT 1
            FROM media_references AS media
            JOIN managed_blobs AS blob
                ON blob.id = media.blob_id
                AND blob.lifecycle_state = 'active'
                AND blob.deleted_at_ms IS NULL
            WHERE media.blob_id = ?
                AND media.compatibility_path = ?
                AND media.deleted_at_ms IS NULL
            LIMIT 1
        `).get(toSafeString(entry.blobId), toSafeString(entry.compatibilityPath));
        if (!active) {
            return {
                ok: false,
                reasonCode: 'missing_attachment_reference',
                details: {
                    blobId: toSafeString(entry.blobId),
                    compatibilityPath: toSafeString(entry.compatibilityPath),
                },
            };
        }
    }
    return { ok: true };
}

export function stageBackupSessions(db: DatabaseSync, backup: BackupView, directories: Directories, nowMs: number) {
    return backup.sessions.map(session => {
        const locator = {
            ownerType: String(session.ownerType),
            ownerId: String(session.ownerId),
            sourcePath: String(session.sourcePath),
        };
        resolveCanonicalChatProjectionPath({
            directories,
            ...locator,
        });
        const payload = parseCanonicalChatJsonl(session.jsonl);
        const record = createCanonicalChatSessionRecord(db, {
            locator: locator as CanonicalChatLocator,
            payload,
            nowMs,
        });
        const sourceMtimeMs = Number(session.sourceMtimeMs);
        if (Number.isFinite(sourceMtimeMs) && sourceMtimeMs >= 0) {
            record.sourceMtimeMs = sourceMtimeMs;
        }
        return record;
    });
}
