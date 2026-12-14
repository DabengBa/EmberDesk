import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import { tryParse } from '../util.ts';
import {
    SETTINGS_DOMAINS,
    getCanonicalSettingsDomains,
    getSettingsDomainRevisionRow,
    isSettingsDomainName,
    mergeSettingsDomainPayload,
    seedMissingSiblingSettingsDomains,
    syncSettingsDomainsInTransaction,
    upsertSettingsDomainRow,
} from './settings-store-domains.ts';
import {
    getCanonicalSettingsDocument,
    getCanonicalSettingsRevision,
    getSettingsDocumentRow,
    hashSettingsPayload,
    insertSettingsDocumentRow,
    parseRequiredJson,
    preserveMediaAuthorizationFields,
    settingsDocumentRevisionConflict,
    stableSettingsPayloadJson,
    stripRetiredSettingsPassword,
} from './settings-store-payload.ts';
import { getSettingsSnapshot } from './settings-store-snapshots.ts';
import type { DomainUpsertOptions, SettingsPayloadView, UpsertOptions, UserOptions } from './settings-store-payload.ts';

export {
    SETTINGS_DOMAIN_KEYS,
    SETTINGS_DOMAINS,
    classifySettingsDomains,
    extractSettingsDomainPayload,
    getCanonicalSettingsDomains,
    isSettingsDomainName,
} from './settings-store-domains.ts';
export type { SettingsDomainName } from './settings-store-domains.ts';
export {
    getCanonicalSettingsDocument,
    getCanonicalSettingsRevision,
    hashSettingsPayload,
    stableSettingsPayloadJson,
    stripRetiredSettingsPassword,
} from './settings-store-payload.ts';
export {
    mutateCharacterMediaAuthorizationInTransaction,
    updateCharacterMediaAuthorization,
} from './settings-store-media.ts';
export {
    createSettingsSnapshot,
    getSettingsSnapshot,
    listSettingsSnapshots,
} from './settings-store-snapshots.ts';
export {
    listOpenSettingsProjectionRepairs,
    recordSettingsProjectionRepair,
    resolveSettingsProjectionRepair,
} from './settings-store-repairs.ts';

/**
 * Upsert the full settings document with optimistic revision control.
 * expectedRevision = 0 means "no existing document".
 *
 * @returns {{ok: true, revision: number, contentHash: string, updatedAtMs: number, payload: object, payloadJson: string}
 *   | {ok: false, conflict: true, currentRevision: number, current?: object}}
 */
export function upsertCanonicalSettingsDocument(db: DatabaseSync, {
    userId,
    payload,
    expectedRevision,
    nowMs = Date.now(),
    payloadJson = null,
    preserveMediaAuthorization = false,
}: UpsertOptions = {}) {
    if (!userId) {
        throw new Error('userId is required');
    }
    if (payload == null && payloadJson == null) {
        throw new Error('payload is required');
    }

    const resolvedPayload = payload != null
        ? structuredClone(payload) as SettingsPayloadView
        : parseRequiredJson(payloadJson, 'payloadJson');
    let resolvedPayloadJson = payloadJson != null
        ? String(payloadJson)
        : stableSettingsPayloadJson(resolvedPayload);
    let contentHash = hashSettingsPayload(resolvedPayloadJson);
    const expected = Number(expectedRevision);

    return withCanonicalTransaction(db, (txnDb: DatabaseSync) => {
        const existing = getSettingsDocumentRow(txnDb, userId);
        const currentRevision = existing ? Number(existing.revision) : 0;
        if (currentRevision !== expected) {
            return { ...settingsDocumentRevisionConflict(existing) };
        }

        if (preserveMediaAuthorization && existing) {
            const current = parseRequiredJson(existing.payload_json, 'payload_json');
            preserveMediaAuthorizationFields(resolvedPayload, current, false);
            resolvedPayloadJson = stableSettingsPayloadJson(resolvedPayload);
            contentHash = hashSettingsPayload(resolvedPayloadJson);
        }

        const nextRevision = currentRevision + 1;
        insertSettingsDocumentRow(txnDb, {
            userId,
            revision: nextRevision,
            payloadJson: resolvedPayloadJson,
            contentHash,
            nowMs,
        });

        const domainSync = syncSettingsDomainsInTransaction(txnDb, {
            userId,
            payload: resolvedPayload,
            nowMs: Number(nowMs),
        });

        return {
            ok: true as const,
            revision: nextRevision,
            contentHash,
            updatedAtMs: Number(nowMs),
            payload: resolvedPayload,
            payloadJson: resolvedPayloadJson,
            changedDomains: domainSync.changedDomains,
            domainRevisions: domainSync.domainRevisions,
        };
    });
}

