import { setPath, toSafeString } from '../object-utils.ts';

import { ensureCanonicalSliceBackend } from '../canonical-backend.ts';
import { getCanonicalStorageStatus, openCanonicalDatabase } from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getPersistedCanonicalAuditStatus } from '../canonical-sqlite-shadow-import.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { convertWorldInfoToCharacterBook } from './character-card-v2.ts';
import { getCanonicalCharacter, listCanonicalCharacters } from './character-store.ts';
import { getCanonicalWorldInfoBook } from './world-info-store.ts';
import { statCharacterSnapshotFile } from './character-file-snapshot.ts';
import { toShallow } from './character-card-helpers.ts';
import { processCharacter } from './characters-image.ts';
import {
    ensureCharacterBackend,
    getCanonicalCharacterFeatureFlags,
} from './characters-backend.ts';
import type { UserDirectoryList } from '../user-types.ts';

/**
 * Re-resolves the linked World Info book into `data.character_book` on
 * canonical payloads. Snapshots persist only the card-native embedded book,
 * so the authoritative world_info slice is consulted at serve time.
 * Best-effort: a blocked or unavailable world_info slice leaves the stored
 * payload untouched.
 *
 * @param {object|object[]} payloads Canonical character payload(s), mutated in place
 * @param {{ db: object, directories: object, handle: string|null }} context
 */
async function hydrateCanonicalCharacterBooks(payloads: object | object[], { db, directories, handle }: { db: import('node:sqlite').DatabaseSync; directories: UserDirectoryList; handle: string | null }) {
    const list = (Array.isArray(payloads) ? payloads : [payloads]) as { world?: unknown; data?: { extensions?: { world?: unknown } } }[];
    const linked = list.filter(payload => toSafeString(payload?.data?.extensions?.world ?? payload?.world ?? '').trim());
    if (!linked.length) {
        return;
    }

    try {
        await ensureCanonicalSliceBackend('world_info', directories, handle);
    } catch (error) {
        console.warn('Canonical World Info init failed; serving stored character_book.', error);
        return;
    }

    for (const payload of linked) {
        const worldName = toSafeString(payload?.data?.extensions?.world ?? payload?.world ?? '').trim();
        let book;
        try {
            book = getCanonicalWorldInfoBook(db, worldName) as { originalData?: unknown; entries?: Parameters<typeof convertWorldInfoToCharacterBook>[1] } | null;
        } catch (error) {
            console.warn(`Canonical World Info lookup failed for ${worldName}:`, error);
            continue;
        }
        if (!book) {
            continue;
        }
        if (book.originalData) {
            setPath(payload, 'data.character_book', book.originalData);
        }
        if (book.entries) {
            setPath(payload, 'data.character_book', convertWorldInfoToCharacterBook(worldName, book.entries));
        }
    }
}

/** @returns {import('./character-read-service.ts').CharacterReadDependencies} */

/** @returns {import('./character-read-service.ts').CharacterReadDependencies} */
export function createCharacterReadDependencies() {
    return {
        getCanonicalSqliteFeatureFlags: getCanonicalCharacterFeatureFlags,
        getCanonicalStorageStatus,
        openCanonicalDatabase,
        runCanonicalMigrations,
        getCanonicalAuditStatus: ({ db }: { db: import('node:sqlite').DatabaseSync }) => getPersistedCanonicalAuditStatus(db, {
            scope: getCanonicalStorageSlice('characters').auditScope,
        }),
        ensureCanonicalBackend: ensureCharacterBackend,
        resolveCanonicalCharacterBooks: hydrateCanonicalCharacterBooks,
        listCanonicalCharacters,
        getCanonicalCharacter,
        processCharacter,
        statCharacterFile: statCharacterSnapshotFile,
        toShallow,
        warn: console.warn,
    };
}

/**
 * @param {{ bustCache?: import('./character-write-service.ts').CharacterWriteDependencies['bustCache'] }} [options]
 * @returns {import('./character-write-service.ts').DeleteCharacterOptions['dependencies']}
 */
