import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import { tryParse, uuidv4 } from '../util.ts';

// Views describe existing unchecked JSON access, not runtime validation.
type PowerUserView = {
    external_media_allowed_overrides?: unknown[];
    external_media_forbidden_overrides?: unknown[];
    external_media_authorization_canonical_ids?: Record<string, SQLInputValue>;
};
type SettingsPayloadView = { power_user?: PowerUserView };
type UserOptions = { userId?: unknown };
type MediaOptions = UserOptions & { characterId?: string; canonicalId?: SQLInputValue; allowed?: unknown; newCharacterId?: string | null };
type UpsertOptions = UserOptions & { payload?: unknown; expectedRevision?: unknown; nowMs?: unknown; payloadJson?: unknown; preserveMediaAuthorization?: boolean };
type DomainUpsertOptions = UserOptions & { domain?: unknown; payload?: unknown; expectedDomainRevision?: unknown; nowMs?: unknown; preserveMediaAuthorization?: boolean };
type SnapshotOptions = UserOptions & { sourceRevision?: unknown; payload?: unknown; payloadJson?: string | null; name?: unknown; nowMs?: unknown; id?: string | null };

export const SETTINGS_DOMAIN_KEYS = Object.freeze({
    provider_oai: Object.freeze(['oai_settings', 'amount_gen', 'max_context', 'main_api'] as const),
    ui_prefs: Object.freeze(['power_user', 'background', 'accountStorage', 'selected_button'] as const),
    world_info: Object.freeze(['world_info_settings'] as const),
    features: Object.freeze(['feature_settings'] as const),
    tags: Object.freeze(['tags', 'tag_map'] as const),
    core: Object.freeze([] as const),
});

export type SettingsDomainName = keyof typeof SETTINGS_DOMAIN_KEYS;
export const SETTINGS_DOMAINS = Object.freeze(Object.keys(SETTINGS_DOMAIN_KEYS) as SettingsDomainName[]);
const NON_CORE_SETTINGS_KEYS = new Set<string>(
    SETTINGS_DOMAINS.filter(domain => domain !== 'core').flatMap(domain => [...SETTINGS_DOMAIN_KEYS[domain]]),
);

export function isSettingsDomainName(value: unknown): value is SettingsDomainName {
    return typeof value === 'string' && Object.hasOwn(SETTINGS_DOMAIN_KEYS, value);
}

export function extractSettingsDomainPayload(payload: unknown, domain: SettingsDomainName): Record<string, unknown> {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return {};
    }
    const source = payload as Record<string, unknown>;
    const slice: Record<string, unknown> = {};
    if (domain === 'core') {
        for (const key of Object.keys(source)) {
            if (!NON_CORE_SETTINGS_KEYS.has(key) && source[key] !== undefined) {
                slice[key] = source[key];
            }
        }
        return slice;
    }
    for (const key of SETTINGS_DOMAIN_KEYS[domain]) {
        if (Object.hasOwn(source, key) && source[key] !== undefined) {
            slice[key] = source[key];
        }
    }
    return slice;
}

export function classifySettingsDomains(payload: unknown): Record<SettingsDomainName, Record<string, unknown>> {
    const classified = {} as Record<SettingsDomainName, Record<string, unknown>>;
    for (const domain of SETTINGS_DOMAINS) {
        classified[domain] = extractSettingsDomainPayload(payload, domain);
    }
    return classified;
}

