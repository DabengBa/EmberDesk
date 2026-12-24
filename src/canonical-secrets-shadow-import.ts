import crypto from 'node:crypto';
import fs from 'node:fs';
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
    getCanonicalSecrets,
    getSecretMigrationMarker,
    hashCanonicalSecretValue,
    listOpenSecretProjectionRepairs,
    replaceCanonicalSecretRecords,
} from './endpoints/canonical-secrets-store.ts';
import { uuidv4 } from './util.ts';
import { toSafeString } from './object-utils.ts';

export const CANONICAL_SECRETS_AUDIT_SCOPE = 'secrets';
const CANONICAL_SECRETS_FILE = 'secrets.json';
const MIGRATED_KEY = '_migrated';

type SecretDirectories = { root: string; storage?: string };
type SecretRecord = { id: string; value: string; label: string; active: boolean; createdAtMs: number; updatedAtMs: number };
type SecretRecords = Record<string, SecretRecord[]>;
type MigrationStatus = ReturnType<typeof runCanonicalMigrations>;
type ImportEntry = { key?: string; status: string; errorClass?: string };
type AuditEntry = { key: string | null; status: string; drift_types: string[]; details: { suppressed?: boolean; [key: string]: unknown }; audited_at_ms: number };
type ImportOptions = { handle: string; directories: SecretDirectories; featureFlags: { enabled?: boolean; shadowImport?: boolean; strict?: boolean; reads?: boolean } | null | undefined; manager: { open(options: { handle: string; directories: SecretDirectories; featureFlags: { enabled: boolean; strict: boolean } }): DatabaseSync | null }; nowMs?: number };
type AuditOptions = { handle: string; directories: SecretDirectories; db: DatabaseSync; auditedAtMs?: number; projection?: string };

function getSecretsFilePath(directories: SecretDirectories) {
    return path.join(directories.root, CANONICAL_SECRETS_FILE);
}

function readSecretsFile(directories: SecretDirectories): { exists: boolean; payload: Record<string, unknown>; raw: string | null; error: unknown } {
    const filePath = getSecretsFilePath(directories);
    if (!fs.existsSync(filePath)) {
        return { exists: false, payload: {}, raw: null, error: null };
    }
    try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const payload = JSON.parse(raw);
        if (payload == null || typeof payload !== 'object' || Array.isArray(payload)) {
            return { exists: true, payload: {}, raw, error: new Error('secrets.json root must be an object') };
        }
        return { exists: true, payload, raw, error: null };
    } catch (error) {
        return { exists: true, payload: {}, raw: null, error };
    }
}

function normalizeSecretArray(value: unknown[], key: string, nowMs: number, registerRecordId: (id: string) => string) {
    const records = value
        .filter((record): record is { value: string; id?: unknown; label?: unknown; active?: unknown } =>
            !!record && typeof record === 'object' && typeof (record as { value?: unknown }).value === 'string')
        .map((record, index) => ({
            id: registerRecordId(typeof record.id === 'string' && record.id ? record.id : uuidv4()),
            value: record.value,
            label: typeof record.label === 'string' ? record.label : key,
            active: Boolean(record.active),
            createdAtMs: nowMs + index,
            updatedAtMs: nowMs + index,
        }));
    if (records.length > 0 && !records.some(record => record.active)) {
        records[0].active = true;
    }
    if (records.length > 0) {
        let activeSeen = false;
        for (const record of records) {
            if (record.active && activeSeen) {
                record.active = false;
            }
            activeSeen ||= record.active;
        }
        return records;
    }
    return null;
}

function normalizeSecretRecords(payload: Record<string, unknown>, nowMs: number, existingByKey: Record<string, { id: string; value: string; active: boolean; createdAtMs?: number }[]> = {}) {
    const recordsByKey: SecretRecords = {};
    const seenRecordIds = new Set<string>();

    const registerRecordId = (id: string) => {
        if (seenRecordIds.has(id)) {
            const error = new Error('Secret record IDs must be unique.');
            error.name = 'DuplicateSecretRecordIdError';
            throw error;
        }
        seenRecordIds.add(id);
        return id;
    };

    for (const [key, value] of Object.entries(payload)) {
        if (key === MIGRATED_KEY) {
            continue;
        }
        if (Array.isArray(value)) {
            const records = normalizeSecretArray(value, key, nowMs, registerRecordId);
            if (records) recordsByKey[key] = records;
            continue;
        }
        if (typeof value === 'string' && value.trim()) {
            const existing = (existingByKey[key] ?? [])
                .find(record => record.active && record.value === value);
            recordsByKey[key] = [{
                id: registerRecordId(existing?.id ?? uuidv4()),
                value,
                label: key,
                active: true,
                createdAtMs: existing?.createdAtMs ?? nowMs,
                updatedAtMs: nowMs,
            }];
        }
    }
    return recordsByKey;
}

