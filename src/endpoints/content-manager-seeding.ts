import fs from 'node:fs';
import path from 'node:path';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import { setPermissionsSync } from '../util.ts';
import { resolveWorldProjectionPath } from '../canonical-world-info-projection.ts';
import {
    canonicalSqliteManager,
    resolveCanonicalDatabasePath,
    withCanonicalTransaction,
} from '../canonical-sqlite.ts';
import { runCanonicalMigrations } from '../canonical-sqlite-migrations.ts';
import { getCanonicalStorageSlice } from '../canonical-storage-slice-registry.ts';
import { ensureCanonicalPreset, PRESETS_OPENAI_API_ID } from './presets-store.ts';
import { invalidateDirectory } from './settings-cache.ts';

import type { ContentItem, CONTENT_TYPES } from './content-manager.ts';

type Directories = import('../user-types.ts').UserDirectoryList;
type WorldSeedState = { state: string; db: import('node:sqlite').DatabaseSync | null };
type SeedConfig = {
    contentItem: ContentItem;
    contentPath: string;
    targetPath: string;
    contentTarget: string;
    directories: Directories;
    worldSeedState: WorldSeedState;
    contentLog: string[];
};

function openSeedWorldDatabase(directories: Directories) {
    const { dbPath } = resolveCanonicalDatabasePath(directories);
    const missing = !fs.existsSync(dbPath);
    const db = canonicalSqliteManager.open({
        handle: path.basename(path.resolve(directories.root)),
        directories,
        featureFlags: { enabled: true, strict: false },
    });
    if (!db) {
        return { state: 'unavailable', db: null };
    }
    if (missing && !runCanonicalMigrations(db).ok) return { state: 'unavailable', db: null };

    return { state: 'open', db };
}

function getWorldSeedState(directories: Directories, cache: { current: WorldSeedState | null }) {
    if (!cache.current) {
        const opened = openSeedWorldDatabase(directories);
        cache.current = { state: opened.state, db: opened.db };
    }
    return cache.current;
}

function seedWorldFile({ contentItem, contentPath, targetPath, contentTarget, directories, worldSeedState, contentLog }: SeedConfig) {
    const seedResult = seedWorldContentItem({
        db: worldSeedState.db,
        dbState: worldSeedState.state,
        contentPath,
        targetPath,
        directories,
    });
    if (seedResult === 'blocked') {
        console.warn(`Content file ${contentItem.filename} is blocked by unavailable canonical world storage`);
        return { added: false };
    }
    if (seedResult === 'tombstone' || seedResult === 'pending') {
        contentLog.push(contentItem.filename);
        console.warn(`Content file ${contentItem.filename} was not seeded because the world is ${seedResult}`);
        return { added: false };
    }
    contentLog.push(contentItem.filename);
    if (seedResult === 'added') {
        return { added: true, target: contentTarget };
    }
    console.warn(`Content file ${contentItem.filename} already exists in ${contentTarget}`);
    return { added: false };
}

/**
 * Publishes one world file under the canonical writer lock so a concurrent
 * delete tombstone cannot be resurrected. Returns `added`, `exists`,
 * `tombstone`, `pending`, or `blocked`; `blocked` must not consume the
 * content log entry.
 */
