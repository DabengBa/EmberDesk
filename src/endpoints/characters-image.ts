import fs from 'node:fs';

import { avatarToPng } from '../image-processing.ts';
import { toShallow } from './character-card-helpers.ts';
import { buildCharacterFileSnapshotRow, processCharacterFileSnapshot } from './character-file-snapshot.ts';
import { getCharaCardV2 } from './character-card-v2.ts';
import { readCharacterData } from './characters-cache.ts';
import type { UserDirectoryList } from '../user-types.ts';
import type { CharacterCrop } from './character-write-service.ts';

/**
 * Applies avatar crop and resize operations to an image.
 * @param {Buffer|string} input Image bytes or path
 * @param {Crop|undefined} [crop] Crop parameters
 * @returns {Promise<Buffer>} Processed image buffer
 */
export async function applyAvatarCropResize(input: Buffer|string, crop?: CharacterCrop) {
    return await avatarToPng(input, crop);
}

/**
 * Parses an image buffer and applies crop if defined.
 * @param {Buffer} buffer Buffer of the image
 * @param {Crop|undefined} [crop] Crop parameters
 * @returns {Promise<Buffer>} Image buffer
 */

/**
 * Parses an image buffer and applies crop if defined.
 * @param {Buffer} buffer Buffer of the image
 * @param {Crop|undefined} [crop] Crop parameters
 * @returns {Promise<Buffer>} Image buffer
 */
export async function parseImageBuffer(buffer: Buffer, crop?: CharacterCrop) {
    return await applyAvatarCropResize(buffer, crop);
}

/**
 * Reads an image file and applies crop if defined.
 * @param {string} imgPath Path to the image file
 * @param {Crop|undefined} crop Crop parameters
 * @returns {Promise<Buffer>} Image buffer
 */

/**
 * Reads an image file and applies crop if defined.
 * @param {string} imgPath Path to the image file
 * @param {Crop|undefined} crop Crop parameters
 * @returns {Promise<Buffer>} Image buffer
 */
export async function tryReadImage(imgPath: string, crop?: CharacterCrop) {
    try {
        return await applyAvatarCropResize(imgPath, crop);
    } catch (error) {
        // If it's an unsupported type of image (APNG) - just read the file as buffer
        console.error(`Failed to read image: ${imgPath}`, error);
        return fs.readFileSync(imgPath);
    }
}

export const processCharacter = async (item: string, directories: UserDirectoryList, { shallow }: { shallow: boolean }) => {
    const character = await processCharacterFileSnapshot({
        avatar: item,
        directories,
        readCharacterData,
        getCharaCardV2,
    });
    return shallow ? toShallow(character) : character;
};


/**
 * Builds a canonical snapshot row using the production card decoder and
 * normalizer. Shared by the runtime slice initializer and the repair CLI so
 * both produce byte-identical card_json payloads.
 */

/**
 * Builds a canonical snapshot row using the production card decoder and
 * normalizer. Shared by the runtime slice initializer and the repair CLI so
 * both produce byte-identical card_json payloads.
 */
export function buildCharacterSnapshotRowForBackend(avatar: string, directories: UserDirectoryList) {
    return buildCharacterFileSnapshotRow({
        avatar,
        directories,
        readCharacterData,
        getCharaCardV2,
    });
}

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