function getSnapshotHash(recordsByKey: SecretRecords) {
    const canonical = Object.keys(recordsByKey).sort().map(key => ({
        key,
        records: recordsByKey[key].map(record => ({
            id: record.id,
            label: record.label,
            active: record.active,
            valueHash: hashCanonicalSecretValue(record.value),
        })),
    }));
    return hashCanonicalSecretValue(JSON.stringify(canonical));
}

function summarizeImport({ handle, entries, reason = null, migrationStatus = null, skipped = false }: { handle: string; entries: ImportEntry[]; reason?: string | null; migrationStatus?: MigrationStatus | null; skipped?: boolean }) {
    const importedCount = entries.filter(entry => entry.status === 'imported').length;
    const updatedCount = entries.filter(entry => entry.status === 'updated').length;
    const unchangedCount = entries.filter(entry => entry.status === 'unchanged').length;
    const failedCount = entries.filter(entry => entry.status === 'error').length;
    return {
        ok: skipped || (reason == null && failedCount === 0 && migrationStatus?.ok !== false),
        handle,
        skipped,
        reason,
        importedCount,
        updatedCount,
        unchangedCount,
        failedCount,
        migrationStatus,
        entries,
    };
}

function keysFromRecords(recordsByKey: SecretRecords) {
    return Object.keys(recordsByKey).sort();
}

export function runCanonicalSecretsShadowImport({
    handle,
    directories,
    featureFlags,
    manager,
    nowMs = Date.now(),
}: ImportOptions = {} as ImportOptions) {
    if (!featureFlags?.enabled) {
        return summarizeImport({ handle, skipped: true, reason: 'canonical_storage_disabled', entries: [] });
    }
    if (!featureFlags?.shadowImport) {
        return summarizeImport({ handle, skipped: true, reason: 'shadow_import_disabled', entries: [] });
    }

    const db = manager.open({
        handle,
        directories,
        featureFlags: { enabled: true, strict: !!featureFlags.strict },
    });
    if (!db) {
        return summarizeImport({ handle, reason: 'canonical_storage_unavailable', entries: [] });
    }
    const migrationStatus = runCanonicalMigrations(db, {
        strict: !!featureFlags.strict,
        nowMs,
    });
    if (!migrationStatus.ok) {
        return summarizeImport({ handle, reason: 'migration_blocked', entries: [], migrationStatus });
    }

    const file = readSecretsFile(directories);
    const recordFileImport = () => {
        if (file.exists && !file.error && file.raw != null) {
            recordImportLedgerEntry(db, {
                sliceKey: 'secrets',
                sourcePath: CANONICAL_SECRETS_FILE,
                contentHash: crypto.createHash('sha256').update(file.raw).digest('hex'),
                origin: 'import',
                nowMs,
            });
        }
    };
    if (file.error) {
        return summarizeImport({
            handle,
            migrationStatus,
            entries: [{ status: 'error', errorClass: (file.error as { name?: string }).name || 'Error' }],
        });
    }

    const existingByKey = getCanonicalSecrets(db);
    let recordsByKey;
    try {
        recordsByKey = normalizeSecretRecords(file.payload, nowMs, existingByKey);
    } catch (error) {
        return summarizeImport({
            handle,
            reason: 'invalid_secret_record_ids',
            migrationStatus,
            entries: [{ status: 'error', errorClass: (error as { name?: string }).name || 'Error' }],
        });
    }
    const snapshotHash = getSnapshotHash(recordsByKey);
    const marker = getSecretMigrationMarker(db);
    const entries: ImportEntry[] = [];

    if (featureFlags.reads && marker) {
        recordFileImport();
        for (const key of keysFromRecords(recordsByKey)) {
            entries.push({ key, status: 'unchanged' });
        }
        return summarizeImport({ handle, entries, migrationStatus });
    }

    const changed = !marker || marker.sourceHash !== snapshotHash;
    if (changed) {
        replaceCanonicalSecretRecords(db, {
            recordsByKey,
            sourceHash: snapshotHash,
            nowMs,
        });
    }
    recordFileImport();
    for (const key of keysFromRecords(recordsByKey)) {
        entries.push({
            key,
            status: changed && !marker ? 'imported' : changed ? 'updated' : 'unchanged',
        });
    }
    return summarizeImport({ handle, entries, migrationStatus });
}

function buildAuditEntry({ key, status, driftTypes, details, auditedAtMs }: { key: string | null; status: string; driftTypes: string[]; details: AuditEntry['details']; auditedAtMs: number }): AuditEntry {
    return {
        key,
        status,
        drift_types: driftTypes,
        details,
        audited_at_ms: auditedAtMs,
    };
}

