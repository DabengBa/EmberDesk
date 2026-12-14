import type { DatabaseSync } from 'node:sqlite';
import type { UserDirectoryList } from './user-types.ts';

import { withCanonicalTransaction } from './canonical-sqlite.ts';
import { invalidateCanonicalAuditStatus } from './canonical-sqlite-shadow-import.ts';
import { getCanonicalStorageSlice } from './canonical-storage-slice-registry.ts';
import {
    calculateCanonicalCharacterChatStats,
} from './endpoints/canonical-chat-store.ts';
import {
    calculateCharacterChatStats,
    getCharacterChatDirectory,
} from './endpoints/character-file-snapshot.ts';

export function rebuildCanonicalChatStats({ db, directories, avatars = null, nowMs = Date.now() }: { db: DatabaseSync; directories: UserDirectoryList; avatars?: string[] | null; nowMs?: number }) {
    const rows = db.prepare(`
        SELECT id, avatar_filename
        FROM characters
        WHERE deleted_at_ms IS NULL
        ORDER BY avatar_filename COLLATE NOCASE ASC
    `).all();
    const requested = avatars ? new Set(avatars) : null;
    const rebuilt: { avatarFilename: string; chatCount: number; chatSizeBytes: number; dateLastChatMs: number | null }[] = [];

    withCanonicalTransaction(db, txnDb => {
        for (const row of rows) {
            const avatarFilename = String(row.avatar_filename);
            if (requested && !requested.has(avatarFilename)) {
                continue;
            }

            const chatsSlice = getCanonicalStorageSlice('chats');
            const chatsFlags = chatsSlice.getFeatureFlags();
            const stats = chatsFlags.enabled && chatsFlags.writes && chatsSlice.getProjectionMode() === 'off'
                ? calculateCanonicalCharacterChatStats(db, avatarFilename.replace(/\.png$/i, ''))
                : calculateCharacterChatStats(getCharacterChatDirectory(directories, avatarFilename));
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
                row.id,
                stats.chatCount,
                stats.chatSize,
                stats.dateLastChat,
                Number(nowMs),
            );

            rebuilt.push({
                avatarFilename,
                chatCount: stats.chatCount,
                chatSizeBytes: stats.chatSize,
                dateLastChatMs: stats.dateLastChat,
            });
        }
    });

    invalidateCanonicalAuditStatus(db, {
        handle: null,
        reason: 'audit_stale_after_chat_stats_rebuild',
        source: 'canonical_repair:rebuild_chat_stats',
    });

    return {
        ok: true,
        rebuilt,
    };
}
