import crypto from 'node:crypto';
import { migrationAuditFailure } from './canonical-settings-shadow-import-audit.ts';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { classifyImportCandidate, resolveAuditDriftReason } from './canonical-import-ledger.ts';
import { getCanonicalMigrationStatus, runCanonicalMigrations } from './canonical-sqlite-migrations.ts';
import { persistCanonicalAuditStatusInTransaction } from './canonical-sqlite-shadow-import.ts';
import { withCanonicalTransaction } from './canonical-sqlite.ts';
import { WORLD_PROJECTION_INTENT_PREFIX, resolveWorldProjectionPath } from './canonical-world-info-projection.ts';
import { getCanonicalWorldInfoBook, listCanonicalWorldInfoBookRows } from './endpoints/world-info-store.ts';
import { toSafeString } from './object-utils.ts';

const WORLD_INFO_AUDIT_SCOPE = 'world_info';
type Directories = { root: string; worlds: string; storage: string };
type MigrationStatus = ReturnType<typeof runCanonicalMigrations>;
type AuditEntry = { handle: string; world_name: string; world_book_id: string | null; status: string; drift_types: string[]; details: { suppressed?: boolean; expected_projection_pending?: boolean; [key: string]: unknown }; audited_at_ms: number };
type AuditOptions = { handle: string; directories: Directories; db: DatabaseSync; auditedAtMs?: number; projection?: string; importResult?: { ok: boolean; reason: string | null; failedCount: number } | null };

export function listWorldInfoJsonFiles(directories: Directories) {
    if (!directories?.worlds) {
        return [];
    }

    let files = [];
    try {
        files = fs.readdirSync(directories.worlds, { withFileTypes: true });
    } catch {
        return [];
    }

    return files
        .filter(file => file.isFile() && path.extname(file.name).toLowerCase() === '.json')
        .map(file => file.name)
        .sort((left, right) => left.localeCompare(right));
}

export function getWorldNameFromFilename(filename: string) {
    return path.parse(filename).name;
}

export function readWorldInfoProjection(directories: Directories, filename: string) {
    const filePath = path.join(directories.worlds, filename);
    const stat = fs.statSync(filePath);
    const contents = fs.readFileSync(filePath, 'utf8');
    const payload = JSON.parse(contents);
    if (!payload.entries || typeof payload.entries !== 'object' || Array.isArray(payload.entries)) {
        payload.entries = {};
    }
    return {
        name: getWorldNameFromFilename(filename),
        payload,
        sourceMtimeMs: Number(stat.mtimeMs ?? 0),
        sourceSizeBytes: Number(stat.size ?? 0),
        sourceHash: crypto.createHash('sha256').update(contents).digest('hex'),
    };
}

export function stableJson(value: unknown) {
    return JSON.stringify(value);
}

function buildAuditEntry({ handle, worldName, worldBookId = null, status, driftTypes, details, auditedAtMs }: { handle: string; worldName: string; worldBookId?: string | null; status: string; driftTypes: string[]; details: AuditEntry['details']; auditedAtMs: number }): AuditEntry {
    return {
        handle,
        world_name: worldName,
        world_book_id: worldBookId,
        status,
        drift_types: driftTypes,
        details,
        audited_at_ms: auditedAtMs,
    };
}

function buildAuditSummary({ handle, migrationStatus, entries, ignoreSuppressed = false }: { handle: string; migrationStatus: MigrationStatus; entries: AuditEntry[]; ignoreSuppressed?: boolean }) {
    // Suppressed entries (projection off) and entries explained by a pending v1
    // intent are expected state: the authority transaction committed and the
    // shared worker has not settled the file yet. Legacy rows and drift without
    // an intent stay blocking.
    const active = entries.filter(entry => !(ignoreSuppressed && entry.details?.suppressed)
        && entry.details?.expected_projection_pending !== true);
    const driftEntries = active.filter(entry => entry.status === 'drift');
    const errorEntries = active.filter(entry => entry.status === 'error');
    const blocking = driftEntries.length > 0 || errorEntries.length > 0;
    return {
        ok: !blocking,
        handle,
        hasDrift: driftEntries.length > 0,
        blocking,
        reason: resolveAuditDriftReason(blocking, entries),
        migrationStatus,
        entries,
    };
}

function listPendingWriteIntents(db: DatabaseSync) {
    const rows = db.prepare(`
        SELECT repair_key, world_book_id, world_name, details_json
        FROM world_info_projection_repairs
        WHERE resolved_at_ms IS NULL AND repair_key LIKE ?
    `).all(`${WORLD_PROJECTION_INTENT_PREFIX}%`);
    const pending = [];
    for (const row of rows) {
        let details = null;
        try {
            details = row.details_json ? JSON.parse(String(row.details_json)) : null;
        } catch {
            details = null;
        }
        pending.push({
            repairKey: String(row.repair_key),
            worldBookId: row.world_book_id == null ? null : String(row.world_book_id),
            worldName: String(row.world_name ?? ''),
            action: details?.action ?? null,
            version: details?.version ?? null,
        });
    }
    return pending;
}

