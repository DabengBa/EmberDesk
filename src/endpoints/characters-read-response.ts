import { CanonicalReadBlockedError, readCharacterSummaryPayload } from './character-read-service.ts';
import { CanonicalSqliteDisabledError } from '../canonical-sqlite.ts';
import { CanonicalMigrationBlockedError } from '../canonical-sqlite-migrations.ts';
import { createCharacterReadDependencies } from './characters-hydrate.ts';

const SAFE_CHARACTER_READ_REASONS = new Set([
    'canonical_storage_disabled', 'canonical_reads_disabled', 'canonical_runtime_unsupported',
    'canonical_migration_blocked', 'canonical_db_unavailable',
]);

export function sendCanonicalReadUnavailable(response: import('express').Response, reason: string) {
    return response.status(503).send({
        error: 'canonical_storage_unavailable',
        reason: SAFE_CHARACTER_READ_REASONS.has(reason) ? reason : 'canonical_storage_unavailable',
    });
}

export function canonicalReadErrorReason(error: unknown) {
    if (error instanceof CanonicalMigrationBlockedError) return 'canonical_migration_blocked';
    if (error instanceof CanonicalReadBlockedError) return error.safeReason ?? 'canonical_storage_unavailable';
    if (error instanceof CanonicalSqliteDisabledError) {
        if (error.reason === 'migration_blocked') return 'canonical_migration_blocked';
        if (error.reason === 'unsupported') return 'canonical_runtime_unsupported';
        return 'canonical_storage_unavailable';
    }
    return null;
}

/**
 * @param {import("express").Request} request
 * @param {import("express").Response} response
 * @returns {Promise<void>}
 */
export async function sendCharacterListResponse(request: import("express").Request, response: import("express").Response) {
    try {
        const payload = await readCharacterSummaryPayload({
            handle: request.user.profile?.handle ?? null,
            directories: request.user.directories,
            dependencies: createCharacterReadDependencies(),
        });

        if (payload.canonicalUnavailable) return sendCanonicalReadUnavailable(response, payload.canonicalUnavailable);
        response.send(payload.result.data);
    } catch (err) {
        const reason = canonicalReadErrorReason(err);
        if (reason !== null) return sendCanonicalReadUnavailable(response, reason);
        console.error(err);
        const isRangeError = err instanceof RangeError;
        response.status(500).send({ overflow: isRangeError, error: true });
    }
}
