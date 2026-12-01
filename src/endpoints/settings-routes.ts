import express from 'express';
import bytes from 'bytes';
import type { Request } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { UserDirectoryList } from '../user-types.ts';

import { getConfigValue, tryParse } from '../util.ts';
import { getFileNameValidationFunction } from '../middleware/validateFileName.ts';
import { getDefaultTemplateFile } from './content-manager.ts';
import { getCanonicalPresetsReadState } from './presets.ts';
import { getCanonicalWorldInfoReadState } from './worldinfo-routes.ts';
import { listCanonicalWorldInfoBooks } from './world-info-store.ts';
import { canonicalSqliteManager, withCanonicalTransaction } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import {
    createSettingsSnapshot,
    ensureCanonicalSettingsDocument,
    getCanonicalSettingsDocument,
    getCanonicalSettingsDomains,
    getSettingsSnapshot,
    isSettingsDomainName,
    listSettingsSnapshots,
    restoreSettingsSnapshot,
    stripRetiredSettingsPassword,
    upsertCanonicalSettingsDocument,
    upsertCanonicalSettingsDomain,
    mutateCharacterMediaAuthorizationInTransaction,

} from './settings-store.ts';
import { getRequestSourceTabId, publishWorkspaceEvent } from './workspace-events.ts';


const ENABLE_ACCOUNTS = !!getConfigValue('enableUserAccounts', false, 'boolean');
const ENABLE_REQUEST_COMPRESSION = !!getConfigValue('performance.requestCompression.enabled', false, 'boolean');
const REQUEST_COMPRESSION_MIN = bytes.parse(getConfigValue('performance.requestCompression.minPayloadSize', '256kb'));
const REQUEST_COMPRESSION_MAX = bytes.parse(getConfigValue('performance.requestCompression.maxPayloadSize', '8mb'));
const REQUEST_COMPRESSION_TIMEOUT = Number(getConfigValue('performance.requestCompression.timeout', 3000, 'number'));

function getRequestHandle(request: Request) {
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
async function listCanonicalWorldNamesOrEmpty(request: Request) {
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

async function getCanonicalSettingsReadState(request: Request) {
    if (!canReadCanonicalFeatureFlags()) {
        return { ok: false as const, reason: 'canonical_flags_unavailable' };
    }

    const settingsSlice = getCanonicalStorageSlice('settings');
    const featureFlags = settingsSlice.getFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false as const, reason: 'canonical_storage_disabled', featureFlags };
    }
    // Populate the shadow import and persisted audit before consulting them.
    await ensureCanonicalSliceBackend('settings', request.user.directories, getRequestHandle(request));
    if (!featureFlags.reads) {
        return { ok: false as const, reason: 'canonical_reads_disabled', featureFlags };
    }

    const handle = getRequestHandle(request);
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

    const auditStatus = getPersistedCanonicalAuditStatus(db, { scope: settingsSlice.auditScope });
    if (auditStatus.blocking) {
        return { ok: false as const, reason: auditStatus.reason ?? 'settings_audit_blocked', featureFlags, auditStatus };
    }

    const rollback = settingsSlice.getRollbackBlockers({
        db,
        featureFlags,
        phase: 'reads',
        persistedAuditStatus: auditStatus,
    });
    if (!rollback.ok) {
        const reason = rollback.blockers[0]?.code ?? auditStatus.reason ?? 'settings_slice_blocked';
        return { ok: false as const, reason, featureFlags, auditStatus, rollback };
    }

    const ensured = ensureCanonicalSettingsDocument(db, {
        userId: handle,
        userRoot: request.user.directories.root,
        defaults: getDefaultTemplateFile('settings-defaults.json') ?? {},
    });
    if (!ensured.ok || !ensured.document) {
        return { ok: false as const, reason: ensured.reason ?? 'settings_document_missing', featureFlags, auditStatus, db, handle };
    }
    const document = ensured.document;

    return {
        ok: true as const,
        db,
        handle,
        featureFlags,
        migrationStatus,
        auditStatus,
        document,
        sliceKey: settingsSlice.key,
    };
}

