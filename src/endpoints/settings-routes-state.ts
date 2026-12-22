import { parseByteSize } from '../byte-size.ts';
import type { Request } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { UserDirectoryList } from '../user-types.ts';

import { getConfigValue } from '../util.ts';
import { getDefaultTemplateFile } from './content-manager.ts';
import { canonicalSqliteManager } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { ensureCanonicalSettingsDocument, getCanonicalSettingsDocument, upsertCanonicalSettingsDocument } from './settings-store.ts';
import { publishWorkspaceEvent, getRequestSourceTabId } from './workspace-events.ts';
import { getCanonicalWorldInfoReadState } from './worldinfo-routes.ts';
import { listCanonicalWorldInfoBooks } from './world-info-store.ts';

export const ENABLE_ACCOUNTS = !!getConfigValue('enableUserAccounts', false, 'boolean');
export const ENABLE_REQUEST_COMPRESSION = !!getConfigValue('performance.requestCompression.enabled', false, 'boolean');
export const REQUEST_COMPRESSION_MIN = parseByteSize(getConfigValue('performance.requestCompression.minPayloadSize', '256kb'));
export const REQUEST_COMPRESSION_MAX = parseByteSize(getConfigValue('performance.requestCompression.maxPayloadSize', '8mb'));
export const REQUEST_COMPRESSION_TIMEOUT = Number(getConfigValue('performance.requestCompression.timeout', 3000, 'number'));

export function getRequestHandle(request: Request) {
    // Legacy callers may pass a bare handle instead of the authenticated profile.
    const user = request.user as typeof request.user & { handle?: string };
    return user?.profile?.handle ?? user?.handle ?? 'default-user';
}

/**
 * Lists world book names from canonical storage. World books are no longer
 * file-backed at runtime, so the worlds/ directory scan cannot see books that
 * were created without a file projection. Fail-closed to an empty list when
 * the canonical slice is unavailable, matching the worldinfo endpoints.
 * @param {import('express').Request} request Express request
 * @returns {Promise<string[]>} World book names
 */
export async function listCanonicalWorldNamesOrEmpty(request: Request) {
    try {
        const readState = await getCanonicalWorldInfoReadState(request);
        if (!readState.ok) {
            return [];
        }
        // The legacy JS read-state contract supplies db when ok is true.
        return listCanonicalWorldInfoBooks(readState.db as DatabaseSync).map(book => book.name);
    } catch {
        return [];
    }
}

function canReadCanonicalFeatureFlags() {
    if (globalThis.COMMAND_LINE_ARGS != null) {
        return true;
    }
    return Object.keys(process.env).some(key => key.startsWith('EMBERDESK_FEATURES_STORAGE_CANONICALSQLITE_'));
}

type SettingsSliceGate = { phase: 'reads' | 'writes' };

async function openSettingsSliceGate(request: Request, { phase }: SettingsSliceGate) {
    if (!canReadCanonicalFeatureFlags()) {
        return { ok: false as const, reason: 'canonical_flags_unavailable' };
    }

    const settingsSlice = getCanonicalStorageSlice('settings');
    const featureFlags = settingsSlice.getFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false as const, reason: 'canonical_storage_disabled', featureFlags };
    }
    await ensureCanonicalSliceBackend('settings', request.user.directories, getRequestHandle(request));
    const handle = getRequestHandle(request);
    if (phase === 'writes' && !featureFlags.writes) {
        return { ok: false as const, reason: 'canonical_writes_disabled', featureFlags };
    }
    if (!featureFlags.reads) {
        // Writes require the same audit gate as reads.
        return { ok: false as const, reason: 'canonical_reads_disabled', featureFlags };
    }

    const opened = openMigratedSettingsDatabase(request, handle, featureFlags);
    if (!opened.ok) return opened;
    const { db, migrationStatus } = opened;

    const auditStatus = getPersistedCanonicalAuditStatus(db, { scope: settingsSlice.auditScope });
    if (auditStatus.blocking) {
        if (phase === 'writes') {
            return { ok: false as const, reason: auditStatus.reason ?? 'settings_audit_blocked', featureFlags, auditStatus, db, handle };
        }
        return { ok: false as const, reason: auditStatus.reason ?? 'settings_audit_blocked', featureFlags, auditStatus };
    }

    const rollback = settingsSlice.getRollbackBlockers({
        db,
        featureFlags,
        phase,
        persistedAuditStatus: auditStatus,
    });
    if (!rollback.ok) {
        const reason = phase === 'reads'
            ? rollback.blockers[0]?.code ?? auditStatus.reason ?? 'settings_slice_blocked'
            : rollback.blockers[0]?.code ?? 'settings_write_blocked';
        if (phase === 'reads') {
            return { ok: false as const, reason, featureFlags, auditStatus, rollback };
        }
        return {
            ok: false as const,
            reason,
            featureFlags,
            auditStatus,
            rollback,
            db,
            handle,
        };
    }

    const ensured = ensureCanonicalSettingsDocument(db, {
        userId: handle,
        userRoot: request.user.directories.root,
        defaults: getDefaultTemplateFile('settings-defaults.json') ?? {},
    });
    if (!ensured.ok || !ensured.document) {
        return { ok: false as const, reason: ensured.reason ?? 'settings_document_missing', featureFlags, auditStatus, db, handle };
    }
    return {
        ok: true as const,
        db,
        handle,
        featureFlags,
        migrationStatus,
        auditStatus,
        document: ensured.document,
        sliceKey: settingsSlice.key,
    };
}