function seedWorldContentItem({ db, dbState, contentPath, targetPath, directories }: { db: import('node:sqlite').DatabaseSync | null; dbState: string; contentPath: string; targetPath: string; directories: Directories }) {
    if (dbState === 'unavailable') {
        return 'blocked';
    }

    try {
        return withCanonicalTransaction(db as import('node:sqlite').DatabaseSync, txn => {
            const booksTable = txn.prepare(
                'SELECT name FROM sqlite_master WHERE type = \'table\' AND name = \'world_books\'',
            ).get();
            const intentsTable = txn.prepare(
                'SELECT name FROM sqlite_master WHERE type = \'table\' AND name = \'world_info_projection_repairs\'',
            ).get();
            if (!booksTable || !intentsTable) {
                return 'blocked';
            }

            const name = path.parse(targetPath).name;
            fs.mkdirSync(directories.worlds, { recursive: true });
            const resolved = resolveWorldProjectionPath(txn, directories, name);
            const pathIntent = txn.prepare(`
                SELECT repair_key FROM world_info_projection_repairs
                WHERE repair_key = ? AND resolved_at_ms IS NULL
            `).get(resolved.key);
            if (pathIntent) return 'blocked';
            const row = txn.prepare('SELECT deleted_at_ms FROM world_books WHERE name = ?').get(name);
            if (row && row.deleted_at_ms != null) {
                return 'tombstone';
            }
            if (row) return 'blocked';
            const pending = txn.prepare(
                'SELECT repair_key FROM world_info_projection_repairs WHERE world_name = ? AND resolved_at_ms IS NULL LIMIT 1',
            ).get(name);
            if (pending) {
                return 'pending';
            }
            if (fs.existsSync(targetPath)) {
                return 'exists';
            }

            fs.mkdirSync(path.dirname(targetPath), { recursive: true });
            fs.cpSync(contentPath, targetPath, { recursive: true, force: false });
            setPermissionsSync(targetPath);
            return 'added';
        });
    } catch {
        return 'blocked';
    }
}

export function seedContent(contentIndex: ContentItem[], contentLogPath: string, resolveTarget: (type: string) => string | null, contentTypes: typeof CONTENT_TYPES, forceCategories?: string[], directories: Directories | null = null) {
    let anyContentAdded = false;
    const contentLog = getContentLog(contentLogPath);
    const affectedTargets = new Set<string>();
    const worldSeedCache: { current: WorldSeedState | null } = { current: null };

    for (const contentItem of contentIndex) {
        if (contentLog.includes(contentItem.filename) && !forceCategories?.includes(contentItem.type)) {
            continue;
        }

        if (!contentItem.folder) {
            console.warn(`Content file ${contentItem.filename} has no parent folder`);
            continue;
        }

        const contentPath = path.join(contentItem.folder as string, contentItem.filename);

        if (!fs.existsSync(contentPath)) {
            console.warn(`Content file ${contentItem.filename} is missing`);
            continue;
        }

        const contentTarget = resolveTarget(contentItem.type);

        if (!contentTarget) {
            console.warn(`Content file ${contentItem.filename} has unknown type ${contentItem.type}`);
            continue;
        }

        const basePath = path.parse(contentItem.filename).base;
        const targetPath = path.join(contentTarget, basePath);

        if (contentItem.type === contentTypes.WORLD && directories) {
            const worldSeedState = getWorldSeedState(directories, worldSeedCache);
            const result = seedWorldFile({
                contentItem,
                contentPath,
                targetPath,
                contentTarget,
                directories,
                worldSeedState,
                contentLog,
            });
            if (result.added) {
                anyContentAdded = true;
                affectedTargets.add(result.target as string);
            }
            continue;
        }

        contentLog.push(contentItem.filename);

        if (fs.existsSync(targetPath)) {
            console.warn(`Content file ${contentItem.filename} already exists in ${contentTarget}`);
            continue;
        }

        fs.mkdirSync(contentTarget, { recursive: true });
        fs.cpSync(contentPath, targetPath, { recursive: true, force: false });
        setPermissionsSync(targetPath);
        anyContentAdded = true;
        affectedTargets.add(contentTarget);
    }

    writeFileAtomicSync(contentLogPath, contentLog.join('\n'));
    return { anyContentAdded, affectedTargets };
}

/**
 * Seeds `openai_preset` content items into canonical `preset_documents`.
 * Preserves the file-seeding contract: content.log marks the item consumed so
 * a preset the user deleted is not resurrected on the next content check, and
 * `ensureCanonicalPreset` only inserts when the name is absent.
 * @returns {boolean} Whether any preset was seeded
 */
