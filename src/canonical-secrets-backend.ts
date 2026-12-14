import crypto from 'node:crypto';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { sync as writeFileAtomicSync } from 'write-file-atomic';

import { recordImportLedgerEntry } from './canonical-import-ledger.ts';
import { canonicalSqliteManager } from './canonical-sqlite.ts';
import { runCanonicalMigrations } from './canonical-sqlite-migrations.ts';
import {
    getPersistedCanonicalAuditStatus,
    invalidateCanonicalAuditStatus,
} from './canonical-sqlite-shadow-import.ts';
import {
    auditCanonicalSecretsShadowImport,
    CANONICAL_SECRETS_AUDIT_SCOPE,
    getCanonicalSecretsProjection,
    runCanonicalSecretsShadowImport,
} from './canonical-secrets-shadow-import.ts';
import { getCanonicalStorageSlice } from './canonical-storage-slice-registry.ts';
import { decideCanonicalBackendInitAction } from './canonical-backend.ts';
import {
    listOpenSecretProjectionRepairs,
    recordSecretProjectionRepair,
} from './endpoints/canonical-secrets-store.ts';

type Directories = { root: string; storage?: string; backups?: string; handle?: string };
type InitSuccess = { ok: true; db: DatabaseSync; handle: string; featureFlags: ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>; migrationStatus: ReturnType<typeof runCanonicalMigrations>; auditResult: unknown; importResult?: unknown };
type InitFailure = { ok: false; reason: string; featureFlags: InitSuccess['featureFlags']; migrationStatus?: InitSuccess['migrationStatus'] };
type SecretImportOptions = NonNullable<Parameters<typeof runCanonicalSecretsShadowImport>[0]>;
type SecretAuditOptions = NonNullable<Parameters<typeof auditCanonicalSecretsShadowImport>[0]>;
type AuditInvalidationOptions = Parameters<typeof invalidateCanonicalAuditStatus>[1];

const runSecretsImport = (
    handle: string,
    directories: Directories,
    featureFlags: InitSuccess['featureFlags'],
) => runCanonicalSecretsShadowImport({
    handle,
    directories: directories as SecretImportOptions['directories'],
    featureFlags,
    manager: canonicalSqliteManager as SecretImportOptions['manager'],
});

const auditSecrets = (
    handle: string,
    directories: Directories,
    db: DatabaseSync,
    projection: string,
) => auditCanonicalSecretsShadowImport({
    handle,
    directories: directories as SecretAuditOptions['directories'],
    db,
    projection,
});

const invalidateAudit = (
    db: DatabaseSync,
    scope: string,
    handle: string,
    reason: string,
    source: string,
    auditedAtMs?: number,
) => invalidateCanonicalAuditStatus(db, {
    scope,
    handle,
    reason,
    source,
    auditedAtMs,
} as AuditInvalidationOptions);
const initializedBackends = new Map<string, InitSuccess>();

function getHandle(directories: Directories) {
    return directories?.handle ?? path.basename(path.resolve(directories?.root ?? 'default-user'));
}

function openSecretsCanonicalDb(directories: Directories, featureFlags: { strict?: boolean }) {
    const handle = getHandle(directories);
    const db = canonicalSqliteManager.open({
        handle,
        directories,
        featureFlags: {
            enabled: true,
            strict: !!featureFlags.strict,
        },
    });
    return { handle, db };
}

function getSecretsRollbackState(db: DatabaseSync, featureFlags: Parameters<ReturnType<typeof getCanonicalStorageSlice>['getRollbackBlockers']>[0]['featureFlags'], phase: 'reads' | 'writes') {
    const slice = getCanonicalStorageSlice('secrets');
    const auditStatus = getPersistedCanonicalAuditStatus(db, {
        scope: CANONICAL_SECRETS_AUDIT_SCOPE,
    });
    const blockers = slice.getRollbackBlockers({
        db,
        featureFlags,
        phase,
        persistedAuditStatus: auditStatus,
    });
    return { blockers, auditStatus };
}

/**
 * Secrets keeps its own synchronous initializer (SecretManager callers are
 * synchronous), but follows the same audit-driven rules as the generic
 * initializer: a completed clean audit is trusted, file-side stale marks heal
 * via re-import, projection marks re-audit only, and real drift stays blocking.
 */
function initializeCanonicalSecrets(directories: Directories): InitSuccess | InitFailure {
    const featureFlags = getCanonicalStorageSlice('secrets').getFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false, reason: 'canonical_storage_disabled', featureFlags };
    }

    const stateKey = path.resolve(directories.root);
    const initialized = initializedBackends.get(stateKey);
    if (initialized) {
        const persistedAudit = getPersistedCanonicalAuditStatus(initialized.db, {
            scope: CANONICAL_SECRETS_AUDIT_SCOPE,
        });
        if (decideCanonicalBackendInitAction(persistedAudit) === 'skip') {
            return {
                ...initialized,
                featureFlags,
            };
        }
        initializedBackends.delete(stateKey);
    }

    const { handle, db } = openSecretsCanonicalDb(directories, featureFlags);
    if (!db) {
        return { ok: false, reason: 'canonical_storage_unavailable', featureFlags };
    }

    const migrationStatus = runCanonicalMigrations(db, {
        strict: !!featureFlags.strict,
    });
    if (!migrationStatus.ok) {
        return {
            ok: false,
            reason: 'migration_blocked',
            featureFlags,
            migrationStatus,
        };
    }

    const persistedAudit = getPersistedCanonicalAuditStatus(db, {
        scope: CANONICAL_SECRETS_AUDIT_SCOPE,
    });
    let action = decideCanonicalBackendInitAction(persistedAudit);
    if (action === 'import' && featureFlags.shadowImport === false) {
        // Without shadow import the file side cannot heal drift — audit only.
        action = 'audit';
    }
    if (action === 'skip') {
        const state = {
            ok: true as const,
            db,
            handle,
            featureFlags,
            migrationStatus,
            auditResult: persistedAudit,
        };
        initializedBackends.set(stateKey, state);
        return state;
    }

    const importResult = action === 'import'
        ? runSecretsImport(handle, directories, featureFlags)
        : null;
    const auditResult = auditSecrets(handle, directories, db, getCanonicalSecretsProjectionMode());
    const state = {
        ok: true as const,
        db,
        handle,
        featureFlags,
        migrationStatus,
        importResult,
        auditResult,
    };
    initializedBackends.set(stateKey, state);
    return state;
}

