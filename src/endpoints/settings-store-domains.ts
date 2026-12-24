import type { DatabaseSync } from 'node:sqlite';

import { hashSettingsPayload, stableSettingsPayloadJson } from './settings-store-payload.ts';
import type { UserOptions } from './settings-store-payload.ts';
import { toSafeString } from '../object-utils.ts';

const SETTINGS_DOMAIN_KEYS = Object.freeze({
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

function extractSettingsDomainPayload(payload: unknown, domain: SettingsDomainName): Record<string, unknown> {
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
    return toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_domains');
}

export function syncSettingsDomainsInTransaction(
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

    const upsertStmt = prepareSettingsDomainUpsert(txnDb);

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

export function mergeSettingsDomainPayload(merged: Record<string, unknown>, incoming: Record<string, unknown>, domain: SettingsDomainName) {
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
}

export function getSettingsDomainRevisionRow(txnDb: DatabaseSync, userId: unknown, domain: SettingsDomainName) {
    try {
        return txnDb.prepare(`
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
}

function prepareSettingsDomainUpsert(txnDb: DatabaseSync) {
    return txnDb.prepare(`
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
}

export function upsertSettingsDomainRow(
    txnDb: DatabaseSync,
    { userId, domain, revision, merged, nowMs }: { userId: unknown; domain: SettingsDomainName; revision: number; merged: Record<string, unknown>; nowMs: unknown },
) {
    const domainSlice = extractSettingsDomainPayload(merged, domain);
    const domainJson = stableSettingsPayloadJson(domainSlice);
    const domainHash = hashSettingsPayload(domainJson);
    prepareSettingsDomainUpsert(txnDb).run(String(userId), domain, revision, domainJson, domainHash, Number(nowMs));
}

// Seed any unmaterialized sibling domains at revision 1 without bumping existing ones.
export function seedMissingSiblingSettingsDomains(
    txnDb: DatabaseSync,
    { userId, domain, merged, nowMs }: { userId: unknown; domain: SettingsDomainName; merged: Record<string, unknown>; nowMs: unknown },
) {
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
}