export function seedCanonicalPresetsForUser(contentIndex: ContentItem[], contentLogPath: string, directories: Directories, forceCategories: string[], contentTypes: typeof CONTENT_TYPES) {
    const presetItems = contentIndex.filter(item => item.type === contentTypes.OPENAI_PRESET);
    if (presetItems.length === 0) {
        return false;
    }

    const slice = getCanonicalStorageSlice('presets');
    const featureFlags = slice.getFeatureFlags();
    if (!featureFlags.enabled) {
        console.warn('Skipping preset content seeding: canonical storage is disabled');
        return false;
    }

    const handle = path.basename(path.resolve(directories.root));

    const db = canonicalSqliteManager.open({
        handle,
        directories,
        featureFlags: { enabled: true, strict: !!featureFlags.strict },
    });
    if (!db) {
        console.warn('Skipping preset content seeding: canonical storage is unavailable');
        return false;
    }
    if (!runCanonicalMigrations(db, { strict: !!featureFlags.strict }).ok) {
        console.warn('Skipping preset content seeding: canonical migrations are blocked');
        return false;
    }

    const contentLog = getContentLog(contentLogPath);
    let anyAdded = false;
    for (const contentItem of presetItems) {
        if (contentLog.includes(contentItem.filename) && !forceCategories?.includes(contentItem.type)) {
            continue;
        }
        const contentPath = path.join(contentItem.folder as string, contentItem.filename);
        if (!fs.existsSync(contentPath)) {
            console.warn(`Content file ${contentItem.filename} is missing`);
            continue;
        }
        let payload;
        try {
            payload = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
        } catch {
            console.warn(`Content file ${contentItem.filename} is not valid JSON`);
            continue;
        }
        const name = path.parse(contentItem.filename).name;
        const result = ensureCanonicalPreset(db, {
            apiId: PRESETS_OPENAI_API_ID,
            name,
            payload,
            source: 'seed',
        });
        contentLog.push(contentItem.filename);
        if (result.inserted) {
            anyAdded = true;
        }
    }
    writeFileAtomicSync(contentLogPath, contentLog.join('\n'));
    return anyAdded;
}

export async function seedContentForUser(contentIndex: ContentItem[], directories: Directories, forceCategories: string[], contentTypes: typeof CONTENT_TYPES, resolveUserTarget: (type: string, directories: Directories) => string | null) {
    if (!fs.existsSync(directories.root)) {
        fs.mkdirSync(directories.root, { recursive: true });
    }

    const contentLogPath = path.join(directories.root, 'content.log');
    const fileItems = contentIndex.filter(item => item.type !== contentTypes.OPENAI_PRESET);
    const { anyContentAdded, affectedTargets } = seedContent(
        fileItems,
        contentLogPath,
        (type) => resolveUserTarget(type, directories),
        contentTypes,
        forceCategories,
        directories,
    );
    const anyPresetsAdded = seedCanonicalPresetsForUser(contentIndex, contentLogPath, directories, forceCategories, contentTypes);
    for (const dir of affectedTargets) {
        invalidateDirectory(dir);
    }
    return anyContentAdded || anyPresetsAdded;
}

export async function seedGlobalContent(contentIndex: ContentItem[], resolveGlobalTarget: (type: string) => string | null) {
    const contentLogPath = path.join(globalThis.DATA_ROOT, 'content.log');
    const { anyContentAdded } = seedContent(contentIndex, contentLogPath, resolveGlobalTarget, {} as typeof CONTENT_TYPES);
    return anyContentAdded;
}

function getContentLog(contentLogPath: string) {
    if (!fs.existsSync(contentLogPath)) {
        return [];
    }

    const contentLogText = fs.readFileSync(contentLogPath, 'utf8');
    return contentLogText.split('\n');
}
