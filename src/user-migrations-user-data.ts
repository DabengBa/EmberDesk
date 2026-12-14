import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_USER } from './constants.ts';
import { color } from './util.ts';
import { notice } from './runtime-log.ts';
import { getUserDirectories } from './user-directories.ts';
import { applyCanonicalPragmas, resolveCanonicalDatabasePath } from './canonical-sqlite.ts';
import { runCanonicalMigrations } from './canonical-sqlite-migrations.ts';
import { upsertCanonicalSettingsDocument } from './endpoints/settings-store.ts';

/** Migration descriptor for a directory or file moved into the data root. */
export type UserDataMigration = { old: string; new: string; file: boolean };

/** Returns the ordered map of legacy paths to user-directory destinations. */
export function buildUserDataMigrationMap(publicDirectory: string, userDirectories: ReturnType<typeof getUserDirectories>): UserDataMigration[] {
    return [
        {
            old: path.join(publicDirectory, 'assets'),
            new: userDirectories.assets,
            file: false,
        },
        {
            old: path.join(publicDirectory, 'backgrounds'),
            new: userDirectories.backgrounds,
            file: false,
        },
        {
            old: path.join(publicDirectory, 'characters'),
            new: userDirectories.characters,
            file: false,
        },
        {
            old: path.join(publicDirectory, 'chats'),
            new: userDirectories.chats,
            file: false,
        },
        {
            old: path.join(publicDirectory, 'OpenAI Settings'),
            new: userDirectories.openAI_Settings,
            file: false,
        },
        {
            old: path.join(publicDirectory, 'User Avatars'),
            new: userDirectories.avatars,
            file: false,
        },

        {
            old: path.join(process.cwd(), 'thumbnails'),
            new: userDirectories.thumbnails,
            file: false,
        },
        {
            old: path.join(process.cwd(), 'secrets.json'),
            new: path.join(userDirectories.root, 'secrets.json'),
            file: true,
        },
    ];
}
/** Backs up and removes one legacy path, preserving the original cp/rm order. */
export function migrateUserDataEntry(migration: UserDataMigration, backupDirectory: string): void {
    if (!fs.existsSync(migration.old)) {
        notice(color.yellow(`Skipping migration of ${migration.old} as it does not exist.`));
        return;
    }
    if (migration.file) {
        // Copy the file to the new location
        fs.cpSync(migration.old, migration.new, { force: true });
        // Move the file to the backup location
        fs.cpSync(migration.old, path.join(backupDirectory, path.basename(migration.old)), { recursive: true, force: true });
        fs.rmSync(migration.old, { recursive: true, force: true });
    } else {
        // Copy the directory to the new location
        fs.cpSync(migration.old, migration.new, { recursive: true, force: true });
        // Move the directory to the backup location
        fs.cpSync(migration.old, path.join(backupDirectory, path.basename(migration.old)), { recursive: true, force: true });
        fs.rmSync(migration.old, { recursive: true, force: true });
    }
}

/** Migrates legacy `public/settings.json` into canonical storage and backup. */
export function migrateLegacySettings(publicDirectory: string, userDirectories: ReturnType<typeof getUserDirectories>, backupDirectory: string, errors: string[]): void {
    const legacySettingsPath = path.join(publicDirectory, 'settings.json');
    if (!fs.existsSync(legacySettingsPath)) return;

    notice(`Migrating ${legacySettingsPath} to canonical settings storage...`);
    try {
        const payload = JSON.parse(fs.readFileSync(legacySettingsPath, 'utf8'));
        if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('settings root must be a JSON object');
        }
        const { storageRoot, dbPath } = resolveCanonicalDatabasePath(userDirectories);
        fs.mkdirSync(storageRoot, { recursive: true });
        const db = new DatabaseSync(dbPath);
        try {
            applyCanonicalPragmas(db);
            const migrationStatus = runCanonicalMigrations(db);
            if (!migrationStatus.ok) {
                throw new Error(`canonical migrations failed: ${(migrationStatus as typeof migrationStatus & { reason?: string }).reason ?? 'unknown'}`);
            }
            const saved = upsertCanonicalSettingsDocument(db, { userId: DEFAULT_USER.handle, payload, expectedRevision: 0 });
            if (!saved.ok) {
                notice(color.yellow('Canonical settings document already exists; keeping it.'));
            }
        } finally {
            db.close();
        }
        fs.cpSync(legacySettingsPath, path.join(backupDirectory, path.basename(legacySettingsPath)), { force: true });
        fs.rmSync(legacySettingsPath, { force: true });
    } catch (error) {
        console.error(color.red(`Error migrating ${legacySettingsPath}:`), (error as Error).message);
        errors.push(legacySettingsPath);
    }
}