export async function auditCanonicalWorldInfoShadowImport(options: AuditOptions) {
    return withCanonicalTransaction(options.db, () => auditWorldInfoInTransaction(options));
}

function auditWorldInfoInTransaction({
    handle,
    directories,
    db,
    auditedAtMs = Date.now(),
    projection = 'sync',
    importResult = null,
}: AuditOptions) {
    const migrationStatus = getCanonicalMigrationStatus(db);
    const migrationFailure = migrationAuditFailure(handle, migrationStatus);
    if (migrationFailure) return migrationFailure;

    const suppressFileSide = projection === 'off';
    const suppressDetails = suppressFileSide
        ? { projection_mode: 'off', suppressed: true }
        : {};
    const pendingIntents = listPendingWriteIntents(db);
    const pendingWriteForBook = (worldBookId: unknown) => pendingIntents.some(intent =>
        intent.version === 1
        && intent.action === 'write'
        && intent.worldBookId != null
        && intent.worldBookId === String(worldBookId));
    const pendingDeleteForName = (worldName: string) => pendingIntents.some(intent =>
        intent.version === 1
        && intent.action === 'delete'
        && intent.worldName === worldName);

    const entries: AuditEntry[] = [];
    if (importResult && !importResult.ok) {
        entries.push(buildAuditEntry({
            handle,
            worldName: '',
            status: 'error',
            driftTypes: ['shadow_import_failed'],
            details: { reason: importResult.reason, failed_count: importResult.failedCount },
            auditedAtMs,
        }));
    }
    const projectionNames = new Set();
    for (const filename of listWorldInfoJsonFiles(directories)) {
        const worldName = getWorldNameFromFilename(filename);
        projectionNames.add(worldName);
        const stored = getCanonicalWorldInfoBook(db, worldName);
        const storedRow = db.prepare('SELECT id FROM world_books WHERE name = ? AND deleted_at_ms IS NULL').get(worldName);
        try {
            const resolved = resolveWorldProjectionPath(db, directories, worldName);
            if (path.basename(resolved.target) !== filename) throw new Error('world_projection_filename_alias');
            const projection = readWorldInfoProjection(directories, filename);
            const importClassification = classifyImportCandidate(db, {
                sliceKey: 'world_info',
                sourcePath: path.relative(directories.root, path.join(directories.worlds, filename)),
                contentHash: projection.sourceHash,
            });
            if (!stored) {
                entries.push(buildAuditEntry({
                    handle,
                    worldName,
                    status: 'drift',
                    driftTypes: ['missing_db_world_info'],
                    details: {
                        import_classification: importClassification,
                        ...(pendingDeleteForName(worldName) ? { expected_projection_pending: true } : {}),
                        ...suppressDetails,
                    },
                    auditedAtMs,
                }));
                continue;
            }

            if (stableJson(stored) !== stableJson(projection.payload)) {
                entries.push(buildAuditEntry({
                    handle,
                    worldName,
                    status: 'drift',
                    driftTypes: ['payload_mismatch'],
                    details: {
                        expected_payload_json: stableJson(projection.payload),
                        actual_payload_json: stableJson(stored),
                        import_classification: importClassification,
                        ...(storedRow && pendingWriteForBook(storedRow.id) ? { expected_projection_pending: true } : {}),
                        ...suppressDetails,
                    },
                    auditedAtMs,
                }));
                continue;
            }
        } catch (error) {
            entries.push(buildAuditEntry({
                handle,
                worldName,
                status: 'error',
                driftTypes: ['audit_error'],
                details: {
                    errorMessage: toSafeString((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''),
                },
                auditedAtMs,
            }));
        }
    }

    for (const row of listCanonicalWorldInfoBookRows(db)) {
        if (row.deletedAtMs != null || projectionNames.has(row.name)) {
            continue;
        }

        entries.push(buildAuditEntry({
            handle,
            worldName: row.name,
            worldBookId: row.id,
            status: 'drift',
            driftTypes: ['missing_projection_file'],
            details: {
                ...(pendingWriteForBook(row.id) ? { expected_projection_pending: true } : {}),
                ...suppressDetails,
            },
            auditedAtMs,
        }));
    }

    // Legacy repair rows have no proven protocol/intent baseline. They are
    // never explained by an expected pending write, so surface them as drift.
    const legacyRepairs = db.prepare(`
        SELECT repair_key, world_name
        FROM world_info_projection_repairs
        WHERE resolved_at_ms IS NULL AND repair_key NOT LIKE ?
    `).all(`${WORLD_PROJECTION_INTENT_PREFIX}%`);
    for (const repair of legacyRepairs) {
        entries.push(buildAuditEntry({
            handle,
            worldName: String(repair.world_name ?? ''),
            status: 'drift',
            driftTypes: ['legacy_projection_repair_unresolved'],
            details: { repair_key: String(repair.repair_key) },
            auditedAtMs,
        }));
    }

    const result = buildAuditSummary({
        handle,
        migrationStatus,
        entries,
        ignoreSuppressed: suppressFileSide,
    });
    persistCanonicalAuditStatusInTransaction(db, result, {
        scope: WORLD_INFO_AUDIT_SCOPE,
        auditedAtMs,
    });
    return result;
}