function isMissingSettingsDomainsTableError(error: unknown): boolean {
    return String((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_domains');
}

function syncSettingsDomainsInTransaction(
    txnDb: DatabaseSync,
    { userId, payload, nowMs = Date.now() }: { userId: unknown; payload: unknown; nowMs?: number },
): { changedDomains: SettingsDomainName[]; domainRevisions: Partial<Record<SettingsDomainName, number>> } {
    let existingRows: Array<{ domain: unknown; revision: unknown; content_hash: unknown }> = [];
    try {
        existingRows = txnDb.prepare(`
            SELECT domain, revision, content_hash
            FROM settings_domains
            WHERE user_id = ?
        `).all(String(userId)) as Array<{ domain: unknown; revision: unknown; content_hash: unknown }>;
    } catch (error) {
        if (isMissingSettingsDomainsTableError(error)) {
            return { changedDomains: [], domainRevisions: {} };
        }
        throw error;
    }

    const existingByDomain = new Map<string, { revision: number; contentHash: string }>();
    for (const row of existingRows) {
        existingByDomain.set(String(row.domain), {
            revision: Number(row.revision),
            contentHash: String(row.content_hash),
        });
    }

    const upsertStmt = txnDb.prepare(`
        INSERT INTO settings_domains (
            user_id,
            domain,
            revision,
            payload_json,
            content_hash,
            updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, domain) DO UPDATE SET
            revision = excluded.revision,
            payload_json = excluded.payload_json,
            content_hash = excluded.content_hash,
            updated_at_ms = excluded.updated_at_ms
    `);

    const changedDomains: SettingsDomainName[] = [];
    const domainRevisions: Partial<Record<SettingsDomainName, number>> = {};

    for (const domain of SETTINGS_DOMAINS) {
        const domainPayload = extractSettingsDomainPayload(payload, domain);
        const domainJson = stableSettingsPayloadJson(domainPayload);
        const domainHash = hashSettingsPayload(domainJson);
        const prior = existingByDomain.get(domain);
        if (!prior) {
            upsertStmt.run(String(userId), domain, 1, domainJson, domainHash, Number(nowMs));
            domainRevisions[domain] = 1;
            continue;
        }
        if (prior.contentHash !== domainHash) {
            const nextRevision = prior.revision + 1;
            upsertStmt.run(String(userId), domain, nextRevision, domainJson, domainHash, Number(nowMs));
            changedDomains.push(domain);
            domainRevisions[domain] = nextRevision;
        } else {
            domainRevisions[domain] = prior.revision;
        }
    }

    return { changedDomains, domainRevisions };
}

export function getCanonicalSettingsDomains(db: DatabaseSync, { userId }: UserOptions = {}): Partial<Record<SettingsDomainName, number>> {
    let rows: Array<{ domain: unknown; revision: unknown }> = [];
    try {
        rows = db.prepare(`
            SELECT domain, revision
            FROM settings_domains
            WHERE user_id = ?
        `).all(String(userId)) as Array<{ domain: unknown; revision: unknown }>;
    } catch (error) {
        if (isMissingSettingsDomainsTableError(error)) {
            return {};
        }
        throw error;
    }

    const revisions: Partial<Record<SettingsDomainName, number>> = {};
    for (const row of rows) {
        const domain = String(row.domain);
        if (isSettingsDomainName(domain)) {
            revisions[domain] = Number(row.revision);
        }
    }
    return revisions;
}

function parseRequiredJson(value: unknown, fieldName: string): SettingsPayloadView {
    if (typeof value !== 'string') {
        throw new Error(`${fieldName} must be a JSON string`);
    }
    try {
        return JSON.parse(value);
    } catch (error) {
        throw new Error(`${fieldName} is not valid JSON: ${(error as { message?: unknown } | null | undefined)?.message ?? error}`);
    }
}

export function stableSettingsPayloadJson(payload: unknown): string {
    // Preserve object key order as provided by JSON.parse/JSON.stringify of the
    // source document. Do not re-sort keys; the document's identity is its
    // full text shape, while content_hash uses the same serialization path.
    return JSON.stringify(payload);
}

export function hashSettingsPayload(payloadOrJson: unknown): string {
    const payloadJson = typeof payloadOrJson === 'string'
        ? payloadOrJson
        : stableSettingsPayloadJson(payloadOrJson);
    return crypto.createHash('sha256').update(payloadJson, 'utf8').digest('hex');
}

function getSettingsDocumentRow(db: DatabaseSync, userId: unknown) {
    let row = null;
    try {
        row = db.prepare(`
            SELECT user_id, revision, payload_json, content_hash, updated_at_ms
            FROM settings_documents
            WHERE user_id = ?
        `).get(String(userId));
    } catch (error) {
        if (String((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_documents')) {
            return null;
        }
        throw error;
    }
    return row ?? null;
}

export function getCanonicalSettingsRevision(db: DatabaseSync, { userId }: UserOptions = {}) {
    const row = getSettingsDocumentRow(db, userId);
    return row ? Number(row.revision) : 0;
}

export function getCanonicalSettingsDocument(db: DatabaseSync, { userId }: UserOptions = {}) {
    const row = getSettingsDocumentRow(db, userId);
    if (!row) {
        return null;
    }
    return {
        userId: String(row.user_id),
        revision: Number(row.revision),
        payload: parseRequiredJson(row.payload_json, 'payload_json'),
        payloadJson: String(row.payload_json),
        contentHash: String(row.content_hash),
        updatedAtMs: Number(row.updated_at_ms),
    };
}

// Caller owns the surrounding transaction. Used by character lifecycle writes
// so an avatar key can never be reused before its grants are moved/removed.
export function mutateCharacterMediaAuthorizationInTransaction(db: DatabaseSync, { userId, characterId, canonicalId = null, allowed, newCharacterId = null }: MediaOptions = {}) {
    const doc = getCanonicalSettingsDocument(db, { userId });
    if (!doc) throw new Error('settings_document_missing');
    const power = doc.payload.power_user ??= {};
    const identityMap = power.external_media_authorization_canonical_ids
        && typeof power.external_media_authorization_canonical_ids === 'object'
        && !Array.isArray(power.external_media_authorization_canonical_ids)
        ? power.external_media_authorization_canonical_ids
        : {};
    for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides'] as const) {
        if (!Array.isArray(power[key])) continue;
        const had = power[key].includes(characterId);
        power[key] = power[key].filter(id => id !== characterId && (newCharacterId == null || id !== newCharacterId));
        if (newCharacterId && had) {
            power[key].push(newCharacterId);
            if (identityMap[characterId as string]) identityMap[newCharacterId] = identityMap[characterId as string];
            else delete identityMap[newCharacterId];
        }
    }
    delete identityMap[characterId as string];
    if (typeof allowed === 'boolean') {
        const grants = Array.isArray(power.external_media_allowed_overrides) ? power.external_media_allowed_overrides : [];
        power.external_media_allowed_overrides = grants.filter(id => id !== characterId);
        if (allowed) {
            power.external_media_allowed_overrides.push(characterId);
            identityMap[characterId as string] = canonicalId ?? getLiveCharacterCanonicalId(db, characterId);
        }
    }
    if (Object.keys(identityMap).length) power.external_media_authorization_canonical_ids = identityMap;
    else delete power.external_media_authorization_canonical_ids;
    const nowMs = Date.now();
    const payloadJson = stableSettingsPayloadJson(doc.payload);
    db.prepare('UPDATE settings_documents SET revision = ?, payload_json = ?, content_hash = ?, updated_at_ms = ? WHERE user_id = ?').run(doc.revision + 1, payloadJson, hashSettingsPayload(payloadJson), nowMs, String(userId));
    const domainSync = syncSettingsDomainsInTransaction(db, { userId, payload: doc.payload, nowMs });
    const mediaAuthorization: PowerUserView = {};
    for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides'] as const) {
        if (Object.hasOwn(power, key)) mediaAuthorization[key] = power[key];
    }
    if (Object.hasOwn(power, 'external_media_authorization_canonical_ids')) {
        mediaAuthorization.external_media_authorization_canonical_ids = power.external_media_authorization_canonical_ids;
    }
    return { revision: doc.revision + 1, power_user: mediaAuthorization, domainRevisions: domainSync.domainRevisions };
}

function getLiveCharacterCanonicalId(db: DatabaseSync, characterId: string | undefined) {
    return db.prepare('SELECT id FROM characters WHERE avatar_filename = ? AND deleted_at_ms IS NULL').get(characterId as SQLInputValue)?.id ?? null;
}


export function updateCharacterMediaAuthorization(db: DatabaseSync, options: MediaOptions) {
    return withCanonicalTransaction(db, (txn: DatabaseSync) => mutateCharacterMediaAuthorizationInTransaction(txn, options));
}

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
            return {
                ok: false as const,
                conflict: true as const,
                currentRevision,
                current: existing
                    ? {
                        userId: String(existing.user_id),
                        revision: currentRevision,
                        payload: parseRequiredJson(existing.payload_json, 'payload_json'),
                        payloadJson: String(existing.payload_json),
                        contentHash: String(existing.content_hash),
                        updatedAtMs: Number(existing.updated_at_ms),
                    }
                    : null,
            };
        }

        if (preserveMediaAuthorization && existing) {
            const current = parseRequiredJson(existing.payload_json, 'payload_json');
            for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides', 'external_media_authorization_canonical_ids'] as const) {
                if (Object.hasOwn(current.power_user ?? {}, key)) {
                    if (!resolvedPayload.power_user || typeof resolvedPayload.power_user !== 'object' || Array.isArray(resolvedPayload.power_user)) resolvedPayload.power_user = {};
                    (resolvedPayload.power_user as Record<string, unknown>)[key] = (current.power_user as PowerUserView)[key];
                } else if (resolvedPayload.power_user && typeof resolvedPayload.power_user === 'object') delete resolvedPayload.power_user[key];
            }
            resolvedPayloadJson = stableSettingsPayloadJson(resolvedPayload);
            contentHash = hashSettingsPayload(resolvedPayloadJson);
        }

        const nextRevision = currentRevision + 1;
        txnDb.prepare(`
            INSERT INTO settings_documents (
                user_id,
                revision,
                payload_json,
                content_hash,
                updated_at_ms
            ) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                revision = excluded.revision,
                payload_json = excluded.payload_json,
                content_hash = excluded.content_hash,
                updated_at_ms = excluded.updated_at_ms
        `).run(
            String(userId),
            nextRevision,
            resolvedPayloadJson,
            contentHash,
            Number(nowMs),
        );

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
        let existingDomainRow: { revision: unknown } | undefined;
        try {
            existingDomainRow = txnDb.prepare(`
                SELECT revision
                FROM settings_domains
                WHERE user_id = ? AND domain = ?
            `).get(String(userId), domain) as { revision: unknown } | undefined;
        } catch (error) {
            if (isMissingSettingsDomainsTableError(error)) {
                throw new Error('settings_domains_table_missing');
            }
            throw error;
        }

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

        if (domain === 'core') {
            for (const key of Object.keys(incoming)) {
                if (!NON_CORE_SETTINGS_KEYS.has(key) && incoming[key] !== undefined) {
                    merged[key] = incoming[key];
                }
            }
        } else {
            for (const key of SETTINGS_DOMAIN_KEYS[domain]) {
                if (Object.hasOwn(incoming, key) && incoming[key] !== undefined) {
                    merged[key] = incoming[key];
                }
            }
        }

        if (preserveMediaAuthorization && existingDoc && domain === 'ui_prefs') {
            const currentDoc = parseRequiredJson(existingDoc.payload_json, 'payload_json');
            const targetPower = (merged.power_user && typeof merged.power_user === 'object' && !Array.isArray(merged.power_user)
                ? merged.power_user
                : {}) as Record<string, unknown>;
            for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides', 'external_media_authorization_canonical_ids'] as const) {
                if (Object.hasOwn(currentDoc.power_user ?? {}, key)) {
                    targetPower[key] = (currentDoc.power_user as PowerUserView)[key];
                } else {
                    delete targetPower[key];
                }
            }
            merged.power_user = targetPower;
        }

        stripRetiredSettingsPassword(merged);
        const nextRevision = currentRevision + 1;
        const resolvedPayloadJson = stableSettingsPayloadJson(merged);
        const contentHash = hashSettingsPayload(resolvedPayloadJson);
        txnDb.prepare(`
            INSERT INTO settings_documents (
                user_id,
                revision,
                payload_json,
                content_hash,
                updated_at_ms
            ) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                revision = excluded.revision,
                payload_json = excluded.payload_json,
                content_hash = excluded.content_hash,
                updated_at_ms = excluded.updated_at_ms
        `).run(
            String(userId),
            nextRevision,
            resolvedPayloadJson,
            contentHash,
            Number(nowMs),
        );

        const nextDomainRevision = currentDomainRevision + 1;
        const domainSlice = extractSettingsDomainPayload(merged, domain);
        const domainJson = stableSettingsPayloadJson(domainSlice);
        const domainHash = hashSettingsPayload(domainJson);
        txnDb.prepare(`
            INSERT INTO settings_domains (
                user_id,
                domain,
                revision,
                payload_json,
                content_hash,
                updated_at_ms
            ) VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, domain) DO UPDATE SET
                revision = excluded.revision,
                payload_json = excluded.payload_json,
                content_hash = excluded.content_hash,
                updated_at_ms = excluded.updated_at_ms
        `).run(String(userId), domain, nextDomainRevision, domainJson, domainHash, Number(nowMs));

        // Seed any unmaterialized sibling domains at revision 1 without bumping existing ones.
        const siblingRevisions = getCanonicalSettingsDomains(txnDb, { userId });
        const insertMissingStmt = txnDb.prepare(`
            INSERT OR IGNORE INTO settings_domains (
                user_id,
                domain,
                revision,
                payload_json,
                content_hash,
                updated_at_ms
            ) VALUES (?, ?, 1, ?, ?, ?)
        `);
        for (const sibling of SETTINGS_DOMAINS) {
            if (sibling !== domain && siblingRevisions[sibling] === undefined) {
                const sliceJson = stableSettingsPayloadJson(extractSettingsDomainPayload(merged, sibling));
                insertMissingStmt.run(String(userId), sibling, sliceJson, hashSettingsPayload(sliceJson), Number(nowMs));
            }
        }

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