async function getCanonicalSettingsWriteState(request: Request) {
    if (!canReadCanonicalFeatureFlags()) {
        return { ok: false as const, reason: 'canonical_flags_unavailable' };
    }

    const settingsSlice = getCanonicalStorageSlice('settings');
    const featureFlags = settingsSlice.getFeatureFlags();
    if (!featureFlags.enabled) {
        return { ok: false as const, reason: 'canonical_storage_disabled', featureFlags };
    }
    await ensureCanonicalSliceBackend('settings', request.user.directories, getRequestHandle(request));
    if (!featureFlags.writes) {
        return { ok: false as const, reason: 'canonical_writes_disabled', featureFlags };
    }
    if (!featureFlags.reads) {
        // Writes require the same audit gate as reads.
        return { ok: false as const, reason: 'canonical_reads_disabled', featureFlags };
    }

    const handle = getRequestHandle(request);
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

    const auditStatus = getPersistedCanonicalAuditStatus(db, { scope: settingsSlice.auditScope });
    if (auditStatus.blocking) {
        return { ok: false as const, reason: auditStatus.reason ?? 'settings_audit_blocked', featureFlags, auditStatus, db, handle };
    }

    const writeBlockers = settingsSlice.getRollbackBlockers({
        db,
        featureFlags,
        phase: 'writes',
        persistedAuditStatus: auditStatus,
    });
    if (!writeBlockers.ok) {
        const reason = writeBlockers.blockers[0]?.code ?? 'settings_write_blocked';
        return {
            ok: false as const,
            reason,
            featureFlags,
            auditStatus,
            rollback: writeBlockers,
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
        sliceKey: settingsSlice.key,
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

function extractSettingsRevision(body: unknown) {
    if (body == null || typeof body !== 'object') {
        return null;
    }
    // Protocol field only. Do not treat a document field named "revision" as authority.
    if (Object.prototype.hasOwnProperty.call(body, 'settings_revision')) {
        return Reflect.get(body, 'settings_revision');
    }
    return null;
}

function stripSettingsRevisionFields(body: unknown) {
    if (body == null || typeof body !== 'object' || Array.isArray(body)) {
        return body;
    }
    const clone: Record<string, unknown> = { ...body };
    delete clone.settings_revision;
    return clone;
}

export const router = express.Router();

router.post('/character-css-authorization', async (request, response) => {
    const { characterId, canonicalId, allowed } = request.body ?? {};
    if (typeof characterId !== 'string' || !characterId || typeof canonicalId !== 'string' || !canonicalId || typeof allowed !== 'boolean') return response.sendStatus(400);
    try {
        const state = await getCanonicalSettingsWriteState(request);
        if (!state.ok) return response.status(503).send({ error: state.reason });
        const result = withCanonicalTransaction(state.db, db => {
            // avatar_filename is TEXT NOT NULL in the canonical characters schema.
            const character = (db.prepare('SELECT avatar_filename FROM characters WHERE avatar_filename = ? AND id = ? AND deleted_at_ms IS NULL').get(characterId, canonicalId)
                ?? (!allowed ? db.prepare('SELECT avatar_filename FROM characters WHERE id = ? AND deleted_at_ms IS NULL').get(canonicalId) : null)) as { avatar_filename: string } | null | undefined;
            if (!character) return null;
            return mutateCharacterMediaAuthorizationInTransaction(db, {
                userId: state.handle,
                characterId: character.avatar_filename,
                allowed,
                canonicalId,
            });
        });
        if (!result) return response.sendStatus(404);
        publishWorkspaceEvent(state.handle, {
            type: 'settings.updated',
            revision: result.revision,
            domains: ['ui_prefs'],
            domainRevisions: result.domainRevisions as Record<string, number> | undefined,
            sourceTabId: getRequestSourceTabId(request),
        });
        return response.send({ settings_revision: result.revision, power_user: result.power_user });
    } catch (error) {
        console.error('CSS authorization save failed:', error);
        return response.sendStatus(500);
    }
});

router.post('/save', async function (request, response) {
    try {
        const writeState = await getCanonicalSettingsWriteState(request);
        if (writeState.ok) {
            const handle = writeState.handle;
            const payload = stripSettingsRevisionFields(request.body);
            if (payload == null || typeof payload !== 'object' || Array.isArray(payload)) {
                return response.status(400).send({ error: 'settings payload must be a JSON object' });
            }

            const expectedRevision = extractSettingsRevision(request.body);
            if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
                return response.status(400).send({ error: 'invalid_settings_revision' });
            }

            const saved = upsertCanonicalSettingsDocument(writeState.db, {
                userId: handle,
                payload: stripRetiredSettingsPassword(payload),
                expectedRevision,
                preserveMediaAuthorization: true,
            });
            if (!saved.ok) {
                return response.status(409).send({
                    error: 'settings_revision_conflict',
                    settings_revision: saved.currentRevision,
                });
            }

            publishWorkspaceEvent(handle, {
                type: 'settings.updated',
                revision: saved.revision,
                domains: saved.changedDomains,
                domainRevisions: saved.domainRevisions as Record<string, number> | undefined,
                sourceTabId: getRequestSourceTabId(request),
            });

            return response.send({
                result: 'ok',
                settings_revision: saved.revision,
                ...(saved.domainRevisions ? { settings_domain_revisions: saved.domainRevisions } : {}),
            });
        }

        return response.status(503).send({
            error: 'canonical_storage_unavailable',
            reason: writeState.reason ?? 'canonical_storage_unavailable',
        });
    } catch (err) {
        console.error(err);
        response.status(500).send({ error: 'settings_save_failed' });
    }
});

router.post('/save-domain', async function (request, response) {
    try {
        const writeState = await getCanonicalSettingsWriteState(request);
        if (!writeState.ok) {
            return response.status(503).send({
                error: 'canonical_storage_unavailable',
                reason: writeState.reason ?? 'canonical_storage_unavailable',
            });
        }
        const body = (request.body && typeof request.body === 'object' ? request.body : {}) as Record<string, unknown>;
        const domain = body.domain;
        if (!isSettingsDomainName(domain)) {
            return response.status(400).send({ error: 'invalid_settings_domain' });
        }
        const expectedDomainRevision = body.settings_domain_revision;
        if (typeof expectedDomainRevision !== 'number' || !Number.isSafeInteger(expectedDomainRevision) || expectedDomainRevision < 0) {
            return response.status(400).send({ error: 'invalid_settings_domain_revision' });
        }
        const rawPayload = Object.hasOwn(body, 'payload') ? body.payload : (() => {
            const copy = { ...body };
            delete copy.domain;
            delete copy.settings_domain_revision;
            delete copy.source_tab_id;
            return copy;
        })();
        if (rawPayload == null || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
            return response.status(400).send({ error: 'settings domain payload must be a JSON object' });
        }

        const saved = upsertCanonicalSettingsDomain(writeState.db, {
            userId: writeState.handle,
            domain,
            payload: stripRetiredSettingsPassword(rawPayload),
            expectedDomainRevision,
            preserveMediaAuthorization: true,
        });
        if (!saved.ok) {
            return response.status(409).send({
                error: 'settings_domain_revision_conflict',
                domain: saved.domain,
                domain_revision: saved.currentDomainRevision,
                settings_revision: saved.currentRevision,
            });
        }
        publishWorkspaceEvent(writeState.handle, {
            type: 'settings.updated',
            revision: saved.revision,
            domains: [saved.domain],
            domainRevisions: saved.domainRevisions as Record<string, number>,
            sourceTabId: getRequestSourceTabId(request),
        });
        return response.send({
            result: 'ok',
            domain: saved.domain,
            domain_revision: saved.domainRevision,
            settings_revision: saved.revision,
            settings_domain_revisions: saved.domainRevisions,
        });
    } catch (err) {
        console.error(err);
        return response.status(500).send({ error: 'settings_domain_save_failed' });
    }
});

// Wintermute's code
router.post('/get', async (request, response) => {
    let settings;
    /** @type {number|undefined} */
    let settingsRevision;
    let settingsDomainRevisions: Record<string, number> | undefined;
    try {
        const readState = await getCanonicalSettingsReadState(request);
        if (readState.ok) {
            settings = readState.document.payloadJson;
            settingsRevision = readState.document.revision;
            const domainRevisions = getCanonicalSettingsDomains(readState.db, { userId: readState.handle });
            if (Object.keys(domainRevisions).length > 0) {
                settingsDomainRevisions = domainRevisions as Record<string, number>;
            }
        } else {
            return response.status(503).send({
                error: 'canonical_storage_unavailable',
                reason: readState.reason ?? 'canonical_storage_unavailable',
            });
        }
    } catch {
        return response.sendStatus(500);
    }

    // Lazy migration boundary: feature_settings replaced extension_settings.
    // Normalize the wire payload so every reader sees only the new key; the
    // next client save drops the old key from the stored document.
    const parsedSettings = tryParse(settings);
    if (parsedSettings && typeof parsedSettings === 'object') {
        if (parsedSettings.extension_settings !== undefined && parsedSettings.feature_settings === undefined) {
            parsedSettings.feature_settings = parsedSettings.extension_settings;
        }
        delete parsedSettings.extension_settings;
        settings = JSON.stringify(stripRetiredSettingsPassword(parsedSettings));
    }

    const [
        presetsReadState,
        world_names,
    ] = await Promise.all([
        getCanonicalPresetsReadState(request),
        listCanonicalWorldNamesOrEmpty(request),
    ]);
    if (!presetsReadState.ok) {
        return response.status(503).send({
            error: 'canonical_storage_unavailable',
            reason: presetsReadState.reason ?? 'canonical_storage_unavailable',
        });
    }
    // The JS read-state JSDoc says object[], but the underlying canonical store returns preset rows.
    const presetRows = presetsReadState.rows as ReturnType<typeof import('./presets-store.ts').listCanonicalPresets>;
    const openai_settings = presetRows.map(row => {
        const preset = tryParse(row.payloadJson);
        return preset && typeof preset === 'object'
            ? JSON.stringify(stripRetiredSettingsPassword(preset))
            : row.payloadJson;
    });
    const openai_setting_names = presetRows.map(row => row.name);

    response.send({
        settings,
        ...(settingsRevision != null ? { settings_revision: settingsRevision } : {}),
        ...(settingsDomainRevisions ? { settings_domain_revisions: settingsDomainRevisions } : {}),
        world_names,
        openai_settings,
        openai_setting_names,
        openai_setting_revisions: Object.fromEntries(presetRows.map(row => [row.name, row.revision])),
        enable_accounts: ENABLE_ACCOUNTS,
        request_compression: {
            enabled: ENABLE_REQUEST_COMPRESSION,
            minPayloadSize: REQUEST_COMPRESSION_MIN || 0,
            maxPayloadSize: REQUEST_COMPRESSION_MAX || 0,
            timeout: REQUEST_COMPRESSION_TIMEOUT || 0,
        },
    });
});

router.post('/get-snapshots', async (request, response) => {
    try {
        const handle = getRequestHandle(request);

        // Listing is a read operation: do not require the write gate (open repairs
        // or writes-off must not hide readable canonical snapshots).
        const readState = await getCanonicalSettingsReadState(request);
        if (readState.ok) {
            const dbSnaps = listSettingsSnapshots(readState.db, { userId: handle }).map(snap => ({
                date: snap.createdAtMs,
                name: `canonical:${snap.id}`,
                size: snap.size,
                source: 'canonical',
                source_revision: snap.sourceRevision,
            }));
            return response.json(dbSnaps.sort((a, b) => b.date - a.date));
        }

        response.json([]);
    } catch (error) {
        console.error(error);
        response.sendStatus(500);
    }
});

router.post('/load-snapshot', getFileNameValidationFunction('name'), async (request, response) => {
    try {
        const handle = getRequestHandle(request);
        const name = request.body?.name;
        if (!name) {
            return response.status(400).send({ error: 'Invalid snapshot name' });
        }

        if (!String(name).startsWith('canonical:')) {
            return response.status(400).send({ error: 'Invalid snapshot name' });
        }

        const snapshotId = String(name).slice('canonical:'.length);
        const readState = await getCanonicalSettingsReadState(request);
        if (!readState.ok) {
            return response.sendStatus(404);
        }
        const snap = getSettingsSnapshot(readState.db, { userId: handle, id: snapshotId });
        if (!snap) {
            return response.sendStatus(404);
        }
        return response.send(JSON.stringify(stripRetiredSettingsPassword(snap.payload)));
    } catch (error) {
        console.error(error);
        response.sendStatus(500);
    }
});

router.post('/make-snapshot', async (request, response) => {
    try {
        const writeState = await getCanonicalSettingsWriteState(request);
        if (writeState.ok) {
            createSettingsSnapshot(writeState.db, {
                userId: writeState.handle,
                name: `manual_${Date.now()}`,
            });
            return response.sendStatus(204);
        }

        return response.status(503).send({
            error: 'canonical_storage_unavailable',
            reason: writeState.reason ?? 'canonical_storage_unavailable',
        });
    } catch (error) {
        console.error(error);
        response.sendStatus(500);
    }
});

router.post('/restore-snapshot', getFileNameValidationFunction('name'), async (request, response) => {
    try {
        const handle = getRequestHandle(request);
        const name = request.body?.name;
        if (!name) {
            return response.status(400).send({ error: 'Invalid snapshot name' });
        }

        if (!String(name).startsWith('canonical:')) {
            return response.status(400).send({ error: 'Invalid snapshot name' });
        }

        const writeState = await getCanonicalSettingsWriteState(request);
        if (!writeState.ok) {
            return response.status(503).send({
                error: 'canonical_storage_unavailable',
                reason: writeState.reason ?? 'canonical_storage_unavailable',
            });
        }
        const snapshotId = String(name).slice('canonical:'.length);
        const restored = restoreSettingsSnapshot(writeState.db, {
            userId: handle,
            snapshotId,
        });
        if (Reflect.get(restored, 'notFound')) {
            return response.sendStatus(404);
        }
        if (!restored.ok) {
            return response.status(409).send({
                error: 'settings_revision_conflict',
                settings_revision: Reflect.get(restored, 'currentRevision'),
            });
        }
        publishWorkspaceEvent(handle, {
            type: 'settings.updated',
            revision: restored.revision,
            domains: restored.changedDomains,
            domainRevisions: restored.domainRevisions as Record<string, number> | undefined,
            sourceTabId: getRequestSourceTabId(request),
        });
        return response.sendStatus(204);
    } catch (error) {
        console.error(error);
        response.sendStatus(500);
    }
});
