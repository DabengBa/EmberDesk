#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

import { applyCanonicalPragmas, createCanonicalSqliteManager, resolveCanonicalDatabasePath } from '../src/canonical-sqlite.ts';
import { CANONICAL_SQLITE_MIGRATIONS, runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import { executeRepairCommand } from './canonical-sqlite-repair-commands.mjs';
import { getUserDirectories } from '../src/user-directories.ts';

const manager = createCanonicalSqliteManager({ logger: { info() {}, warn() {} } });
let existingDatabase = null;

function requiresExistingWorldDatabase(options) {
    return options.command === 'list-world-info-repairs'
        || options.command === 'repair-world-info-projection'
        || (options.command === 'repair-slice' && options.slice === 'world_info')
        || ((options.command === 'status' || options.command === 'explain-blockers')
            && (!options.slice || options.slice === 'world_info'));
}

function validateExistingSchema(db) {
    const applied = db.prepare('SELECT version, name FROM schema_migrations ORDER BY version').all();
    if (applied.length !== CANONICAL_SQLITE_MIGRATIONS.length || applied.some((row, index) =>
        Number(row.version) !== CANONICAL_SQLITE_MIGRATIONS[index].version
        || row.name !== CANONICAL_SQLITE_MIGRATIONS[index].name)) {
        throw new Error('Canonical SQLite schema journal is not current; run migration separately.');
    }
    const reference = new DatabaseSync(':memory:');
    try {
        runCanonicalMigrations(reference, { strict: true });
        const tables = reference.prepare('SELECT name FROM sqlite_schema WHERE type = \'table\' AND name NOT LIKE \'sqlite_%\'').all();
        for (const { name } of tables) {
            if (!db.prepare('SELECT 1 FROM sqlite_schema WHERE type = \'table\' AND name = ?').get(name)) {
                throw new Error(`Canonical SQLite schema is missing table or columns: ${name}.`);
            }
            const expected = reference.prepare('SELECT name FROM pragma_table_info(?)').all(name);
            const actual = new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all(name).map(row => row.name));
            if (expected.some(column => !actual.has(column.name))) {
                throw new Error(`Canonical SQLite schema is missing table or columns: ${name}.`);
            }
        }
    } finally {
        reference.close();
    }
}

function openExistingWorldDatabase(directories) {
    const { dbPath } = resolveCanonicalDatabasePath(directories);
    const url = pathToFileURL(dbPath);
    url.searchParams.set('mode', 'ro');
    const readOnly = new DatabaseSync(url.href, { readOnly: true });
    try {
        validateExistingSchema(readOnly);
    } finally {
        readOnly.close();
    }
    // SQLite URI mode=rw is deliberately non-creating, including if the file
    // disappears between validation and open. Revalidate the actual connection.
    url.searchParams.set('mode', 'rw');
    const db = new DatabaseSync(url.href);
    try {
        validateExistingSchema(db);
        applyCanonicalPragmas(db);
        return db;
    } catch (error) {
        db.close();
        throw error;
    }
}

function printUsage() {
    process.stdout.write([
        'Usage: node scripts/canonical-sqlite-repair.mjs <command> --data-root <path> --handle <user> [options]',
        '',
        'Commands:',
        '  audit                Run the same read-only audit as canonical-sqlite-audit.mjs',
        '  audit-world-info     Run the canonical World Info audit',
        '  list-repairs         List unresolved projection repairs',
        '  list-world-info-repairs',
        '                       List unresolved World Info projection repairs',
        '  list-secret-repairs List unresolved secret projection repairs',
        '  list-managed-media-repairs',
        '                       List unresolved managed-media projection repairs',
        '  list-chat-repairs  List unresolved canonical chat projection repairs',
        '  repair-projection    Replay projection for one or more repair keys',
        '  repair-world-info-projection',
        '                       Replay World Info projection for one or more repair keys',
        '  repair-secret-projection',
        '                       Replay secret projection for one or more repair keys',
        '  repair-managed-media-projection',
        '                       Replay managed-media projection for one or more repair keys',
        '  repair-chat-projection',
        '                       Replay canonical chat projection for one or more repair keys',
        '  export-all           Materialize canonical rows into the compatibility file tree',
        '                       (rollback escape hatch; use --out-dir to stage elsewhere)',
        '  backup-chat          Write a canonical chat backup bundle to --backup-file',
        '  restore-chat         Restore a canonical chat backup bundle from --backup-file',
        '  chat-restore-status  Print the latest canonical chat restore status',
        '  gc-managed-media     Collect unreferenced tombstoned managed media (dry-run by default)',
        '  rebuild-chat-stats   Rebuild canonical chat stats from JSONL chat files',
        '  explain-blockers     Summarize rollout / rollback blockers for a phase',
        '  status               Print per-slice control-plane readiness status',
        '',
        'Options:',
        '  --repair-key <key>   Repeatable for repair-projection',
        '  --avatar <avatar>    Repeatable for rebuild-chat-stats',
        '  --phase <phase>      reads | writes | chatStats for explain-blockers/status',
        '  --slice <key>        characters | world_info | settings | secrets | managed_media | chats for status/audit/repair/blockers',
        '  --backup-file <path> Required for backup-chat and restore-chat',
        '  --restore-id <id>    Supply a fresh restore ID, or query a specific operation',
        '  --out-dir <path>   Alternate root for export-all output',
        '  --apply              Allow gc-managed-media to delete eligible managed files',
        '  --feature <k=v>      Repeatable feature flag override for explain-blockers/status',
        '  --json               Print JSON output',
        '  --strict             Open the DB in strict mode',
    ].join('\n'));
}

