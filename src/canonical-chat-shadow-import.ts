import crypto from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import {
    classifyImportCandidate,
    recordImportLedgerEntry,
    resolveAuditDriftReason,
} from './canonical-import-ledger.ts';
import { getCanonicalMigrationStatus, runCanonicalMigrations } from './canonical-sqlite-migrations.ts';
import { persistCanonicalAuditStatus } from './canonical-sqlite-shadow-import.ts';
import {
    getCanonicalChatMessagePayloads,
    getCanonicalChatSession,
    hasCanonicalChatProjectionTombstone,
    importCanonicalChatProjection,
    listCanonicalChatSessions,
    listOpenCanonicalChatProjectionRepairs,
} from './endpoints/canonical-chat-store.ts';

import {
    attachmentLookupPath, buildChatRecord, buildSessionSourceKey, getManagedMediaByCompatibilityPath,
    isManagedAttachmentCandidate, listChatProjectionFiles, listJsonlFiles, listStringLeaves,
    parseJsonlProjection, toSourcePath,
} from './canonical-chat-shadow-import-projection.ts';
import type { ChatDirectories, ChatItem, ChatProjection } from './canonical-chat-shadow-import-projection.ts';
import { toSafeString } from './object-utils.ts';

export const CANONICAL_CHAT_AUDIT_SCOPE = 'chats';

type MigrationStatus = ReturnType<typeof runCanonicalMigrations>;
type ChatImportEntry = { source_path: string; session_id?: string; status: string | undefined; errorMessage?: string };
type ChatAuditEntry = { source_path: string | null; session_id: string | null; status: string; drift_types: string[]; details: { suppressed?: boolean; [key: string]: unknown }; audited_at_ms: number };
type ChatFlags = { enabled?: boolean; shadowImport?: boolean; strict?: boolean } | null | undefined;
type ChatOptions = { handle: string; directories: ChatDirectories; db?: DatabaseSync | null; manager?: { open(options: { handle: string; directories: ChatDirectories; featureFlags: { enabled: boolean; strict: boolean } }): DatabaseSync | null } | null; featureFlags: ChatFlags; nowMs?: number };

function summarizeImport({ handle, entries, skipped = false, reason = null, migrationStatus = null }: { handle: string; entries: ChatImportEntry[]; skipped?: boolean; reason?: string | null; migrationStatus?: MigrationStatus | null }) {
    const count = (status: string) => entries.filter(entry => entry.status === status).length;
    return {
        ok: skipped || (reason == null && count('error') === 0 && migrationStatus?.ok !== false),
        handle,
        skipped,
        reason,
        importedCount: count('imported'),
        updatedCount: count('updated'),
        unchangedCount: count('unchanged'),
        failedCount: count('error'),
        migrationStatus,
        entries,
    };
}

function getImportDatabase({ handle, directories, db, manager, featureFlags }: ChatOptions) {
    if (db) {
        return db;
    }
    return manager?.open({
        handle,
        directories,
        featureFlags: { enabled: true, strict: !!featureFlags?.strict },
    }) ?? null;
}

