import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

import { withCanonicalTransaction } from '../canonical-sqlite.ts';
import { syncSettingsDomainsInTransaction } from './settings-store-domains.ts';
import { getCanonicalSettingsDocument, hashSettingsPayload, stableSettingsPayloadJson } from './settings-store-payload.ts';
import type { MediaOptions, PowerUserView } from './settings-store-payload.ts';

// The caller owns the transaction; enforce avatar key uniqueness across grants here.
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