export function stripRetiredSettingsPassword(payload: unknown) {
    if (payload && typeof payload === 'object') {
        const settings = payload as { proxy_password?: unknown; oai_settings?: unknown };
        delete settings.proxy_password;
        if (settings.oai_settings && typeof settings.oai_settings === 'object') {
            delete (settings.oai_settings as { proxy_password?: unknown }).proxy_password;
        }
    }
    return payload;
}

export function recordSettingsProjectionRepair(db: DatabaseSync, {
    repairKey,
    userId,
    reason,
    details = {},
    nowMs = Date.now(),
}: UserOptions & { repairKey?: unknown; reason?: unknown; details?: unknown; nowMs?: unknown } = {}) {
    db.prepare(`
        INSERT INTO settings_projection_repairs (
            repair_key,
            user_id,
            reason,
            details_json,
            created_at_ms,
            updated_at_ms,
            last_attempt_at_ms,
            resolved_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)
        ON CONFLICT(repair_key) DO UPDATE SET
            user_id = excluded.user_id,
            reason = excluded.reason,
            details_json = excluded.details_json,
            updated_at_ms = excluded.updated_at_ms,
            resolved_at_ms = NULL
    `).run(
        String(repairKey),
        String(userId),
        String(reason ?? ''),
        JSON.stringify(details ?? {}),
        Number(nowMs),
        Number(nowMs),
    );
}

