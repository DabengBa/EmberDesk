import fs from 'node:fs';
import path from 'node:path';
import type { Request, RequestHandler } from 'express';
import type { UserDirectoryList } from '../user-types.ts';
import { getPath, isPlainObject, unsetPath } from '../object-utils.ts';
import { forbiddenRegExp } from '../middleware/validateFileName.ts';
import { deepMerge } from '../util.ts';
import { TavernCardValidator } from '../validator/TavernCardValidator.ts';
import { processUnsetSentinels } from './character-card-helpers.ts';
import { editCharacterCard } from './character-write-service.ts';
import type { DeleteCharacterOptions } from './character-write-service.ts';

type Dependencies = {
    getCanonicalCharacterCardJsonSafe: (handle: string | null, directories: UserDirectoryList, avatar: string) => Promise<string | null>;
    listCanonicalAvatarFilenamesSafe: (handle: string | null, directories: UserDirectoryList) => Set<string>;
    createCharacterWriteDependencies: () => DeleteCharacterOptions['dependencies'];
};

type MergeUpdateResult = { ok: boolean; error?: string; skipped?: boolean; cardVersion?: string };

type BulkMergeState = {
    updated: string[];
    skipped: string[];
    failed: string[];
    conflicts: string[];
    missingVersions: string[];
    canonicalCardVersions: Record<string, string>;
};

function createBulkMergeState(): BulkMergeState {
    return {
        updated: [],
        skipped: [],
        failed: [],
        conflicts: [],
        missingVersions: [],
        canonicalCardVersions: Object.create(null),
    };
}

/** Maximum number of characters processed in parallel during bulk merge */
const BULK_MERGE_CONCURRENCY = 10;

/**
 * Reads a character card, applies a merge update (with sentinel-based
 * unsetting), validates the result, and writes it back.
 * @param {string} avatarPath Full path to the character PNG
 * @param {string} avatar     Avatar filename (e.g. "char.png")
 * @param {object} updateData The merge payload to apply
 * @param {import("express").Request} request Express request object
 * @param {((data: any) => boolean) | null} [shouldSkip] Optional function to determine if a character should be skipped based on its original data (used for bulk merge filtering)
 * @returns {Promise<{ok: boolean, error?: string, skipped?: boolean}>} Result of the merge operation, including any validation error
 */
async function mergeCharacterUpdate(dependencies: Dependencies, _avatarPath: string, avatar: string, updateData: object, request: Request, shouldSkip: ((data: object) => boolean) | null = null, expectedCardJson?: string): Promise<MergeUpdateResult> {
    const pngStringData = await dependencies.getCanonicalCharacterCardJsonSafe(request.user.profile?.handle ?? null, request.user.directories, avatar);
    if (!pngStringData) {
        return { ok: false, error: 'Invalid character file' };
    }
    if (expectedCardJson !== undefined && pngStringData !== expectedCardJson) {
        return { ok: false, error: 'character_card_conflict' };
    }

    let character = JSON.parse(pngStringData);

    if (typeof shouldSkip === 'function' && shouldSkip(character)) {
        return { ok: false, skipped: true };
    }

    const update = structuredClone(updateData);
    unsetPath(update, 'json_data');
    unsetPath(update, 'expected_card_json');
    unsetPath(character, 'json_data');

    character = deepMerge(character, update);
    processUnsetSentinels(character, update);

    const validator = new TavernCardValidator(character);
    //Accept either V1 or V2.
    if (!validator.validate()) {
        return { ok: false, error: validator.lastValidationError ?? 'Validation failed' };
    }

    const targetImg = avatar.replace('.png', '');
    const result = await editCharacterCard({
        request,
        avatarUrl: avatar,
        targetFile: targetImg,
        characterData: JSON.stringify(character),
        expectedCardJson,
        dependencies: dependencies.createCharacterWriteDependencies(),
    });

    if (!result.ok) {
        return { ok: false, error: result.message ?? 'Failed to write character data' };
    }

    return { ok: true, cardVersion: result.cardVersion };
}

function resolveBulkTargetAvatars(request: Request, avatars: string[], listCanonicalAvatarFilenamesSafe: Dependencies['listCanonicalAvatarFilenamesSafe']): string[] {
    if (avatars.length > 0) {
        return avatars;
    }

    // Empty array → all characters: directory scan ∪ canonical rows
    // (projection 'off' may leave live characters fileless).
    const files = fs.readdirSync(request.user.directories.characters);
    const fileAvatars = files.filter(file => path.extname(file).toLowerCase() === '.png');
    return [...new Set([
        ...fileAvatars,
        ...listCanonicalAvatarFilenamesSafe(request.user.profile?.handle ?? null, request.user.directories),
    ])];
}

function findInvalidBulkAvatarIndex(avatars: string[]): number {
    return avatars.findIndex(avatar => typeof avatar !== 'string' || forbiddenRegExp.test(avatar) || path.extname(avatar).toLowerCase() !== '.png');
}

function resolveBulkShouldSkip(filter: { path?: unknown } | undefined | null): (character: object) => boolean {
    if (filter && typeof filter.path === 'string') {
        const filterPath = filter.path;
        return (character) => getPath(character, filterPath) === undefined;
    }
    return () => false;
}

