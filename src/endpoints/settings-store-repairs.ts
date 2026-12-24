import type { DatabaseSync } from 'node:sqlite';
import type { UserOptions } from './settings-store-payload.ts';

import { parseRequiredJson } from './settings-store-payload.ts';
import { toSafeString } from '../object-utils.ts';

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
        toSafeString(reason ?? ''),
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
        if (toSafeString((error as { message?: unknown } | null | undefined)?.message ?? '').includes('no such table: settings_projection_repairs')) {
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