function parseArgs(argv) {
    if (argv.length === 0 || argv[0] === '--help' || argv[0] === '-h') {
        return { command: null, help: true };
    }

    const options = {
        command: argv[0],
        dataRoot: null,
        handle: null,
        json: false,
        strict: false,
        help: false,
        repairKeys: [],
        avatars: [],
        phase: 'writes',
        featureFlags: {},
        slice: null,
        backupFile: null,
        restoreId: null,
        apply: false,
    };

    for (let index = 1; index < argv.length; index += 1) {
        const arg = argv[index];
        switch (arg) {
            case '--data-root':
                options.dataRoot = argv[++index] ?? null;
                break;
            case '--handle':
                options.handle = argv[++index] ?? null;
                break;
            case '--repair-key':
                options.repairKeys.push(argv[++index] ?? '');
                break;
            case '--avatar':
                options.avatars.push(argv[++index] ?? '');
                break;
            case '--phase':
                options.phase = argv[++index] ?? 'writes';
                break;
            case '--feature': {
                const [key, rawValue] = String(argv[++index] ?? '').split('=');
                if (!key || rawValue === undefined) {
                    throw new Error('Feature overrides must use --feature key=value.');
                }
                options.featureFlags[key] = rawValue === 'true';
                break;
            }
            case '--slice':
                options.slice = argv[++index] ?? null;
                break;
            case '--backup-file':
                options.backupFile = argv[++index] ?? null;
                break;
            case '--restore-id':
                options.restoreId = argv[++index] ?? null;
                if (!options.restoreId || options.restoreId.startsWith('--')) {
                    throw new Error('--restore-id requires a value.');
                }
                break;
            case '--out-dir':
                options.outDir = argv[++index] ?? null;
                break;
            case '--apply':
                options.apply = true;
                break;
            case '--json':
                options.json = true;
                break;
            case '--strict':
                options.strict = true;
                break;
            case '--help':
            case '-h':
                options.help = true;
                break;
            default:
                throw new Error(`Unknown argument: ${arg}`);
        }
    }

    return options;
}

function ensureRequired(options) {
    if (!options.dataRoot || !options.handle) {
        throw new Error('Both --data-root and --handle are required.');
    }
}

function openContext(options) {
    globalThis.DATA_ROOT = path.resolve(options.dataRoot);
    const directories = getUserDirectories(options.handle);
    const featureFlags = {
        enabled: true,
        shadowImport: true,
        reads: true,
        writes: true,
        chatStats: false,
        strict: options.strict,
        ...options.featureFlags,
    };
    if (requiresExistingWorldDatabase(options)) {
        existingDatabase = openExistingWorldDatabase(directories);
        return { db: existingDatabase, directories, featureFlags };
    }
    const db = manager.open({
        handle: options.handle,
        directories,
        featureFlags: { enabled: true, strict: options.strict },
    });

    if (!db) {
        throw new Error('Canonical SQLite database is unavailable.');
    }

    runCanonicalMigrations(db, { strict: options.strict });
    return { db, directories, featureFlags };
}

async function main() {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
        printUsage();
        return;
    }

    ensureRequired(options);
    const { db, directories, featureFlags } = openContext(options);
    let result;
    let formatter;

    ({ result, formatter } = await executeRepairCommand(options, { db, directories, featureFlags }));

    if (result.reasonCode === 'restore_id_in_use') {
        result.guidance = 'This ID belongs to an earlier operation; this restore did not run. Inspect that operation and use a new ID for any new restore.';
    } else if ((options.command === 'restore-chat' || options.command === 'chat-restore-status')
        && (result.ok === false || (result.status !== 'restored' && result.status !== 'none'))) {
        result.guidance = 'Check chat-restore-status --restore-id <restore id> and list-chat-repairs; inspect authority and repair before retrying.';
    } else if (options.command === 'restore-chat' || (options.command === 'chat-restore-status' && options.restoreId == null)) {
        result.guidance = 'Use chat-restore-status --restore-id <restore id> to check a specific operation; the default status is ordered by wall clock.';
    }
    process.stdout.write(options.json
        ? `${JSON.stringify(result, null, 2)}\n`
        : formatter(result));

    // status is a report command: blocked slice readiness is still a successful query.
    if ((options.command === 'export-all' || options.command === 'audit' || options.command === 'audit-world-info' || options.command === 'repair-projection' || options.command === 'repair-world-info-projection' || options.command === 'repair-secret-projection' || options.command === 'repair-managed-media-projection' || options.command === 'repair-chat-projection' || options.command === 'restore-chat' || options.command === 'gc-managed-media' || options.command === 'explain-blockers' || options.command === 'audit-slice' || options.command === 'repair-slice') && result.ok === false) {
        process.exitCode = 1;
    }
}

await main().finally(() => {
    existingDatabase?.close();
    manager.dispose();
});
