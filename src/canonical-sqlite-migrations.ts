import { withCanonicalTransaction } from './canonical-sqlite.ts';
import type { DatabaseSync } from 'node:sqlite';

type Migration = { version: number; name: string; sql: string };
type AppliedMigration = Pick<Migration, 'version' | 'name'>;
type MigrationOptions = { migrations?: Migration[]; strict?: boolean; nowMs?: number };
type MigrationStatus = {
    ok: boolean;
    blockedReason: string | null;
    currentVersion: number;
    targetVersion: number;
    appliedVersions: number[];
    failedVersion: number | null;
    failedName: string | null;
    errorMessage: string | null;
};

const migrationBlockers = new WeakMap<DatabaseSync, MigrationStatus>();

const SCHEMA_MIGRATIONS_TABLE_SQL = `
    CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at_ms INTEGER NOT NULL
    );
`;

const INITIAL_PHASE_ONE_SCHEMA_SQL = `
    CREATE TABLE IF NOT EXISTS characters (
        id TEXT PRIMARY KEY,
        avatar_filename TEXT NOT NULL UNIQUE,
        internal_name TEXT NOT NULL,
        display_name TEXT NOT NULL,
        card_json TEXT NOT NULL,
        shallow_json TEXT NOT NULL,
        world_name TEXT NOT NULL DEFAULT '',
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL,
        deleted_at_ms INTEGER
    );

    CREATE TABLE IF NOT EXISTS character_chat_stats (
        character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
        chat_count INTEGER NOT NULL DEFAULT 0,
        chat_size_bytes INTEGER NOT NULL DEFAULT 0,
        date_last_chat_ms INTEGER NOT NULL DEFAULT 0,
        stats_updated_at_ms INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projection_repairs (
        repair_key TEXT PRIMARY KEY,
        repair_type TEXT NOT NULL,
        character_id TEXT,
        avatar_filename TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at_ms INTEGER NOT NULL,
        updated_at_ms INTEGER NOT NULL,
        last_attempt_at_ms INTEGER,
        resolved_at_ms INTEGER
    );

    CREATE INDEX IF NOT EXISTS characters_avatar_filename_idx
        ON characters (avatar_filename);
    CREATE INDEX IF NOT EXISTS characters_display_name_idx
        ON characters (display_name);
    CREATE INDEX IF NOT EXISTS characters_world_name_idx
        ON characters (world_name);
    CREATE INDEX IF NOT EXISTS character_chat_stats_last_chat_idx
        ON character_chat_stats (date_last_chat_ms);
    CREATE INDEX IF NOT EXISTS projection_repairs_open_idx
        ON projection_repairs (resolved_at_ms, repair_type);
`;

