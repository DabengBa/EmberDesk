import path from 'node:path';
import fs from 'node:fs';

import { SECRETS_FILE, SECRET_KEYS } from './endpoints/secrets.ts';
import { canonicalSqliteManager, resolveCanonicalDatabasePath } from './canonical-sqlite.ts';
import { exportCanonicalStorageToFiles } from './canonical-sqlite-export.ts';
import { getUserDirectories } from './user-directories.ts';

/**
 * Staging helpers for `createBackupArchive`.
 *
 * These functions are intentionally kept separate from the response/stream
 * handling in `user-backup.ts` so the staging work is easy to reason about.
 * Every helper mutates only the staged tree; the live user data root is never
 * changed. Error and side-effect order matches the original inline staging.
 */

/**
 * Recursively merges canonical export files into the staged archive tree,
 * replacing only symlinks that collide with canonical output. All other
 * symlinks keep the original no-follow archive behavior.
 */
export function mergeCanonicalExport(source: string, destination: string): void {
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
        const from = path.join(source, entry.name);
        const to = path.join(destination, entry.name);
        let existing;
        try { existing = fs.lstatSync(to); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
        if (existing?.isSymbolicLink()) fs.unlinkSync(to);
        if (entry.isDirectory()) {
            fs.mkdirSync(to, { recursive: true });
            mergeCanonicalExport(from, to);
        } else {
            fs.copyFileSync(from, to);
        }
    }
}

/**
 * Removes credential-bearing keys from settings/presets JSON in the staged
 * tree. Ordinary settings and connection metadata are retained.
 */
function createSettingsScrubber(): (value: unknown) => unknown {
    const safeSecretKeys = new Set([SECRET_KEYS.LIBRE_URL, SECRET_KEYS.LINGVA_URL, SECRET_KEYS.ONERING_URL, SECRET_KEYS.DEEPLX_URL]);
    const credentialKeys = new Set([...Object.values(SECRET_KEYS).filter(key => !safeSecretKeys.has(key)), 'api_key_openai_fallback', 'proxy_password', 'custom_include_headers']);
    const scrub = (item: unknown): unknown => {
        if (Array.isArray(item)) return item.map(scrub);
        if (!item || typeof item !== 'object') return item;
        return Object.fromEntries(Object.entries(item)
            .filter(([key]) => !credentialKeys.has(key) && !key.startsWith('api_key_'))
            .map(([key, child]) => [key, scrub(child)]));
    };
    return scrub;
}

/**
 * Walks the staged tree and sanitizes settings/presets JSON files.
 * Unparseable settings are removed; other errors propagate.
 */
function sanitizeStagedSettings(directory: string, scrub: (value: unknown) => unknown, inPresets = false): void {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const item = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            sanitizeStagedSettings(item, scrub, inPresets || entry.name === 'OpenAI Settings');
        } else if (entry.isFile() && (inPresets || /^settings(?:[._-].*)?\.json$/i.test(entry.name)) && entry.name.endsWith('.json')) {
            try {
                const parsed = JSON.parse(fs.readFileSync(item, 'utf8'));
                fs.writeFileSync(item, JSON.stringify(scrub(parsed), null, 2));
            } catch (error) {
                // Unparseable settings cannot be safely scrubbed.
                if (error instanceof SyntaxError) fs.unlinkSync(item);
                else throw error;
            }
        }
    }
}

/**
 * Stages the user data root into a temporary directory: copies the tree,
 * overlays canonical SQLite exports, and sanitizes settings. Returns the
 * staged directory. On error the caller cleans up through its try/catch.
 */
export function stageUserExport(handle: string, temporary: string, directories: ReturnType<typeof getUserDirectories>): string {
    const staging = path.join(temporary, 'archive');
    const canonical = path.join(temporary, 'canonical');
    const sourceRoot = fs.realpathSync(directories.root);
    fs.cpSync(sourceRoot, staging, {
        recursive: true,
        verbatimSymlinks: true,
        filter(source) {
            const relative = path.relative(sourceRoot, source).split(path.sep).join('/');
            return relative !== 'storage' && relative !== SECRETS_FILE && !/^backups\/secrets_migration_.*\.json$/.test(relative);
        },
    });
    const { dbPath } = resolveCanonicalDatabasePath(directories);
    if (fs.existsSync(dbPath)) {
        fs.mkdirSync(canonical);
        // Preserve existing avatar image bytes for the exporter without
        // following a link in the source or in the staged tree.
        if (fs.existsSync(directories.characters) && !fs.lstatSync(directories.characters).isSymbolicLink()) {
            fs.cpSync(directories.characters, path.join(canonical, path.relative(directories.root, directories.characters)), {
                recursive: true,
                filter: source => !fs.lstatSync(source).isSymbolicLink(),
            });
        }
        const db = canonicalSqliteManager.open({ handle, directories, featureFlags: { enabled: true } });
        const result = exportCanonicalStorageToFiles({ db: db!, directories, handle, outDir: canonical, sliceKeys: ['characters', 'world_info', 'settings', 'chats', 'managed_media', 'presets'] });
        if (!result.ok) throw new Error('Canonical user export failed');

        // Replace only links that collide with canonical output; all other
        // links keep the original no-follow archive behavior.
        mergeCanonicalExport(canonical, staging);
    }

    // Settings and presets from both canonical export and older on-disk
    // copies may predate migration to the secret store. Sanitize only the
    // staged copies, retaining ordinary settings and connection metadata.
    const scrub = createSettingsScrubber();
    sanitizeStagedSettings(staging, scrub);
    return staging;
}
