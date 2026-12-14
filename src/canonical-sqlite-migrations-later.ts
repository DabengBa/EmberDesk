import type { Migration } from './canonical-sqlite-migrations-catalog.ts';

export const CANONICAL_SQLITE_MIGRATIONS_LATER = Object.freeze([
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
    Object.freeze({
        version: 22,
        name: 'ruby_preferences',
        sql: `CREATE TABLE ruby_preferences (
            owner_id TEXT PRIMARY KEY,
            enabled INTEGER NOT NULL CHECK (enabled IN (0, 1))
        );
        CREATE TABLE ruby_chat_state (
            chat_id TEXT PRIMARY KEY REFERENCES chat_sessions(id) ON DELETE CASCADE,
            control_json TEXT NOT NULL DEFAULT '{}',
            book TEXT NOT NULL DEFAULT ''
        );
        CREATE TABLE ruby_result_versions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chat_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
            result_key TEXT NOT NULL,
            output_key TEXT NOT NULL,
            uid INTEGER NOT NULL,
            turn INTEGER NOT NULL,
            entry_json TEXT NOT NULL
        );
        CREATE INDEX ruby_result_versions_chat ON ruby_result_versions(chat_id, result_key, id);`,
    }),
]) satisfies readonly Migration[];