export const CANONICAL_SQLITE_MIGRATIONS = Object.freeze([
    Object.freeze({
        version: 1,
        name: 'phase_one_character_metadata_and_chat_stats',
        sql: INITIAL_PHASE_ONE_SCHEMA_SQL,
    }),
    Object.freeze({
        version: 2,
        name: 'canonical_audit_state',
        sql: `
            CREATE TABLE IF NOT EXISTS canonical_audit_state (
                audit_scope TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                reason TEXT,
                blocking INTEGER NOT NULL DEFAULT 1,
                drift_count INTEGER NOT NULL DEFAULT 0,
                error_count INTEGER NOT NULL DEFAULT 0,
                entry_count INTEGER NOT NULL DEFAULT 0,
                audited_at_ms INTEGER NOT NULL,
                details_json TEXT NOT NULL DEFAULT '{}'
            );
        `,
    }),
    Object.freeze({
        version: 3,
        name: 'world_info_authority',
        sql: `
            CREATE TABLE IF NOT EXISTS world_books (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                payload_json TEXT NOT NULL,
                metadata_json TEXT NOT NULL DEFAULT '{}',
                source_mtime_ms INTEGER NOT NULL DEFAULT 0,
                source_size_bytes INTEGER NOT NULL DEFAULT 0,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                deleted_at_ms INTEGER
            );

            CREATE TABLE IF NOT EXISTS world_book_entries (
                id TEXT PRIMARY KEY,
                world_book_id TEXT NOT NULL REFERENCES world_books(id) ON DELETE CASCADE,
                entry_key TEXT NOT NULL,
                uid INTEGER,
                key_json TEXT NOT NULL DEFAULT '[]',
                keysecondary_json TEXT NOT NULL DEFAULT '[]',
                content TEXT NOT NULL DEFAULT '',
                comment TEXT NOT NULL DEFAULT '',
                order_value INTEGER NOT NULL DEFAULT 0,
                enabled INTEGER NOT NULL DEFAULT 1,
                selective INTEGER NOT NULL DEFAULT 0,
                constant INTEGER NOT NULL DEFAULT 0,
                position INTEGER,
                role INTEGER,
                probability INTEGER,
                depth INTEGER,
                extensions_json TEXT NOT NULL DEFAULT '{}',
                payload_json TEXT NOT NULL DEFAULT '{}',
                updated_at_ms INTEGER NOT NULL,
                deleted_at_ms INTEGER,
                UNIQUE(world_book_id, entry_key)
            );

            CREATE TABLE IF NOT EXISTS world_info_projection_repairs (
                repair_key TEXT PRIMARY KEY,
                world_book_id TEXT,
                world_name TEXT NOT NULL,
                reason TEXT NOT NULL,
                details_json TEXT NOT NULL DEFAULT '{}',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                last_attempt_at_ms INTEGER,
                resolved_at_ms INTEGER
            );

            CREATE INDEX IF NOT EXISTS world_books_name_idx
                ON world_books (name);
            CREATE INDEX IF NOT EXISTS world_book_entries_book_order_idx
                ON world_book_entries (world_book_id, order_value, entry_key);
            CREATE INDEX IF NOT EXISTS world_info_projection_repairs_open_idx
                ON world_info_projection_repairs (resolved_at_ms, world_name);
        `,
    }),
    Object.freeze({
        version: 4,
        name: 'settings_document_authority',
        sql: `
            CREATE TABLE IF NOT EXISTS settings_documents (
                user_id TEXT PRIMARY KEY,
                revision INTEGER NOT NULL,
                payload_json TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings_snapshots (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                source_revision INTEGER NOT NULL,
                payload_json TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                name TEXT NOT NULL DEFAULT '',
                created_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings_projection_repairs (
                repair_key TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                reason TEXT NOT NULL,
                details_json TEXT NOT NULL DEFAULT '{}',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                last_attempt_at_ms INTEGER,
                resolved_at_ms INTEGER
            );

            CREATE INDEX IF NOT EXISTS settings_snapshots_user_created_idx
                ON settings_snapshots (user_id, created_at_ms DESC);
            CREATE INDEX IF NOT EXISTS settings_projection_repairs_open_idx
                ON settings_projection_repairs (resolved_at_ms, user_id);
        `,
    }),
    Object.freeze({
        version: 5,
        name: 'secrets_authority',
        sql: `
            CREATE TABLE IF NOT EXISTS secret_records (
                id TEXT PRIMARY KEY,
                secret_key TEXT NOT NULL,
                value TEXT NOT NULL,
                label TEXT NOT NULL DEFAULT 'Unlabeled',
                active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE UNIQUE INDEX IF NOT EXISTS secret_records_one_active_per_key_idx
                ON secret_records (secret_key)
                WHERE active = 1;
            CREATE INDEX IF NOT EXISTS secret_records_key_idx
                ON secret_records (secret_key, active DESC, created_at_ms ASC, id ASC);

            CREATE TABLE IF NOT EXISTS secret_migration_markers (
                marker_key TEXT PRIMARY KEY,
                source_hash TEXT NOT NULL DEFAULT '',
                imported_at_ms INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS secret_projection_repairs (
                repair_key TEXT PRIMARY KEY,
                secret_key TEXT NOT NULL,
                record_id TEXT,
                operation TEXT NOT NULL,
                error_class TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                last_attempt_at_ms INTEGER,
                resolved_at_ms INTEGER
            );

            CREATE INDEX IF NOT EXISTS secret_projection_repairs_open_idx
                ON secret_projection_repairs (resolved_at_ms, secret_key);
        `,
    }),
    Object.freeze({
        version: 6,
        name: 'managed_media_authority',
        sql: `
            CREATE TABLE IF NOT EXISTS managed_blobs (
                id TEXT PRIMARY KEY,
                content_hash TEXT NOT NULL UNIQUE,
                size_bytes INTEGER NOT NULL,
                media_type TEXT NOT NULL,
                relative_path TEXT NOT NULL,
                lifecycle_state TEXT NOT NULL DEFAULT 'active',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                deleted_at_ms INTEGER
            );

            CREATE TABLE IF NOT EXISTS media_references (
                id TEXT PRIMARY KEY,
                blob_id TEXT NOT NULL REFERENCES managed_blobs(id) ON DELETE RESTRICT,
                owner_type TEXT NOT NULL,
                owner_id TEXT NOT NULL,
                role TEXT NOT NULL,
                display_name TEXT NOT NULL DEFAULT '',
                compatibility_path TEXT NOT NULL UNIQUE,
                metadata_json TEXT NOT NULL DEFAULT '{}',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                deleted_at_ms INTEGER
            );

            CREATE TABLE IF NOT EXISTS media_folders (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                thumbnail_file TEXT NOT NULL DEFAULT '',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                deleted_at_ms INTEGER
            );

            CREATE TABLE IF NOT EXISTS media_folder_memberships (
                folder_id TEXT NOT NULL REFERENCES media_folders(id) ON DELETE CASCADE,
                media_reference_id TEXT NOT NULL REFERENCES media_references(id) ON DELETE CASCADE,
                created_at_ms INTEGER NOT NULL,
                PRIMARY KEY (folder_id, media_reference_id)
            );

            CREATE TABLE IF NOT EXISTS managed_media_repairs (
                repair_key TEXT PRIMARY KEY,
                blob_id TEXT REFERENCES managed_blobs(id) ON DELETE SET NULL,
                media_reference_id TEXT REFERENCES media_references(id) ON DELETE SET NULL,
                operation TEXT NOT NULL,
                reason TEXT NOT NULL,
                details_json TEXT NOT NULL DEFAULT '{}',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                last_attempt_at_ms INTEGER,
                resolved_at_ms INTEGER
            );

            CREATE INDEX IF NOT EXISTS managed_blobs_lifecycle_idx
                ON managed_blobs (lifecycle_state, deleted_at_ms);
            CREATE INDEX IF NOT EXISTS media_references_blob_idx
                ON media_references (blob_id, deleted_at_ms);
            CREATE INDEX IF NOT EXISTS media_references_owner_idx
                ON media_references (owner_type, owner_id, deleted_at_ms);
            CREATE INDEX IF NOT EXISTS media_folder_memberships_reference_idx
                ON media_folder_memberships (media_reference_id);
            CREATE INDEX IF NOT EXISTS managed_media_repairs_open_idx
                ON managed_media_repairs (resolved_at_ms, operation);
        `,
    }),
    Object.freeze({
        version: 7,
        name: 'canonical_chat_foundation',
        sql: `
            CREATE TABLE IF NOT EXISTS chat_sessions (
                id TEXT PRIMARY KEY,
                owner_type TEXT NOT NULL,
                owner_id TEXT NOT NULL,
                source_key TEXT NOT NULL,
                source_path TEXT NOT NULL,
                display_name TEXT NOT NULL,
                header_payload_json TEXT NOT NULL,
                source_jsonl TEXT NOT NULL,
                source_mtime_ms INTEGER NOT NULL DEFAULT 0,
                source_size_bytes INTEGER NOT NULL DEFAULT 0,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                UNIQUE(owner_type, owner_id, source_key),
                UNIQUE(owner_type, owner_id, source_path)
            );

            CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
                message_order INTEGER NOT NULL,
                identity_key TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at_ms INTEGER,
                UNIQUE(session_id, message_order),
                UNIQUE(session_id, identity_key)
            );

            CREATE TABLE IF NOT EXISTS chat_message_swipes (
                message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
                swipe_order INTEGER NOT NULL,
                payload_json TEXT NOT NULL,
                PRIMARY KEY (message_id, swipe_order)
            );

            CREATE TABLE IF NOT EXISTS chat_attachment_refs (
                message_id TEXT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
                blob_id TEXT NOT NULL REFERENCES managed_blobs(id) ON DELETE RESTRICT,
                role TEXT NOT NULL,
                compatibility_json TEXT NOT NULL DEFAULT '{}',
                PRIMARY KEY (message_id, blob_id, role, compatibility_json)
            );

            CREATE INDEX IF NOT EXISTS chat_sessions_owner_path_idx
                ON chat_sessions (owner_type, owner_id, source_path);
            CREATE INDEX IF NOT EXISTS chat_messages_session_order_idx
                ON chat_messages (session_id, message_order);
            CREATE INDEX IF NOT EXISTS chat_attachment_refs_blob_idx
                ON chat_attachment_refs (blob_id);
        `,
    }),
    Object.freeze({
        version: 8,
        name: 'canonical_chat_projection_repairs',
        sql: `
            CREATE TABLE IF NOT EXISTS chat_projection_repairs (
                repair_key TEXT PRIMARY KEY,
                session_id TEXT REFERENCES chat_sessions(id) ON DELETE SET NULL,
                owner_type TEXT NOT NULL,
                owner_id TEXT NOT NULL,
                source_path TEXT NOT NULL,
                operation TEXT NOT NULL,
                reason TEXT NOT NULL,
                details_json TEXT NOT NULL DEFAULT '{}',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                last_attempt_at_ms INTEGER,
                resolved_at_ms INTEGER
            );

            CREATE INDEX IF NOT EXISTS chat_projection_repairs_open_idx
                ON chat_projection_repairs (resolved_at_ms, owner_type, owner_id);
        `,
    }),
    Object.freeze({
        version: 9,
        name: 'canonical_chat_restore_journal',
        sql: `
            CREATE TABLE IF NOT EXISTS chat_restore_operations (
                restore_id TEXT PRIMARY KEY,
                manifest_version INTEGER NOT NULL,
                backup_created_at_ms INTEGER,
                status TEXT NOT NULL,
                reason_code TEXT,
                details_json TEXT NOT NULL DEFAULT '{}',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                finished_at_ms INTEGER
            );

            CREATE INDEX IF NOT EXISTS chat_restore_operations_status_idx
                ON chat_restore_operations (status, updated_at_ms DESC);
        `,
    }),
    Object.freeze({
        version: 10,
        name: 'canonical_import_ledger',
        sql: `
            CREATE TABLE IF NOT EXISTS import_ledger (
                slice_key TEXT NOT NULL,
                source_path TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                origin TEXT NOT NULL,
                imported_at_ms INTEGER NOT NULL,
                PRIMARY KEY (slice_key, source_path)
            );

            CREATE INDEX IF NOT EXISTS import_ledger_slice_idx
                ON import_ledger (slice_key, imported_at_ms);
        `,
    }),
    Object.freeze({
        version: 11,
        name: 'retire_chat_message_swipes',
        sql: `
            DROP TABLE IF EXISTS chat_message_swipes;
        `,
    }),
    Object.freeze({
        version: 12,
        name: 'resolve_stale_settings_projection_repairs',
        sql: `
            UPDATE settings_projection_repairs
            SET resolved_at_ms = CAST(unixepoch('subsec') * 1000 AS INTEGER)
            WHERE resolved_at_ms IS NULL;
        `,
    }),
    Object.freeze({
        version: 13,
        name: 'presets_authority',
        sql: `
            CREATE TABLE IF NOT EXISTS preset_documents (
                api_id TEXT NOT NULL,
                name TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                revision INTEGER NOT NULL,
                content_hash TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'user',
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                PRIMARY KEY (api_id, name)
            );

            CREATE TABLE IF NOT EXISTS preset_migration_markers (
                marker_key TEXT PRIMARY KEY,
                source_hash TEXT NOT NULL DEFAULT '',
                imported_at_ms INTEGER NOT NULL
            );
        `,
    }),
    Object.freeze({
        version: 14,
        name: 'character_replace_write_coordination',
        sql: `
            CREATE TABLE workspace_write_sessions (
                session_id TEXT PRIMARY KEY,
                status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );

            CREATE TABLE workspace_write_operations (
                session_id TEXT NOT NULL REFERENCES workspace_write_sessions(session_id),
                operation_id TEXT NOT NULL,
                kind TEXT,
                target TEXT,
                status TEXT NOT NULL CHECK (status IN ('running', 'finished', 'cancelled', 'interrupted')),
                outcome TEXT,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                PRIMARY KEY (session_id, operation_id)
            );

            CREATE TABLE character_replace_intents (
                session_id TEXT NOT NULL REFERENCES workspace_write_sessions(session_id),
                intent_id TEXT NOT NULL,
                target_json TEXT,
                status TEXT NOT NULL CHECK (status IN ('preparing', 'ready', 'running', 'finished', 'cancelled', 'interrupted')),
                outcome TEXT,
                result_json TEXT,
                acknowledged INTEGER NOT NULL DEFAULT 0 CHECK (acknowledged IN (0, 1)),
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                PRIMARY KEY (session_id, intent_id)
            );

            CREATE TABLE character_replace_intent_writes (
                session_id TEXT NOT NULL,
                intent_id TEXT NOT NULL,
                operation_id TEXT NOT NULL,
                PRIMARY KEY (session_id, intent_id, operation_id),
                UNIQUE (session_id, operation_id),
                FOREIGN KEY (session_id, intent_id)
                    REFERENCES character_replace_intents(session_id, intent_id) ON DELETE CASCADE
            );

            CREATE INDEX workspace_write_operations_status_idx
                ON workspace_write_operations (session_id, status);
            CREATE INDEX character_replace_intents_status_idx
                ON character_replace_intents (status, acknowledged);
        `,
    }),
    Object.freeze({
        version: 15,
        name: 'canonical_chat_conditional_versions',
        sql: `
            ALTER TABLE chat_sessions ADD COLUMN concurrency_token TEXT;
            UPDATE chat_sessions SET concurrency_token = lower(hex(randomblob(16)));

            CREATE TRIGGER chat_sessions_concurrency_insert
            AFTER INSERT ON chat_sessions
            BEGIN
                UPDATE chat_sessions SET concurrency_token = lower(hex(randomblob(16))) WHERE id = NEW.id;
            END;

            CREATE TRIGGER chat_sessions_concurrency_update
            AFTER UPDATE ON chat_sessions
            WHEN NEW.concurrency_token IS OLD.concurrency_token
            BEGIN
                UPDATE chat_sessions SET concurrency_token = lower(hex(randomblob(16))) WHERE id = NEW.id;
            END;
        `,
    }),
    Object.freeze({
        version: 16,
        name: 'canonical_chat_projection_tombstones',
        sql: `
            CREATE TABLE chat_projection_tombstones (
                owner_type TEXT NOT NULL,
                owner_id TEXT NOT NULL,
                source_path TEXT NOT NULL,
                PRIMARY KEY (owner_type, owner_id, source_path)
            );
            CREATE TRIGGER chat_sessions_projection_deleted
            AFTER DELETE ON chat_sessions
            BEGIN
                INSERT OR IGNORE INTO chat_projection_tombstones (owner_type, owner_id, source_path)
                VALUES (OLD.owner_type, OLD.owner_id, OLD.source_path);
            END;
            CREATE TRIGGER chat_sessions_projection_moved
            AFTER UPDATE OF owner_type, owner_id, source_path ON chat_sessions
            WHEN OLD.owner_type IS NOT NEW.owner_type OR OLD.owner_id IS NOT NEW.owner_id OR OLD.source_path IS NOT NEW.source_path
            BEGIN
                INSERT OR IGNORE INTO chat_projection_tombstones (owner_type, owner_id, source_path)
                VALUES (OLD.owner_type, OLD.owner_id, OLD.source_path);
            END;
        `,
    }),
    Object.freeze({
        version: 17,
        name: 'canonical_chat_operation_results',
        sql: 'CREATE TABLE chat_operation_results (operation_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result_json TEXT NOT NULL);',
    }),
    Object.freeze({
        version: 18,
        name: 'world_book_revision',
        sql: 'ALTER TABLE world_books ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;',
    }),
    Object.freeze({
        version: 19,
        name: 'preset_revision_tombstones',
        sql: 'ALTER TABLE preset_documents ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;',
    }),
    Object.freeze({
        version: 20,
        name: 'chat_generation_runs',
        sql: `
            CREATE TABLE chat_generation_runs (
                id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
                request_id TEXT NOT NULL,
                kind TEXT NOT NULL CHECK (kind IN ('send', 'regenerate', 'continue')),
                status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'cancelled', 'failed', 'interrupted')),
                version TEXT NOT NULL,
                error TEXT,
                created_at_ms INTEGER NOT NULL,
                finished_at_ms INTEGER,
                UNIQUE (chat_id, request_id)
            );
            CREATE UNIQUE INDEX chat_generation_one_active ON chat_generation_runs (chat_id) WHERE status = 'running';
        `,
    }),
    Object.freeze({
        version: 21,
        name: 'settings_domain_slices',
        sql: `
            CREATE TABLE IF NOT EXISTS settings_domains (
                user_id TEXT NOT NULL,
                domain TEXT NOT NULL,
                revision INTEGER NOT NULL,
                payload_json TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL,
                PRIMARY KEY (user_id, domain)
            );
            CREATE INDEX IF NOT EXISTS settings_domains_user_idx
                ON settings_domains (user_id, domain);
        `,
    }),
]);