export async function runCanonicalChatShadowImport({
    handle,
    directories,
    db = null,
    manager = null,
    featureFlags,
    nowMs = Date.now(),
}: ChatOptions = {} as ChatOptions) {
    if (!featureFlags?.enabled) {
        return summarizeImport({ handle, skipped: true, reason: 'canonical_storage_disabled', entries: [] });
    }
    if (!featureFlags?.shadowImport) {
        return summarizeImport({ handle, skipped: true, reason: 'shadow_import_disabled', entries: [] });
    }
    const activeDb = getImportDatabase({ handle, directories, db, manager, featureFlags });
    if (!activeDb) {
        return summarizeImport({ handle, reason: 'canonical_storage_unavailable', entries: [] });
    }
    const migrationStatus = runCanonicalMigrations(activeDb, { strict: !!featureFlags.strict, nowMs });
    if (!migrationStatus.ok) {
        return summarizeImport({ handle, reason: 'migration_blocked', entries: [], migrationStatus });
    }

    const entries: ChatImportEntry[] = [];
    const projections: ChatProjection[] = [];
    for (const item of listChatProjectionFiles(directories)) {
        if (hasCanonicalChatProjectionTombstone(activeDb, item)) continue;
        try {
            const projection = parseJsonlProjection(item);
            projections.push(projection);
        } catch (error) {
            entries.push({
                source_path: item.sourcePath,
                status: 'error',
                errorMessage: toSafeString((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''),
            });
        }
    }
    const counts = new Map();
    for (const projection of projections) {
        const key = `${projection.ownerType}\u0000${projection.ownerId}\u0000${buildSessionSourceKey(projection)}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    for (const projection of projections) {
        const key = `${projection.ownerType}\u0000${projection.ownerId}\u0000${buildSessionSourceKey(projection)}`;
        if (counts.get(key) > 1) {
            entries.push({
                source_path: projection.sourcePath,
                status: 'error',
                errorMessage: 'Duplicate canonical chat session identity.',
            });
            continue;
        }
        const result = importCanonicalChatProjection(activeDb, buildChatRecord(projection, activeDb, nowMs));
        if (result.status === 'suppressed') continue;
        recordImportLedgerEntry(activeDb, {
            sliceKey: 'chats',
            sourcePath: projection.sourcePath,
            contentHash: crypto.createHash('sha256').update(projection.sourceJsonl).digest('hex'),
            origin: 'import',
            nowMs,
        });
        entries.push({
            source_path: projection.sourcePath,
            session_id: (result as { id?: string }).id,
            status: result.status,
        });
    }
    return summarizeImport({ handle, entries, migrationStatus });
}

/**
 * Imports on-disk chat JSONL projections that have no canonical session yet,
 * scoped to one owner chat directory or to explicit file paths. The lazy
 * per-slice shadow import runs at most once per process, so chat files that
 * appear afterwards (drops, restores, test seeding) would stay invisible to
 * canonical reads until the next init pass; this closes that gap for the
 * scope a request actually needs.
 *
 * Files that already have a canonical session are left untouched — canonical
 * stays authoritative for committed sessions and out-of-band file edits are
 * handled by the init-time audit/import cycle, not per request. Paths with
 * open projection repairs are skipped so a stale file can never regress a
 * committed canonical revision.
 *
 * @param {object} options
 * @param {import('node:sqlite').DatabaseSync} options.db Canonical database
 * @param {object} options.directories User directories
 * @param {'character'|'group'} options.ownerType Chat owner type
 * @param {string} options.ownerId Chat owner id (character internal name, or group chat file base name)
 * @param {string[]} [options.filePaths] Explicit file paths to reconcile; defaults to the owner's chat directory
 * @param {number} [options.nowMs]
 * @returns {{imported: number, errors: {sourcePath: string, message: string}[]}}
 */
export function reconcileCanonicalChatSources({
    db,
    directories,
    ownerType,
    ownerId,
    filePaths = null,
    nowMs = Date.now(),
}: { db: DatabaseSync; directories: Pick<ChatDirectories, 'root' | 'chats'>; ownerType: 'character' | 'group'; ownerId: string; filePaths?: string[] | null; nowMs?: number } = {} as { db: DatabaseSync; directories: Pick<ChatDirectories, 'root' | 'chats'>; ownerType: 'character' | 'group'; ownerId: string; filePaths?: string[] | null; nowMs?: number }) {
    const result: { imported: number; errors: { sourcePath: string; message: string }[] } = { imported: 0, errors: [] };
    if (!db || !directories) {
        return result;
    }

    const items = Array.isArray(filePaths)
        ? filePaths.map(filePath => ({
            ownerType,
            ownerId,
            filePath,
            sourcePath: toSourcePath(directories, filePath),
        }))
        : ownerType === 'character'
            ? listJsonlFiles(path.join(directories.chats, String(ownerId))).map(filePath => ({
                ownerType,
                ownerId,
                filePath,
                sourcePath: toSourcePath(directories, filePath),
            }))
            : ownerType === 'group'
                ? listJsonlFiles(path.join(directories.root, 'group chats'))
                    .filter(filePath => path.parse(filePath).name === String(ownerId))
                    .map(filePath => ({
                        ownerType,
                        ownerId,
                        filePath,
                        sourcePath: toSourcePath(directories, filePath),
                    }))
                : [];

    const openRepairPaths = new Set(listOpenCanonicalChatProjectionRepairs(db).map(repair => repair.sourcePath));
    for (const item of items) {
        if (openRepairPaths.has(item.sourcePath)) {
            continue;
        }
        try {
            if (getCanonicalChatSession(db, item)) {
                continue;
            }
            const projection = parseJsonlProjection(item);
            const persisted = importCanonicalChatProjection(db, buildChatRecord(projection, db, nowMs));
            if (persisted.status === 'suppressed') continue;
            if (persisted.status === 'unchanged') {
                continue;
            }
            recordImportLedgerEntry(db, {
                sliceKey: 'chats',
                sourcePath: projection.sourcePath,
                contentHash: crypto.createHash('sha256').update(projection.sourceJsonl).digest('hex'),
                origin: 'import',
                nowMs,
            });
            result.imported++;
        } catch (error) {
            result.errors.push({
                sourcePath: item.sourcePath,
                message: toSafeString((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''),
            });
        }
    }
    return result;
}

function buildAuditSummary({ handle, migrationStatus, entries, ignoreSuppressed = false }: { handle: string; migrationStatus: MigrationStatus; entries: ChatAuditEntry[]; ignoreSuppressed?: boolean }) {
    const active = entries.filter(entry => !(ignoreSuppressed && entry.details?.suppressed));
    const blocking = active.some(entry => entry.status === 'drift' || entry.status === 'error');
    return {
        ok: !blocking,
        handle,
        hasDrift: active.some(entry => entry.status === 'drift'),
        blocking,
        reason: resolveAuditDriftReason(blocking, entries),
        migrationStatus,
        entries,
    };
}

function buildAuditEntry({ projection, stored, status, driftTypes, details, auditedAtMs }: { projection?: ChatItem; stored?: { id?: unknown; source_path?: unknown } | null; status: string; driftTypes: string[]; details: ChatAuditEntry['details']; auditedAtMs: number }): ChatAuditEntry {
    return {
        source_path: (projection?.sourcePath ?? stored?.source_path ?? null) as string | null,
        session_id: (stored?.id ?? null) as string | null,
        status,
        drift_types: driftTypes,
        details,
        audited_at_ms: auditedAtMs,
    };
}

function collectDanglingAttachments(projection: ChatProjection, mediaByPath: ReturnType<typeof getManagedMediaByCompatibilityPath>) {
    return projection.messages.flatMap(message => listStringLeaves(message.payload)
        .filter(leaf => isManagedAttachmentCandidate(leaf.value) && !mediaByPath.has(attachmentLookupPath(leaf)))
        .map(leaf => ({ messageOrder: message.order, path: leaf.value, fieldPath: leaf.fieldPath })));
}

function compareMessageOrder(projection: ChatProjection, storedMessages: ReturnType<typeof getCanonicalChatMessagePayloads>) {
    const projectionPayloads = projection.messages.map(message => message.payloadJson);
    const storedPayloads = storedMessages.map(message => message.payloadJson);
    if (projectionPayloads.length === storedPayloads.length
        && projectionPayloads.every((payload, index) => payload === storedPayloads[index])) {
        return null;
    }
    const sortedProjection = [...projectionPayloads].sort();
    const sortedStored = [...storedPayloads].sort();
    return JSON.stringify(sortedProjection) === JSON.stringify(sortedStored)
        ? 'order_drift'
        : 'payload_drift';
}

export async function auditCanonicalChatShadowImport({
    handle,
    directories,
    db,
    auditedAtMs = Date.now(),
    projection = 'sync',
}: { handle: string; directories: ChatDirectories; db: DatabaseSync; auditedAtMs?: number; projection?: string } = {} as { handle: string; directories: ChatDirectories; db: DatabaseSync; auditedAtMs?: number; projection?: string }) {
    const migrationStatus = getCanonicalMigrationStatus(db);
    if (!migrationStatus.ok || migrationStatus.currentVersion !== migrationStatus.targetVersion) {
        return {
            ok: false,
            handle,
            hasDrift: false,
            blocking: true,
            reason: migrationStatus.ok ? 'migration_not_applied' : 'migration_blocked',
            migrationStatus,
            entries: [],
        };
    }

    const suppressFileSide = projection === 'off';
    const suppressDetails = suppressFileSide
        ? { projection_mode: 'off', suppressed: true }
        : {};

    const entries: ChatAuditEntry[] = [];
    const projections: ChatProjection[] = [];
    for (const item of listChatProjectionFiles(directories)) {
        if (hasCanonicalChatProjectionTombstone(db, item) && !getCanonicalChatSession(db, item)) continue;
        try {
            projections.push(parseJsonlProjection(item));
        } catch (error) {
            entries.push(buildAuditEntry({
                projection: item,
                status: 'error',
                driftTypes: ['parse_failure'],
                details: { errorMessage: toSafeString((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''), ...suppressDetails },
                auditedAtMs,
            }));
        }
    }
    const mediaByPath = getManagedMediaByCompatibilityPath(db);
    const sourcePaths = new Set();
    const identityCounts = new Map();
    for (const projection of projections) {
        const sourceKey = buildSessionSourceKey(projection);
        const key = `${projection.ownerType}\u0000${projection.ownerId}\u0000${sourceKey}`;
        identityCounts.set(key, (identityCounts.get(key) ?? 0) + 1);
    }

    for (const projection of projections) {
        sourcePaths.add(projection.sourcePath);
        const sourceKey = buildSessionSourceKey(projection);
        const identityKey = `${projection.ownerType}\u0000${projection.ownerId}\u0000${sourceKey}`;
        const stored = getCanonicalChatSession(db, {
            ownerType: projection.ownerType,
            ownerId: projection.ownerId,
            sourcePath: projection.sourcePath,
        });
        const importClassification = classifyImportCandidate(db, {
            sliceKey: 'chats',
            sourcePath: projection.sourcePath,
            contentHash: crypto.createHash('sha256').update(projection.sourceJsonl).digest('hex'),
        });
        if (identityCounts.get(identityKey) > 1) {
            entries.push(buildAuditEntry({
                projection,
                stored,
                status: 'drift',
                driftTypes: ['duplicate_identity'],
                details: { import_classification: importClassification, ...suppressDetails },
                auditedAtMs,
            }));
            continue;
        }
        if (!stored) {
            entries.push(buildAuditEntry({
                projection,
                status: 'drift',
                driftTypes: ['unregistered_file'],
                details: { import_classification: importClassification, ...suppressDetails },
                auditedAtMs,
            }));
            continue;
        }
        const driftType = compareMessageOrder(projection, getCanonicalChatMessagePayloads(db, stored.id));
        if (stored.source_jsonl !== projection.sourceJsonl
            || stored.header_payload_json !== projection.headerPayloadJson
            || driftType) {
            entries.push(buildAuditEntry({
                projection,
                stored,
                status: 'drift',
                driftTypes: [driftType ?? 'payload_drift'],
                details: { import_classification: importClassification, ...suppressDetails },
                auditedAtMs,
            }));
        }
        for (const attachment of collectDanglingAttachments(projection, mediaByPath)) {
            entries.push(buildAuditEntry({
                projection,
                stored,
                status: 'drift',
                driftTypes: ['dangling_attachment'],
                details: { ...attachment, ...suppressDetails },
                auditedAtMs,
            }));
        }
    }

    for (const stored of listCanonicalChatSessions(db)) {
        if (!sourcePaths.has(stored.source_path)) {
            entries.push(buildAuditEntry({
                stored,
                status: 'drift',
                driftTypes: ['missing_file'],
                details: { ...suppressDetails },
                auditedAtMs,
            }));
        }
    }
    const result = buildAuditSummary({ handle, migrationStatus, entries, ignoreSuppressed: suppressFileSide });
    persistCanonicalAuditStatus(db, result, {
        scope: CANONICAL_CHAT_AUDIT_SCOPE,
        auditedAtMs,
    });
    return result;
}
