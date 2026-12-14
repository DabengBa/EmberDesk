import type { DatabaseSync } from 'node:sqlite';

export type WriteKey = { sessionId: string; operationId: string };
export type IntentKey = { sessionId: string; intentId: string };
export type SessionKey = { sessionId: string };
export type WriteParams = WriteKey & { kind: string; target?: string | null };
export type FinishWriteParams = WriteKey & { outcome: string };
export type FinishIntentParams = IntentKey & { outcome: string; areas?: Record<string, string>; warnings?: string[] };
export type Target = Record<string, string | boolean>;
export type WriteExecution<T> = { outcome: string; value: T };
export type IntentExecution<T> = WriteExecution<T> & { areas?: Record<string, string>; warnings?: string[] };

// Each database belongs to one authenticated user. These records deliberately
// contain resource identifiers and result codes, never card or chat contents.
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
export const WRITE_KINDS = new Set(['card', 'chat', 'world']);
export const WRITE_OUTCOMES = new Set(['committed', 'not_committed', 'unknown']);
export const INTENT_OUTCOMES = new Set(['completed', 'unknown_partial']);
const AREA_OUTCOMES = new Set(['not_attempted', 'unchanged', 'committed', 'not_committed', 'unknown']);
const WARNINGS = new Set(['card_projection_failed', 'chat_projection_failed', 'world_projection_failed', 'world_book_snapshot_not_confirmed']);

export function requireId(id: string) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
        throw new TypeError('Invalid workspace write identifier');
    }
}

export function requireSession(db: DatabaseSync, sessionId: string) {
    requireId(sessionId);
    const session = db.prepare('SELECT status FROM workspace_write_sessions WHERE session_id = ?').get(sessionId);
    if (!session) {
        throw new Error('Workspace write session does not exist');
    }
    return session;
}

export function validateTarget(target: Target) {
    if (!target || typeof target !== 'object' || Array.isArray(target)) {
        throw new TypeError('Invalid replacement target');
    }
    const result: Target = {};
    for (const key of ['avatar', 'chat', 'world']) {
        const value = target[key];
        if (typeof value !== 'string' || value.length > 1024 || value.includes('\0')) {
            throw new TypeError(`Invalid replacement target ${key}`);
        }
        result[key] = value;
    }
    if (!result.avatar) {
        throw new TypeError('Missing replacement target avatar');
    }
    for (const key of ['card', 'chatSelected', 'worldSelected']) {
        if (typeof target[key] !== 'boolean') {
            throw new TypeError(`Invalid replacement target ${key}`);
        }
        result[key] = target[key];
    }
    return result;
}

export function validateResult(areas: Record<string, string> | undefined, warnings: string[] | undefined) {
    const result: { areas: Record<string, string>; warnings: string[] } = { areas: {}, warnings: [] };
    if (areas !== undefined) {
        if (!areas || typeof areas !== 'object' || Array.isArray(areas)) {
            throw new TypeError('Invalid replacement result');
        }
        for (const key of ['card', 'chat', 'worldBook']) {
            if (areas[key] !== undefined) {
                if (!AREA_OUTCOMES.has(areas[key])) {
                    throw new TypeError('Invalid replacement area result');
                }
                result.areas[key] = areas[key];
            }
        }
    }
    if (warnings !== undefined) {
        if (!Array.isArray(warnings) || warnings.some(warning => !WARNINGS.has(warning))) {
            throw new TypeError('Invalid replacement warnings');
        }
        result.warnings = [...new Set(warnings)];
    }
    return result;
}

export function readWrite(db: DatabaseSync, sessionId: string, operationId: string) {
    const row = db.prepare(`
        SELECT operation_id, kind, target, status, outcome
        FROM workspace_write_operations WHERE session_id = ? AND operation_id = ?
    `).get(sessionId, operationId);
    return row ? { operationId: row.operation_id, kind: row.kind, target: row.target, status: row.status, outcome: row.outcome } : null;
}

export function readIntent(db: DatabaseSync, sessionId: string, intentId: string) {
    const row = db.prepare(`
        SELECT intent_id, target_json, status, outcome, result_json, acknowledged
        FROM character_replace_intents WHERE session_id = ? AND intent_id = ?
    `).get(sessionId, intentId);
    if (!row) return null;
    const operationIds = db.prepare(`
        SELECT operation_id FROM character_replace_intent_writes
        WHERE session_id = ? AND intent_id = ? ORDER BY operation_id
    `).all(sessionId, intentId).map(item => item.operation_id);
    return {
        intentId: row.intent_id,
        target: row.target_json ? JSON.parse(row.target_json as string) : null,
        status: row.status,
        outcome: row.outcome,
        result: row.result_json ? JSON.parse(row.result_json as string) : null,
        acknowledged: !!row.acknowledged,
        operationIds,
    };
}

export function requireIntent(db: DatabaseSync, sessionId: string, intentId: string) {
    requireSession(db, sessionId);
    requireId(intentId);
    const intent = readIntent(db, sessionId, intentId);
    if (!intent) throw new Error('Replacement intent does not exist');
    return intent;
}

export function hasUnresolvedIntentWrites(db: DatabaseSync, sessionId: string, intentId: string) {
    return !!db.prepare(`
        SELECT 1 FROM character_replace_intent_writes AS linked
        LEFT JOIN workspace_write_operations AS operation
            ON operation.session_id = linked.session_id AND operation.operation_id = linked.operation_id
        WHERE linked.session_id = ? AND linked.intent_id = ?
            AND (operation.status IS NULL OR operation.status = 'running')
        LIMIT 1
    `).get(sessionId, intentId);
}

export function fenceUnseenSessionWrites(db: DatabaseSync, sessionId: string, now: number) {
    db.prepare(`
        INSERT INTO workspace_write_operations
            (session_id, operation_id, status, created_at_ms, updated_at_ms)
        SELECT linked.session_id, linked.operation_id, 'cancelled', ?, ?
        FROM character_replace_intent_writes AS linked
        LEFT JOIN workspace_write_operations AS operation
            ON operation.session_id = linked.session_id AND operation.operation_id = linked.operation_id
        WHERE linked.session_id = ? AND operation.operation_id IS NULL
    `).run(now, now, sessionId);
}
