import crypto from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { toSafeString } from '../object-utils.ts';

// Views describe existing unchecked JSON access, not runtime validation.
export type PowerUserView = {
    external_media_allowed_overrides?: unknown[];
    external_media_forbidden_overrides?: unknown[];
    external_media_authorization_canonical_ids?: Record<string, SQLInputValue>;
};
export type SettingsPayloadView = { power_user?: PowerUserView };
export type UserOptions = { userId?: unknown };
export type MediaOptions = UserOptions & { characterId?: string; canonicalId?: SQLInputValue; allowed?: unknown; newCharacterId?: string | null };
export type UpsertOptions = UserOptions & { payload?: unknown; expectedRevision?: unknown; nowMs?: unknown; payloadJson?: unknown; preserveMediaAuthorization?: boolean };
export type DomainUpsertOptions = UserOptions & { domain?: unknown; payload?: unknown; expectedDomainRevision?: unknown; nowMs?: unknown; preserveMediaAuthorization?: boolean };
export type SnapshotOptions = UserOptions & { sourceRevision?: unknown; payload?: unknown; payloadJson?: string | null; name?: unknown; nowMs?: unknown; id?: string | null };

export function parseRequiredJson(value: unknown, fieldName: string): SettingsPayloadView {
    if (typeof value !== 'string') {
        throw new Error(`${fieldName} must be a JSON string`);
    }
    try {
        return JSON.parse(value);
    } catch (error) {
        throw new Error(`${fieldName} is not valid JSON: ${String((error as { message?: unknown } | null | undefined)?.message ?? error)}`);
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


export function getSettingsDocumentRow(db: DatabaseSync, userId: unknown) {
    let row = null;
    try {
        row = db.prepare(`
            SELECT user_id, revision, payload_json, content_hash, updated_at_ms
            FROM settings_documents
            WHERE user_id = ?
        `).get(String(userId));
    } catch (error) {
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_documents')) {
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

export function settingsDocumentRevisionConflict(existing: ReturnType<typeof getSettingsDocumentRow>) {
    const currentRevision = existing ? Number(existing.revision) : 0;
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

export function insertSettingsDocumentRow(
    txnDb: DatabaseSync,
    { userId, revision, payloadJson, contentHash, nowMs }: { userId: unknown; revision: number; payloadJson: string; contentHash: string; nowMs: unknown },
) {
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
        revision,
        payloadJson,
        contentHash,
        Number(nowMs),
    );
}

const MEDIA_AUTHORIZATION_KEYS = ['external_media_allowed_overrides', 'external_media_forbidden_overrides', 'external_media_authorization_canonical_ids'] as const;

export function preserveMediaAuthorizationFields(target: SettingsPayloadView, current: SettingsPayloadView, alwaysNormalizeTarget: boolean) {
    const isPlainObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
    let power = target.power_user;
    if (!isPlainObject(power)) {
        const hasPreservedField = MEDIA_AUTHORIZATION_KEYS.some(key => Object.hasOwn(current.power_user ?? {}, key));
        if (!alwaysNormalizeTarget && !hasPreservedField) {
            return;
        }
        power = {};
        target.power_user = power;
    }
    const targetPower = power as Record<string, unknown>;
    const currentPower = current.power_user;
    for (const key of MEDIA_AUTHORIZATION_KEYS) {
        if (Object.hasOwn(currentPower ?? {}, key)) {
            targetPower[key] = (currentPower as PowerUserView)[key];
        } else {
            delete targetPower[key];
        }
    }
}