export class CanonicalMigrationBlockedError extends Error {
    status: MigrationStatus;

    constructor(message: string, status: MigrationStatus) {
        super(message);
        this.name = 'CanonicalMigrationBlockedError';
        this.status = status;
    }
}

function ensureSchemaMigrationsTable(db: DatabaseSync) {
    db.exec(SCHEMA_MIGRATIONS_TABLE_SQL);
}

function getAppliedMigrations(db: DatabaseSync): AppliedMigration[] {
    ensureSchemaMigrationsTable(db);
    return db.prepare('SELECT version, name FROM schema_migrations ORDER BY version ASC').all().map(row => ({
        version: Number(row.version),
        name: String(row.name),
    }));
}

function getAppliedVersions(db: DatabaseSync) {
    return getAppliedMigrations(db).map(row => row.version);
}

function getTargetVersion(migrations: readonly Migration[]) {
    if (migrations.length === 0) {
        return 0;
    }
    return Number(migrations[migrations.length - 1].version);
}

function getCurrentVersion(db: DatabaseSync) {
    const versions = getAppliedVersions(db);
    return versions.length === 0 ? 0 : versions[versions.length - 1];
}

function getCurrentVersionFromAppliedMigrations(appliedMigrations: AppliedMigration[]) {
    return appliedMigrations.length === 0
        ? 0
        : appliedMigrations[appliedMigrations.length - 1].version;
}