export function getCanonicalSecretsProjectionMode() {
    return getCanonicalStorageSlice('secrets').getProjectionMode();
}

export const initializeCanonicalSecretsForDirectories = initializeCanonicalSecrets;

export function getCanonicalSecretsReadBackend(directories: Directories) {
    const state = initializeCanonicalSecrets(directories);
    if (!state.ok) {
        // Frozen or sqlite-less environments cannot run canonical secrets at
        // all — the secrets file remains the only persistence surface there.
        // A migration-blocked (enabled but broken) slice must fail closed:
        // falling back to the file would silently resurrect drifted secrets.
        if (state.reason === 'canonical_storage_disabled' || state.reason === 'canonical_storage_unavailable') {
            return null;
        }
        throw new Error(`Canonical secrets reads blocked: ${state.reason ?? 'canonical_storage_unavailable'}`);
    }

    const openRepairs = listOpenSecretProjectionRepairs(state.db);
    if (openRepairs.length > 0) {
        // A failed projection must not make the compatibility file authoritative again.
        return state;
    }

    const { blockers, auditStatus } = getSecretsRollbackState(state.db, state.featureFlags, 'reads');
    if (!blockers.ok) {
        throw new Error(`Canonical secrets reads blocked: ${blockers.blockers[0]?.code ?? auditStatus.reason ?? 'secrets_slice_blocked'}`);
    }
    return state;
}

export function getCanonicalSecretsWriteBackend(directories: Directories) {
    const featureFlags = getCanonicalStorageSlice('secrets').getFeatureFlags();
    if (!featureFlags.enabled || !featureFlags.writes) {
        return null;
    }

    const state = initializeCanonicalSecrets(directories);
    if (!state.ok) {
        throw new Error(`Canonical secrets writes blocked: ${state.reason}`);
    }

    const { blockers } = getSecretsRollbackState(state.db, state.featureFlags, 'writes');
    if (!blockers.ok) {
        throw new Error(`Canonical secrets writes blocked: ${blockers.blockers[0]?.code ?? 'unknown'}`);
    }
    return state;
}

export function projectCanonicalSecretsFile(directories: Directories, db: DatabaseSync, { nowMs = Date.now() } = {}) {
    const filePath = path.join(directories.root, 'secrets.json');
    if (getCanonicalSecretsProjectionMode() === 'off') {
        return filePath;
    }
    const contents = JSON.stringify(getCanonicalSecretsProjection(db), null, 4);
    writeFileAtomicSync(filePath, contents, 'utf8');
    recordImportLedgerEntry(db, {
        sliceKey: 'secrets',
        sourcePath: 'secrets.json',
        contentHash: crypto.createHash('sha256').update(contents).digest('hex'),
        origin: 'projection',
        nowMs,
    });
    return filePath;
}

export function recordCanonicalSecretsProjectionFailure({
    directories,
    db,
    key,
    recordId = null,
    operation,
    error,
    nowMs = Date.now(),
}: { directories: Directories; db: DatabaseSync; key?: string; recordId?: string | null; operation?: string; error?: { name?: string } | null; nowMs?: number } = {} as { directories: Directories; db: DatabaseSync }) {
    const repairKey = `secrets:${String(key ?? '')}:${String(recordId ?? 'active')}:${String(operation ?? 'unknown')}`;
    recordSecretProjectionRepair(db, {
        repairKey,
        key,
        recordId,
        operation,
        errorClass: String(error?.name ?? 'Error'),
        nowMs,
    });
    invalidateAudit(
        db,
        CANONICAL_SECRETS_AUDIT_SCOPE,
        getHandle(directories),
        'audit_stale_after_secret_projection_failure',
        `secrets:${operation ?? 'unknown'}`,
        nowMs,
    );
    return repairKey;
}

export function invalidateCanonicalSecretsAfterFileWrite(directories: Directories, operation: string) {
    const featureFlags = getCanonicalStorageSlice('secrets').getAuditTrackingFeatureFlags();
    if (!featureFlags.enabled) {
        return;
    }
    const { handle, db } = openSecretsCanonicalDb(directories, featureFlags);
    if (!db) {
        return;
    }
    const migrationStatus = runCanonicalMigrations(db, {
        strict: !!featureFlags.strict,
    });
    if (!migrationStatus.ok) {
        return;
    }
    invalidateAudit(
        db,
        CANONICAL_SECRETS_AUDIT_SCOPE,
        handle,
        'audit_stale_after_secret_file_write',
        `secrets:${operation}`,
    );
}
