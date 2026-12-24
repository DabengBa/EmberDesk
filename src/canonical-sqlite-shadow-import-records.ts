import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';

import { withCanonicalTransaction } from './canonical-sqlite.ts';
import type { runCanonicalMigrations } from './canonical-sqlite-migrations.ts';
import {
    calculateCharacterChatStats,
    getCharacterChatDirectory,
} from './endpoints/character-file-snapshot.ts';
import { calculateCanonicalCharacterChatStats } from './endpoints/canonical-chat-store.ts';
import { getCanonicalSliceProjectionMode } from './storage-feature-flags.ts';
import { normalizeCanonicalCharacterPayload } from './endpoints/character-store.ts';
import { uuidv4 } from './util.ts';
import { toSafeString } from './object-utils.ts';

export type Directories = { root: string; characters: string; chats: string; storage?: string };
export type Payload = { name?: unknown; date_added?: unknown; world?: unknown; data?: { extensions?: { world?: unknown } } };
export type SnapshotRow = { avatar: string; fullPayload: Payload; shallowPayload: Payload; sourceMtimeMs?: number; sourceHash?: string };
export type StoredRow = Record<string, SQLOutputValue> & { id: string };
export type CharacterRecord = ReturnType<typeof buildCanonicalCharacterRecord>;
export type ChatStatsRecord = ReturnType<typeof buildCanonicalChatStatsRecord>;
export type MigrationStatus = ReturnType<typeof runCanonicalMigrations>;
export type ImportEntry = { avatar_filename: string; character_id: string | null; status: string; errorMessage?: string };
export type AuditEntry = { handle: string; avatar_filename: string | null; character_id: string | null; status: string; drift_types: string[]; details: Record<string, unknown>; audited_at_ms: number };
export type AuditResult = { blocking: boolean; entries?: { status: string }[]; handle?: string | null; migrationStatus?: unknown; hasDrift?: boolean; avatarBlobMissing?: unknown; reason?: string | null; ok?: boolean; invalidatedBy?: string | null };
type SnapshotBuilder = (avatar: string, directories: Directories) => Promise<SnapshotRow>;
export type AuditOptions = { handle: string; directories: Directories; db: DatabaseSync; buildSnapshotRow: SnapshotBuilder; auditedAtMs?: number; projection?: string };
export type ImportOptions = { handle: string; directories: Directories; featureFlags: { enabled?: boolean; shadowImport?: boolean; strict?: boolean } | null | undefined; manager: { open(options: { handle: string; directories: Directories; featureFlags: { enabled: boolean; strict: boolean } }): DatabaseSync | null }; buildSnapshotRow: SnapshotBuilder; nowMs?: number };

export function listCharacterAvatarFiles(directories: Directories) {
    return fs.readdirSync(directories.characters)
        .filter(file => file.endsWith('.png'))
        .sort((left, right) => left.localeCompare(right));
}

function normalizeWorldName(snapshotRow: { fullPayload: Payload }) {
    return toSafeString(snapshotRow?.fullPayload?.data?.extensions?.world ?? snapshotRow?.fullPayload?.world ?? '').trim();
}

export function buildCanonicalCharacterRecord(snapshotRow: SnapshotRow, existingId: string | null = null) {
    const avatarFilename = snapshotRow.avatar;
    const internalName = path.parse(avatarFilename).name;
    const normalizedFullPayload = normalizeCanonicalCharacterPayload(snapshotRow.fullPayload);
    const normalizedShallowPayload = normalizeCanonicalCharacterPayload(snapshotRow.shallowPayload);
    return {
        id: existingId ?? uuidv4(),
        avatar_filename: avatarFilename,
        internal_name: internalName,
        display_name: String(normalizedFullPayload.name),
        card_json: JSON.stringify(normalizedFullPayload),
        shallow_json: JSON.stringify(normalizedShallowPayload),
        world_name: normalizeWorldName({ fullPayload: normalizedFullPayload }),
        created_at_ms: Number(normalizedFullPayload.date_added ?? snapshotRow.sourceMtimeMs ?? 0),
        updated_at_ms: Number(snapshotRow.sourceMtimeMs ?? 0),
        deleted_at_ms: null,
    };
}

export function buildCanonicalChatStatsRecord(directories: Directories, snapshotRow: SnapshotRow, characterId: string | null, nowMs: number, db: DatabaseSync | null = null) {
    let chatCount;
    let chatSize;
    let dateLastChat;
    if (db && getCanonicalSliceProjectionMode() === 'off') {
        // JSONL files are export surfaces; canonical sessions carry the stats.
        ({ chatCount, chatSize, dateLastChat } = calculateCanonicalCharacterChatStats(
            db,
            String(snapshotRow.avatar ?? '').replace('.png', ''),
        ));
    } else {
        const chatsDirectory = getCharacterChatDirectory(directories as Parameters<typeof getCharacterChatDirectory>[0], snapshotRow.avatar);
        ({ chatCount, chatSize, dateLastChat } = calculateCharacterChatStats(chatsDirectory));
    }
    return {
        character_id: characterId,
        chat_count: chatCount,
        chat_size_bytes: chatSize,
        date_last_chat_ms: dateLastChat,
        stats_updated_at_ms: nowMs,
    };
}

const CANONICAL_ROW_SELECT_SQL = `
        SELECT
            characters.id,
            characters.avatar_filename,
            characters.internal_name,
            characters.display_name,
            characters.card_json,
            characters.shallow_json,
            characters.world_name,
            characters.created_at_ms,
            characters.updated_at_ms,
            characters.deleted_at_ms,
            character_chat_stats.chat_count,
            character_chat_stats.chat_size_bytes,
            character_chat_stats.date_last_chat_ms,
            character_chat_stats.stats_updated_at_ms
        FROM characters
        LEFT JOIN character_chat_stats
            ON character_chat_stats.character_id = characters.id`;