function validateMigrationCatalog(migrations: readonly Migration[]) {
    let lastVersion = 0;
    for (const migration of migrations) {
        if (!Number.isInteger(migration.version) || migration.version <= 0) {
            throw new Error(`Canonical SQLite migration version must be a positive integer: ${migration.version}`);
        }
        if (migration.version <= lastVersion) {
            throw new Error(`Canonical SQLite migrations must be strictly ordered: ${migration.version}`);
        }
        if (typeof migration.name !== 'string' || migration.name.length === 0) {
            throw new Error(`Canonical SQLite migration ${migration.version} is missing a stable name`);
        }
        if (typeof migration.sql !== 'string' || migration.sql.length === 0) {
            throw new Error(`Canonical SQLite migration ${migration.version} is missing SQL`);
        }
        lastVersion = migration.version;
    }
}

function buildOkStatus({ currentVersion, targetVersion, appliedVersions }: Pick<MigrationStatus, 'currentVersion' | 'targetVersion' | 'appliedVersions'>): MigrationStatus {
    return {
        ok: true,
        blockedReason: null,
        currentVersion,
        targetVersion,
        appliedVersions,
        failedVersion: null,
        failedName: null,
        errorMessage: null,
    };
}

function buildBlockedStatus({
    currentVersion,
    targetVersion,
    appliedVersions = [],
    failedVersion = null,
    failedName = null,
    errorMessage,
}: Pick<MigrationStatus, 'currentVersion' | 'targetVersion'> & {
    appliedVersions?: number[];
    failedVersion?: number | null;
    failedName?: string | null;
    errorMessage: string;
}): MigrationStatus & { blockedReason: string } {
    const blockerDetail = failedVersion && failedName
        ? `migration ${failedVersion} (${failedName})`
        : 'migration status';
    return {
        ok: false,
        blockedReason: `Canonical SQLite blocked by ${blockerDetail}: ${errorMessage}`,
        currentVersion,
        targetVersion,
        appliedVersions,
        failedVersion,
        failedName,
        errorMessage,
    };
}