export async function getCanonicalSettingsReadState(request: Request) {
    return openSettingsSliceGate(request, { phase: 'reads' });
}

export async function getCanonicalSettingsWriteState(request: Request) {
    const gate = await openSettingsSliceGate(request, { phase: 'writes' });
    if (!gate.ok) {
        return gate;
    }
    return {
        ok: true as const,
        db: gate.db,
        handle: gate.handle,
        featureFlags: gate.featureFlags,
        migrationStatus: gate.migrationStatus,
        auditStatus: gate.auditStatus,
        sliceKey: gate.sliceKey,
    };
}

/**
 * Ensure the canonical settings document exists for a user, seeding it from
 * legacy settings or the bundled defaults when absent. Flag-gated only on canonical
 * storage itself — independent of shadow import and audit state, so it can
 * run at user-creation time before any canonical document exists.
 * @param {object} directories User directories
 * @param {string} handle User handle
 * @returns {Promise<object>} { ok: true, created } or a failure reason
 */
export async function ensureCanonicalSettingsForUser(directories: UserDirectoryList, handle: string) {
    if (!canReadCanonicalFeatureFlags()) {
        return { ok: false, reason: 'canonical_flags_unavailable' };
    }
    const settingsSlice = getCanonicalStorageSlice('settings');
    const featureFlags = settingsSlice.getFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false, reason: 'canonical_storage_disabled' };
    }
    const db = canonicalSqliteManager.open({
        handle,
        directories,
        featureFlags: { enabled: true, strict: !!featureFlags.strict },
    });
    if (!db) {
        return { ok: false, reason: 'canonical_storage_unavailable' };
    }
    const migrationStatus = runCanonicalMigrations(db, { strict: !!featureFlags.strict });
    if (!migrationStatus.ok) {
        return { ok: false, reason: 'migration_blocked', migrationStatus };
    }
    return ensureCanonicalSettingsDocument(db, {
        userId: handle,
        userRoot: directories.root,
        defaults: getDefaultTemplateFile('settings-defaults.json') ?? {},
    });
}

/**
 * Resets the canonical settings document to the bundled defaults template.
 * Creates the document (rev 1) when missing; keeps settings_snapshots intact.
 * No file projection is written.
 * @param {import('express').Request} request Express request
 * @returns {Promise<object>} { ok: true, revision } or a write-state failure
 */
export async function resetCanonicalSettings(request: Request) {
    const writeState = await getCanonicalSettingsWriteState(request);
    if (!writeState.ok) {
        return writeState;
    }
    const defaults = getDefaultTemplateFile('settings-defaults.json');
    if (!defaults || typeof defaults !== 'object' || Array.isArray(defaults)) {
        return { ok: false, reason: 'settings_defaults_unavailable' };
    }
    const current = getCanonicalSettingsDocument(writeState.db, { userId: writeState.handle });
    const saved = upsertCanonicalSettingsDocument(writeState.db, {
        userId: writeState.handle,
        payload: defaults,
        expectedRevision: current ? current.revision : 0,
    });
    if (!saved.ok) {
        return { ok: false, reason: 'settings_revision_conflict', currentRevision: saved.currentRevision };
    }
    publishWorkspaceEvent(writeState.handle, {
        type: 'settings.updated',
        revision: saved.revision,
        domains: saved.changedDomains,
        domainRevisions: saved.domainRevisions as Record<string, number> | undefined,
        sourceTabId: getRequestSourceTabId(request),
    });
    return { ok: true, revision: saved.revision };
}

export function extractSettingsRevision(body: unknown) {
    if (body == null || typeof body !== 'object') {
        return null;
    }
    // Protocol field only. Do not treat a document field named "revision" as authority.
    if (Object.prototype.hasOwnProperty.call(body, 'settings_revision')) {
        return Reflect.get(body, 'settings_revision');
    }
    return null;
}

export function stripSettingsRevisionFields(body: unknown) {
    if (body == null || typeof body !== 'object' || Array.isArray(body)) {
        return body;
    }
    const clone: Record<string, unknown> = { ...body };
    delete clone.settings_revision;
    return clone;
}

function openMigratedSettingsDatabase(
    request: Request,
    handle: ReturnType<typeof getRequestHandle>,
    featureFlags: ReturnType<ReturnType<typeof getCanonicalStorageSlice>['getFeatureFlags']>,
) {
    const db = canonicalSqliteManager.open({
        handle,
        directories: request.user.directories,
        featureFlags: {
            enabled: true,
            strict: !!featureFlags.strict,
        },
    });
    if (!db) {
        return { ok: false as const, reason: 'canonical_storage_unavailable', featureFlags };
    }

    const migrationStatus = runCanonicalMigrations(db, {
        strict: !!featureFlags.strict,
    });
    if (!migrationStatus.ok) {
        return { ok: false as const, reason: 'migration_blocked', featureFlags, migrationStatus };
    }

    return { ok: true as const, db, migrationStatus };
}