export function getStoredCanonicalRow(db: DatabaseSync, avatarFilename: string) {
    return db.prepare(`${CANONICAL_ROW_SELECT_SQL}
        WHERE characters.avatar_filename = ?
    `).get(avatarFilename) as StoredRow | undefined;
}

export function listCanonicalRows(db: DatabaseSync) {
    return db.prepare(`${CANONICAL_ROW_SELECT_SQL}
    `).all() as StoredRow[];
}

export function isSameCharacterRecord(storedRow: StoredRow | undefined, nextCharacterRecord: CharacterRecord) {
    return storedRow
        && storedRow.id === nextCharacterRecord.id
        && storedRow.avatar_filename === nextCharacterRecord.avatar_filename
        && storedRow.internal_name === nextCharacterRecord.internal_name
        && storedRow.display_name === nextCharacterRecord.display_name
        && storedRow.card_json === nextCharacterRecord.card_json
        && storedRow.shallow_json === nextCharacterRecord.shallow_json
        && storedRow.world_name === nextCharacterRecord.world_name
        && Number(storedRow.created_at_ms) === Number(nextCharacterRecord.created_at_ms)
        && Number(storedRow.updated_at_ms) === Number(nextCharacterRecord.updated_at_ms)
        && storedRow.deleted_at_ms === nextCharacterRecord.deleted_at_ms;
}

export function isSameChatStatsRecord(storedRow: StoredRow | undefined, nextStatsRecord: ChatStatsRecord) {
    // stats_updated_at_ms is a write-time clock, not content. Ignoring it keeps re-imports idempotent.
    return storedRow
        && Number(storedRow.chat_count) === Number(nextStatsRecord.chat_count)
        && Number(storedRow.chat_size_bytes) === Number(nextStatsRecord.chat_size_bytes)
        && Number(storedRow.date_last_chat_ms) === Number(nextStatsRecord.date_last_chat_ms);
}

export function upsertCanonicalCharacter(db: DatabaseSync, characterRecord: CharacterRecord, chatStatsRecord: ChatStatsRecord) {
    withCanonicalTransaction(db, (txnDb: DatabaseSync) => {
        txnDb.prepare(`
            INSERT INTO characters (
                id,
                avatar_filename,
                internal_name,
                display_name,
                card_json,
                shallow_json,
                world_name,
                created_at_ms,
                updated_at_ms,
                deleted_at_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(avatar_filename) DO UPDATE SET
                internal_name = excluded.internal_name,
                display_name = excluded.display_name,
                card_json = excluded.card_json,
                shallow_json = excluded.shallow_json,
                world_name = excluded.world_name,
                created_at_ms = excluded.created_at_ms,
                updated_at_ms = excluded.updated_at_ms,
                deleted_at_ms = excluded.deleted_at_ms
        `).run(
            characterRecord.id,
            characterRecord.avatar_filename,
            characterRecord.internal_name,
            characterRecord.display_name,
            characterRecord.card_json,
            characterRecord.shallow_json,
            characterRecord.world_name,
            characterRecord.created_at_ms,
            characterRecord.updated_at_ms,
            characterRecord.deleted_at_ms,
        );

        txnDb.prepare(`
            INSERT INTO character_chat_stats (
                character_id,
                chat_count,
                chat_size_bytes,
                date_last_chat_ms,
                stats_updated_at_ms
            ) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(character_id) DO UPDATE SET
                chat_count = excluded.chat_count,
                chat_size_bytes = excluded.chat_size_bytes,
                date_last_chat_ms = excluded.date_last_chat_ms,
                stats_updated_at_ms = excluded.stats_updated_at_ms
        `).run(
            chatStatsRecord.character_id,
            chatStatsRecord.chat_count,
            chatStatsRecord.chat_size_bytes,
            chatStatsRecord.date_last_chat_ms,
            chatStatsRecord.stats_updated_at_ms,
        );
    });
}

export function summarizeImportResult({ handle, skipped = false, reason = null, entries, migrationStatus = null }: { handle: string; skipped?: boolean; reason?: string | null; entries: ImportEntry[]; migrationStatus?: MigrationStatus | null }) {
    const importedCount = entries.filter(entry => entry.status === 'imported').length;
    const updatedCount = entries.filter(entry => entry.status === 'updated').length;
    const unchangedCount = entries.filter(entry => entry.status === 'unchanged').length;
    const failedCount = entries.filter(entry => entry.status === 'error').length;
    return {
        ok: skipped || (failedCount === 0 && reason === null && !(migrationStatus && migrationStatus.ok === false)),
        handle,
        skipped,
        reason,
        importedCount,
        updatedCount,
        unchangedCount,
        failedCount,
        migrationStatus,
        entries,
    };
}

export function buildAuditEntry({ handle, avatarFilename, characterId, status, driftTypes, details, auditedAtMs }: { handle: string; avatarFilename: string | null; characterId: string | null; status: string; driftTypes: string[]; details: Record<string, unknown>; auditedAtMs: number }): AuditEntry {
    return {
        handle,
        avatar_filename: avatarFilename,
        character_id: characterId,
        status,
        drift_types: driftTypes,
        details,
        audited_at_ms: auditedAtMs,
    };
}

export function countEntriesByStatus(entries: { status: string }[], status: string) {
    return entries.filter(entry => entry.status === status).length;
}