function getAppliedMigrationJournalError(appliedMigrations: AppliedMigration[], migrations: readonly Migration[]) {
    for (let index = 0; index < appliedMigrations.length; index += 1) {
        const applied = appliedMigrations[index];
        const expected = migrations[index];

        if (!expected) {
            return `applied migration ${applied.version} (${applied.name}) is not present in the current catalog`;
        }

        if (applied.version !== expected.version) {
            return `applied migration journal diverges at position ${index + 1}: expected version ${expected.version} (${expected.name}) but found version ${applied.version} (${applied.name})`;
        }

        if (applied.name !== expected.name) {
            return `applied migration journal diverges at version ${applied.version}: expected name ${expected.name} but found ${applied.name}`;
        }
    }

    return null;
}

function rememberMigrationStatus<T extends MigrationStatus>(db: DatabaseSync, status: T): T {
    if (status.ok) {
        migrationBlockers.delete(db);
        return status;
    }
    migrationBlockers.set(db, status);
    return status;
}

export function runCanonicalMigrations(db: DatabaseSync, options: MigrationOptions = {}): MigrationStatus {
    const migrations = options.migrations ?? CANONICAL_SQLITE_MIGRATIONS;
    const strict = !!options.strict;
    const nowMs = Number.isInteger(options.nowMs) ? options.nowMs as number : Date.now();

    validateMigrationCatalog(migrations);
    ensureSchemaMigrationsTable(db);

    const targetVersion = getTargetVersion(migrations);
    const existingAppliedMigrations = getAppliedMigrations(db);
    const existingAppliedVersions = existingAppliedMigrations.map(row => row.version);
    const currentVersion = getCurrentVersionFromAppliedMigrations(existingAppliedMigrations);
    if (currentVersion > targetVersion) {
        const status = rememberMigrationStatus(db, buildBlockedStatus({
            currentVersion,
            targetVersion,
            appliedVersions: existingAppliedVersions,
            errorMessage: `database schema version ${currentVersion} is newer than supported target ${targetVersion}`,
        }));
        if (strict) {
            throw new CanonicalMigrationBlockedError(status.blockedReason, status);
        }
        return status;
    }

    const appliedMigrationJournalError = getAppliedMigrationJournalError(existingAppliedMigrations, migrations);
    if (appliedMigrationJournalError) {
        const status = rememberMigrationStatus(db, buildBlockedStatus({
            currentVersion,
            targetVersion,
            appliedVersions: existingAppliedVersions,
            errorMessage: appliedMigrationJournalError,
        }));
        if (strict) {
            throw new CanonicalMigrationBlockedError(status.blockedReason, status);
        }
        return status;
    }

    const pendingMigrations = migrations.slice(existingAppliedMigrations.length);
    const appliedVersions: number[] = [];

    for (const migration of pendingMigrations) {
        try {
            withCanonicalTransaction(db, txnDb => {
                txnDb.exec(migration.sql);
                txnDb.prepare(`
                    INSERT INTO schema_migrations (version, name, applied_at_ms)
                    VALUES (?, ?, ?)
                `).run(migration.version, migration.name, nowMs);
            });
            appliedVersions.push(migration.version);
        } catch (error) {
            const status = rememberMigrationStatus(db, buildBlockedStatus({
                currentVersion: getCurrentVersion(db),
                targetVersion,
                appliedVersions,
                failedVersion: migration.version,
                failedName: migration.name,
                errorMessage: String((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''),
            }));
            if (strict) {
                throw new CanonicalMigrationBlockedError(status.blockedReason, status);
            }
            return status;
        }
    }

    const status = buildOkStatus({
        currentVersion: getCurrentVersion(db),
        targetVersion,
        appliedVersions,
    });
    return rememberMigrationStatus(db, status);
}

export function getCanonicalMigrationStatus(db: DatabaseSync, options: MigrationOptions = {}): MigrationStatus {
    const migrations = options.migrations ?? CANONICAL_SQLITE_MIGRATIONS;
    validateMigrationCatalog(migrations);

    const rememberedStatus = migrationBlockers.get(db);
    if (rememberedStatus) {
        return rememberedStatus;
    }

    const targetVersion = getTargetVersion(migrations);
    const appliedMigrations = getAppliedMigrations(db);
    const appliedVersions = appliedMigrations.map(row => row.version);
    const currentVersion = getCurrentVersionFromAppliedMigrations(appliedMigrations);
    if (currentVersion > targetVersion) {
        return buildBlockedStatus({
            currentVersion,
            targetVersion,
            appliedVersions,
            errorMessage: `database schema version ${currentVersion} is newer than supported target ${targetVersion}`,
        });
    }

    const appliedMigrationJournalError = getAppliedMigrationJournalError(appliedMigrations, migrations);
    if (appliedMigrationJournalError) {
        return buildBlockedStatus({
            currentVersion,
            targetVersion,
            appliedVersions,
            errorMessage: appliedMigrationJournalError,
        });
    }

    return buildOkStatus({
        currentVersion,
        targetVersion,
        appliedVersions,
    });
}
