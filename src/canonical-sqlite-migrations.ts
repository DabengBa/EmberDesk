import { withCanonicalTransaction } from './canonical-sqlite.ts';
import type { DatabaseSync } from 'node:sqlite';
import { CANONICAL_SQLITE_MIGRATIONS_PHASE_ONE, type Migration } from './canonical-sqlite-migrations-catalog.ts';
import { CANONICAL_SQLITE_MIGRATIONS_LATER } from './canonical-sqlite-migrations-later.ts';
import { toSafeString } from './object-utils.ts';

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


export const CANONICAL_SQLITE_MIGRATIONS = Object.freeze([
    ...CANONICAL_SQLITE_MIGRATIONS_PHASE_ONE,
    ...CANONICAL_SQLITE_MIGRATIONS_LATER,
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
                errorMessage: toSafeString((error as { message?: unknown } | null | undefined)?.message ?? error ?? ''),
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
