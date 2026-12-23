import fs from 'node:fs';
import path from 'node:path';

import sanitize from '../util-filename.ts';

import { getUniqueName } from '../util.ts';
import { createCharacterCard } from './character-write-service.ts';
import { createCharacterWriteDependencies } from './characters-write-deps.ts';
import { listCanonicalAvatarFilenamesSafe } from './characters-backend.ts';
import type { Request } from 'express';

/**
 * Gets the name for the uploaded PNG file.
 * @param {string} file File name
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {string} - The name for the uploaded PNG file
 */
export function getPngName(file: string, directories: import('../user-types.ts').UserDirectoryList) {
    file = sanitize(file);
    // Name uniqueness spans projected PNGs *and* canonical rows — under
    // projection 'off' the directory may not list every live character.
    const canonicalNames = listCanonicalAvatarFilenamesSafe(null, directories);
    return getUniqueName(file, (name) => fs.existsSync(path.join(directories.characters, `${name}.png`))
        || canonicalNames.has(`${name}.png`),
    { nameBuilder: (base, i) => i === 0 ? base : `${base}${i}`, startIndex: 0, maxTries: 10000 }) ?? file;
}


/**
 * @param {object} options
 * @param {import('express').Request} options.request
 * @param {string} options.fileName
 * @param {string} options.characterData
 * @param {string|Buffer|ArrayBuffer|ArrayBufferView} [options.sourceImage]
 * @param {import('./character-write-service.ts').CreateCharacterOptions['file']} [options.file]
 * @returns {Promise<import('./character-import-service.ts').CharacterImportResult>}
 */


/**
 * @param {object} options
 * @param {import('express').Request} options.request
 * @param {string} options.fileName
 * @param {string} options.characterData
 * @param {string|Buffer|ArrayBuffer|ArrayBufferView} [options.sourceImage]
 * @param {import('./character-write-service.ts').CreateCharacterOptions['file']} [options.file]
 * @returns {Promise<import('./character-import-service.ts').CharacterImportResult>}
 */
export async function persistImportedCharacter({ request, fileName, characterData, sourceImage = undefined, file = undefined }: { request: Request; fileName: string; characterData: string; sourceImage?: string | Buffer | ArrayBuffer | ArrayBufferView; file?: import('./character-write-service.ts').CreateCharacterOptions['file'] }) {
    const normalizedSourceImage = Buffer.isBuffer(sourceImage)
        ? sourceImage
        : ArrayBuffer.isView(sourceImage)
            ? Buffer.from(sourceImage.buffer, sourceImage.byteOffset, sourceImage.byteLength)
            : sourceImage instanceof ArrayBuffer
                ? Buffer.from(sourceImage)
                : sourceImage;

    const result = await createCharacterCard({
        request,
        internalName: fileName,
        characterData,
        file,
        sourceImage: normalizedSourceImage,
        dependencies: createCharacterWriteDependencies(),
    });

    if (!result.ok) {
        return {
            ok: false,
            reason: result.reason ?? 'import_failed',
            message: result.message,
        };
    }

    return {
        ok: true,
        fileName,
        avatarName: result.avatarName,
        refreshHandled: true,
    };
}