export function resolveSettingsProjectionRepair(db: DatabaseSync, {
    repairKey,
    resolvedAtMs = Date.now(),
}: { repairKey?: unknown; resolvedAtMs?: unknown } = {}) {
    return db.prepare(`
        UPDATE settings_projection_repairs
        SET resolved_at_ms = ?,
            updated_at_ms = ?,
            last_attempt_at_ms = ?
        WHERE repair_key = ?
    `).run(
        Number(resolvedAtMs),
        Number(resolvedAtMs),
        Number(resolvedAtMs),
        String(repairKey),
    );
}

export function listOpenSettingsProjectionRepairs(db: DatabaseSync) {
    let rows = [];
    try {
        rows = db.prepare(`
            SELECT
                repair_key,
                user_id,
                reason,
                details_json,
                created_at_ms,
                updated_at_ms,
                last_attempt_at_ms,
                resolved_at_ms
            FROM settings_projection_repairs
            WHERE resolved_at_ms IS NULL
            ORDER BY created_at_ms ASC, repair_key ASC
        `).all();
    } catch (error) {
        if (String((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_projection_repairs')) {
            return [];
        }
        throw error;
    }

    return rows.map(row => ({
        repairKey: String(row.repair_key),
        userId: String(row.user_id),
        reason: String(row.reason ?? ''),
        details: parseRequiredJson(row.details_json, 'details_json'),
        createdAtMs: Number(row.created_at_ms ?? 0),
        updatedAtMs: Number(row.updated_at_ms ?? 0),
        lastAttemptAtMs: row.last_attempt_at_ms == null ? null : Number(row.last_attempt_at_ms),
        resolvedAtMs: row.resolved_at_ms == null ? null : Number(row.resolved_at_ms),
    }));
}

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
            throw new Error(`No canonical settings document for user: ${userId}`);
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
        String(name ?? ''),
        Number(nowMs),
    );

    return {
        id: snapshotId,
        userId: String(userId),
        sourceRevision: Number(resolvedSourceRevision),
        payloadJson: String(resolvedPayloadJson),
        contentHash,
        name: String(name ?? ''),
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
        if (String((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_snapshots')) {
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
        if (String((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_snapshots')) {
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