export function upsertCanonicalSettingsDomain(db: DatabaseSync, {
    userId,
    domain,
    payload,
    expectedDomainRevision,
    nowMs = Date.now(),
    preserveMediaAuthorization = true,
}: DomainUpsertOptions = {}) {
    if (!userId) {
        throw new Error('userId is required');
    }
    if (!isSettingsDomainName(domain)) {
        throw new Error(`Invalid settings domain: ${String(domain)}`);
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('domain payload must be a JSON object');
    }
    const expected = Number(expectedDomainRevision);
    if (!Number.isSafeInteger(expected) || expected < 0) {
        throw new Error('expectedDomainRevision must be a non-negative integer');
    }

    const incoming = structuredClone(payload) as Record<string, unknown>;
    return withCanonicalTransaction(db, (txnDb: DatabaseSync) => {
        const existingDoc = getSettingsDocumentRow(txnDb, userId);
        const currentRevision = existingDoc ? Number(existingDoc.revision) : 0;
        const existingDomainRow = getSettingsDomainRevisionRow(txnDb, userId, domain);

        const currentDomainRevision = existingDomainRow ? Number(existingDomainRow.revision) : 0;
        if (currentDomainRevision !== expected) {
            return {
                ok: false as const,
                conflict: true as const,
                domain,
                currentDomainRevision,
                currentRevision,
            };
        }

        const merged = (existingDoc
            ? parseRequiredJson(existingDoc.payload_json, 'payload_json')
            : {}) as Record<string, unknown>;

        mergeSettingsDomainPayload(merged, incoming, domain);

        if (preserveMediaAuthorization && existingDoc && domain === 'ui_prefs') {
            const currentDoc = parseRequiredJson(existingDoc.payload_json, 'payload_json');
            preserveMediaAuthorizationFields(merged as SettingsPayloadView, currentDoc, true);
        }

        stripRetiredSettingsPassword(merged);
        const nextRevision = currentRevision + 1;
        const resolvedPayloadJson = stableSettingsPayloadJson(merged);
        const contentHash = hashSettingsPayload(resolvedPayloadJson);
        insertSettingsDocumentRow(txnDb, {
            userId,
            revision: nextRevision,
            payloadJson: resolvedPayloadJson,
            contentHash,
            nowMs,
        });

        const nextDomainRevision = currentDomainRevision + 1;
        upsertSettingsDomainRow(txnDb, { userId, domain, revision: nextDomainRevision, merged, nowMs });

        seedMissingSiblingSettingsDomains(txnDb, { userId, domain, merged, nowMs });

        return {
            ok: true as const,
            domain,
            domainRevision: nextDomainRevision,
            revision: nextRevision,
            contentHash,
            updatedAtMs: Number(nowMs),
            payload: merged,
            domainRevisions: getCanonicalSettingsDomains(txnDb, { userId }),
        };
    });
}

/**
 * Ensure a canonical settings document exists, creating it from the provided
 * legacy settings or bundled defaults when absent. Independent of shadow-import and audit state — this is
 * the bootstrap path for deployments where no canonical document exists yet.
 * A revision conflict on create means a concurrent caller already created the
 * document, which is treated as success.
 * @param {object} db Canonical sqlite handle
 * @param {object} options { userId, userRoot, defaults, nowMs }
 * @returns {{ok: true, document: object, created: boolean} | {ok: false, reason: string}}
 */
export function ensureCanonicalSettingsDocument(db: DatabaseSync, { userId, userRoot, defaults, nowMs = Date.now() }: UserOptions & { userRoot?: string; defaults?: unknown; nowMs?: unknown } = {}) {
    const existing = getCanonicalSettingsDocument(db, { userId });
    if (existing) {
        const existingDomains = getCanonicalSettingsDomains(db, { userId });
        if (Object.keys(existingDomains).length < SETTINGS_DOMAINS.length) {
            withCanonicalTransaction(db, (txnDb: DatabaseSync) => {
                syncSettingsDomainsInTransaction(txnDb, { userId, payload: existing.payload, nowMs: Number(nowMs) });
            });
        }
        return { ok: true, document: existing, created: false };
    }
    let legacy;
    if (userRoot) {
        try {
            legacy = tryParse(fs.readFileSync(path.join(userRoot, 'settings.json'), 'utf8'));
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
    }
    const safeDefaults = defaults != null && typeof defaults === 'object' && !Array.isArray(defaults)
        ? defaults
        : {};
    const saved = upsertCanonicalSettingsDocument(db, {
        userId,
        payload: legacy && typeof legacy === 'object' && !Array.isArray(legacy)
            ? stripRetiredSettingsPassword(legacy)
            : safeDefaults,
        expectedRevision: 0,
        nowMs,
    });
    if (!saved.ok) {
        const document = getCanonicalSettingsDocument(db, { userId });
        return document
            ? { ok: true, document, created: false }
            : { ok: false, reason: 'settings_document_create_failed' };
    }
    return { ok: true, document: getCanonicalSettingsDocument(db, { userId }), created: true };
}

/**
 * Restore a snapshot as a new revision of the live document.
 * Does not rewind the revision counter.
 */
export function restoreSettingsSnapshot(db: DatabaseSync, {
    userId,
    snapshotId,
    expectedRevision = null,
    nowMs = Date.now(),
}: UserOptions & { snapshotId?: unknown; expectedRevision?: unknown; nowMs?: unknown } = {}) {
    const snapshot = getSettingsSnapshot(db, { userId, id: snapshotId });
    if (!snapshot) {
        return {
            ok: false as const,
            notFound: true as const,
        };
    }

    const currentRevision = getCanonicalSettingsRevision(db, { userId });
    const expected = expectedRevision == null ? currentRevision : Number(expectedRevision);
    return upsertCanonicalSettingsDocument(db, {
        userId,
        payloadJson: snapshot.payloadJson,
        expectedRevision: expected,
        nowMs,
    });
}