async function processBulkMergeOne(dependencies: Dependencies, state: BulkMergeState, avatar: string, data: object, request: Request, shouldSkip: (character: object) => boolean, expectedCardJsonByAvatar: Record<string, unknown> | undefined): Promise<void> {
    const avatarPath = path.join(request.user.directories.characters, avatar);

    try {
        const expected = expectedCardJsonByAvatar && Object.hasOwn(expectedCardJsonByAvatar, avatar) ? expectedCardJsonByAvatar[avatar] : undefined;
        if (typeof expected !== 'string' || !expected) {
            state.failed.push(avatar);
            state.missingVersions.push(avatar);
            return;
        }

        const result = await mergeCharacterUpdate(dependencies, avatarPath, avatar, data, request, shouldSkip, expected);
        if (result.ok) {
            state.updated.push(avatar);
            if (result.cardVersion) state.canonicalCardVersions[avatar] = result.cardVersion;
        } else if (result.skipped) {
            state.skipped.push(avatar);
        } else {
            if (result.error === 'character_card_conflict') state.conflicts.push(avatar);
            console.warn(`Bulk merge failed for ${avatar}:`, result.error);
            state.failed.push(avatar);
        }
    } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'CHARACTER_CARD_CONFLICT') state.conflicts.push(avatar);
        console.error(`Bulk merge failed for ${avatar}:`, error);
        state.failed.push(avatar);
    }
}

async function handleBulkMerge(dependencies: Dependencies, request: Request, response: Parameters<RequestHandler>[1]) {
    const { avatars, data, filter, expected_card_json_by_avatar } = request.body;

    if (!isPlainObject(data)) {
        return response.status(400).send({ message: 'No valid update data provided.' });
    }

    const invalidIndex = findInvalidBulkAvatarIndex(avatars);
    if (invalidIndex !== -1) {
        return response.status(400).send({ message: `Invalid avatar filename: ${avatars[invalidIndex]}` });
    }

    const targetAvatars = resolveBulkTargetAvatars(request, avatars, dependencies.listCanonicalAvatarFilenamesSafe);

    const state = createBulkMergeState();
    const shouldSkip = resolveBulkShouldSkip(filter);

    // Process in parallel with a concurrency limit
    for (let i = 0; i < targetAvatars.length; i += BULK_MERGE_CONCURRENCY) {
        const batch = targetAvatars.slice(i, i + BULK_MERGE_CONCURRENCY);
        await Promise.allSettled(batch.map(avatar => processBulkMergeOne(dependencies, state, avatar, data, request, shouldSkip, expected_card_json_by_avatar)));
    }

    return response.send({ updated: state.updated, skipped: state.skipped, failed: state.failed, conflicts: state.conflicts, missing_versions: state.missingVersions, canonical_card_versions: state.canonicalCardVersions });
}

async function handleSingleMerge(dependencies: Dependencies, request: Request, response: Parameters<RequestHandler>[1]) {
    const update = request.body;
    if (typeof update.expected_card_json !== 'string' || !update.expected_card_json) {
        return response.status(400).send('Error: expected_card_json is required');
    }
    const avatarPath = path.join(request.user.directories.characters, update.avatar);

    const result = await mergeCharacterUpdate(dependencies, avatarPath, update.avatar, update, request, null, update.expected_card_json);
    if (result.ok) {
        response.send({ canonical_card_version: result.cardVersion });
    } else if (result.error === 'character_card_conflict') {
        response.status(409).send({ error: 'character_card_conflict' });
    } else {
        console.warn(result.error);
        response.status(400).send({ message: `Validation failed for ${update.avatar}`, error: result.error });
    }
}

/**
 * Handle a POST request to edit character properties.
 *
 * Operates in two modes depending on the request body:
 *
 * **Single mode** (default behavior) — when `avatar` (string) is present:
 *   Merges the request body with the selected character and validates the
 *   result against TavernCard V2 specification.
 *
 * **Bulk mode** — when `avatars` (array) is present:
 *   Applies the same merge to multiple characters in parallel. Supports:
 *   - An explicit list of avatars, or all characters when the array is empty
 *   - An optional server-side `filter` so only characters where a given
 *     JSON path exists and is non-null are updated
 *
 * In both modes, any value equal to the sentinel `__@@UNSET@@__` will cause
 * that key to be **deleted** from the character card instead of being set.
 *
 * @param {import("express").Request} request - The HTTP request object
 * @param {import("express").Response} response - The HTTP response object
 * @returns {void}
 */
export function createCharacterMergeHandler(dependencies: Dependencies): RequestHandler {
    return async function (request, response) {
        try {
            // ── Bulk mode: avatars array is present ──────────────────
            if (Array.isArray(request.body.avatars)) {
                return await handleBulkMerge(dependencies, request, response);
            }

            // ── Single mode (default behavior) ───────────────────────
            return await handleSingleMerge(dependencies, request, response);
        } catch (exception) {
            if (exception && typeof exception === 'object' && 'code' in exception && exception.code === 'CHARACTER_CARD_CONFLICT') {
                return response.status(409).send({ error: 'character_card_conflict' });
            }
            response.status(500).send({ message: 'Unexpected error while saving character.', error: (exception as { toString(): string }).toString() });
        }
    };
}