export function auditCanonicalSecretsShadowImport({
    handle,
    directories,
    db,
    auditedAtMs = Date.now(),
    projection = 'sync',
}: AuditOptions = {} as AuditOptions) {
    const migrationStatus = getCanonicalMigrationStatus(db);
    if (!migrationStatus.ok || migrationStatus.currentVersion !== migrationStatus.targetVersion) {
        return {
            ok: false,
            handle,
            blocking: true,
            hasDrift: false,
            reason: migrationStatus.ok ? 'migration_not_applied' : 'migration_blocked',
            migrationStatus,
            entries: [],
        };
    }
    try {
        db.prepare('SELECT 1 FROM secret_records LIMIT 1').get();
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: secret_records')) {
            return {
                ok: false,
                handle,
                blocking: true,
                hasDrift: false,
                reason: 'migration_not_applied',
                migrationStatus,
                entries: [],
            };
        }
        throw error;
    }

    const file = readSecretsFile(directories);
    const entries: AuditEntry[] = [];
    const importClassification = file.exists && !file.error && file.raw != null
        ? classifyImportCandidate(db, {
            sliceKey: 'secrets',
            sourcePath: CANONICAL_SECRETS_FILE,
            contentHash: crypto.createHash('sha256').update(file.raw).digest('hex'),
        })
        : null;
    const suppressFileSide = projection === 'off';
    if (file.error) {
        entries.push(buildAuditEntry({
            key: null,
            status: 'error',
            driftTypes: ['invalid_json'],
            details: suppressFileSide
                ? { errorClass: (file.error as { name?: string }).name || 'Error', projection_mode: 'off', suppressed: true }
                : { errorClass: (file.error as { name?: string }).name || 'Error' },
            auditedAtMs,
        }));
    } else {
        const actual = getCanonicalSecrets(db);
        let expected = null;
        try {
            expected = normalizeSecretRecords(file.payload, auditedAtMs, actual);
        } catch (error) {
            entries.push(buildAuditEntry({
                key: null,
                status: 'error',
                driftTypes: ['invalid_secret_record_ids'],
                details: suppressFileSide
                    ? { errorClass: (error as { name?: string }).name || 'Error', projection_mode: 'off', suppressed: true }
                    : { errorClass: (error as { name?: string }).name || 'Error' },
                auditedAtMs,
            }));
        }

        if (expected) {
            const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
            for (const key of Array.from(keys).sort()) {
                const expectedRecords = expected[key] ?? [];
                const actualRecords = actual[key] ?? [];
                const expectedComparable = expectedRecords.map(record => ({
                    id: record.id,
                    label: record.label,
                    active: record.active,
                    valueHash: hashCanonicalSecretValue(record.value),
                }));
                const actualComparable = actualRecords.map(record => ({
                    id: record.id,
                    label: record.label,
                    active: record.active,
                    valueHash: hashCanonicalSecretValue(record.value),
                }));
                if (JSON.stringify(expectedComparable) === JSON.stringify(actualComparable)) {
                    entries.push(buildAuditEntry({
                        key,
                        status: 'clean',
                        driftTypes: [],
                        details: {},
                        auditedAtMs,
                    }));
                    continue;
                }
                const driftTypes = [];
                if (expectedRecords.length === 0) {
                    driftTypes.push('missing_projection_records');
                } else if (actualRecords.length === 0) {
                    driftTypes.push('missing_db_records');
                } else {
                    if (expectedComparable.some((record, index) => record.id !== actualComparable[index]?.id)) {
                        driftTypes.push('record_id_mismatch');
                    }
                    if (expectedComparable.some((record, index) => record.label !== actualComparable[index]?.label)) {
                        driftTypes.push('label_mismatch');
                    }
                    if (expectedComparable.some((record, index) => record.active !== actualComparable[index]?.active)) {
                        driftTypes.push('active_state_mismatch');
                    }
                    if (expectedComparable.some((record, index) => record.valueHash !== actualComparable[index]?.valueHash)) {
                        driftTypes.push('value_hash_mismatch');
                    }
                }
                entries.push(buildAuditEntry({
                    key,
                    status: 'drift',
                    driftTypes,
                    details: {
                        expectedRecordCount: expectedRecords.length,
                        actualRecordCount: actualRecords.length,
                        import_classification: importClassification,
                        ...(suppressFileSide ? { projection_mode: 'off', suppressed: true } : {}),
                    },
                    auditedAtMs,
                }));
            }
        }
    }

    for (const repair of listOpenSecretProjectionRepairs(db)) {
        entries.push(buildAuditEntry({
            key: repair.key,
            status: 'drift',
            driftTypes: ['open_secret_projection_repair'],
            details: {
                repairKey: repair.repairKey,
                operation: repair.operation,
                errorClass: repair.errorClass,
            },
            auditedAtMs,
        }));
    }

    const blocking = entries.some(entry =>
        (entry.status === 'drift' || entry.status === 'error')
        && !(suppressFileSide && entry.details?.suppressed));
    const result = {
        ok: !blocking,
        handle,
        blocking,
        hasDrift: blocking,
        reason: resolveAuditDriftReason(blocking, entries),
        migrationStatus,
        entries,
    };
    persistCanonicalAuditStatus(db, result, {
        scope: CANONICAL_SECRETS_AUDIT_SCOPE,
        auditedAtMs,
    });
    return result;
}

export function getCanonicalSecretsProjection(db: DatabaseSync) {
    const secrets = getCanonicalSecrets(db);
    secrets[MIGRATED_KEY] = [];
    return secrets;
}
