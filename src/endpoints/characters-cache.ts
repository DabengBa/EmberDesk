import path from 'node:path';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';

import storage from 'node-persist';

import { DEFAULT_AVATAR_PATH } from '../constants.ts';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import { invalidateThumbnail } from './thumbnails.ts';
import {
    invalidateCanonicalCharacterAuditSafe,
    recordCharacterAvatarBlobSafe,
    recordCharacterProjectionLedgerSafe,
    startThumbnailPregeneration,
} from './characters-backend.ts';
import { parseImageBuffer, tryReadImage } from './characters-image.ts';
import { MemoryLimitedMap, getConfigValue } from '../util.ts';
import { parse, write } from '../character-card-parser.ts';
import { getUserDirectories } from '../user-directories.ts';
import type { Response } from 'express';
import type { UserDirectoryList } from '../user-types.ts';
import type { CharacterCrop } from './character-write-service.ts';

// With 100 MB limit it would take roughly 3000 characters to reach this limit
export const memoryCacheCapacity = getConfigValue('performance.memoryCacheCapacity', '100mb');
export const memoryCache = new MemoryLimitedMap(memoryCacheCapacity);
// Some Android devices require tighter memory management
export const isAndroid = process.platform === 'android';
// Use shallow character data for the character list
export const useShallowCharacters = !!getConfigValue('performance.lazyLoadCharacters', false, 'boolean');
export const useDiskCache = !!getConfigValue('performance.useDiskCache', true, 'boolean');


export function isInteractionPerfModeEnabled() {
    return process.env.EMBERDESK_INTERACTION_PERF_MODE === '1';
}

export function applyInteractionPerfHeaders(response: Response, pathName: string | undefined, startedAt: number, _directories: UserDirectoryList | null = null) {
    if (!isInteractionPerfModeEnabled()) {
        return;
    }

    const durationMs = Math.max(0, performance.now() - startedAt);
    response.set('X-EmberDesk-Interaction-Path', pathName as string);
    response.set('Server-Timing', `route;dur=${durationMs.toFixed(1)}`);
}

export class DiskCache {
    /**
     * @type {string}
     * @readonly
     */
    static DIRECTORY = 'characters';

    /**
     * @type {number}
     * @readonly
     */
    static SYNC_INTERVAL = 5 * 60 * 1000;

    /** @type {import('node-persist').LocalStorage} */
    #instance: import('node-persist').LocalStorage | undefined;

    /** @type {NodeJS.Timeout} */
    #syncInterval: NodeJS.Timeout | undefined;

    /**
     * Queue of user handles to sync.
     * @type {Set<string>}
     * @readonly
     */
    syncQueue = new Set<string>();

    /**
     * Path to the cache directory.
     * @returns {string}
     */
    get cachePath() {
        return path.join(globalThis.DATA_ROOT, '_cache', DiskCache.DIRECTORY);
    }

    /**
     * Returns the list of hashed keys in the cache.
     * @returns {string[]}
     */
    get hashedKeys() {
        return fs.readdirSync(this.cachePath);
    }

    /**
     * Processes the synchronization queue.
     * @returns {Promise<void>}
     */
    async #syncCacheEntries() {
        try {
            if (!useDiskCache || this.syncQueue.size === 0) {
                return;
            }

            const directories = [...this.syncQueue].map(entry => getUserDirectories(entry));
            this.syncQueue.clear();

            await this.verify(directories);
        } catch (error) {
            console.error('Error while synchronizing cache entries:', error);
        }
    }

    /**
     * Gets the disk cache instance.
     * @returns {Promise<import('node-persist').LocalStorage>}
     */
    async instance() {
        if (this.#instance) {
            return this.#instance;
        }

        const options: storage.InitOptions & { maxFileDescriptors: number } = {
            dir: this.cachePath,
            ttl: false,
            forgiveParseErrors: true,
            expiredInterval: 0,
            maxFileDescriptors: 100,
        };
        this.#instance = storage.create(options);
        await this.#instance.init();
        this.#syncInterval = setInterval(this.#syncCacheEntries.bind(this), DiskCache.SYNC_INTERVAL);
        return this.#instance;
    }

    /**
     * Verifies disk cache size and prunes it if necessary.
     * @param {import('../user-types.ts').UserDirectoryList[]} directoriesList List of user directories
     * @returns {Promise<void>}
     */
    async verify(directoriesList: import('../user-types.ts').UserDirectoryList[]) {
        try {
            if (!useDiskCache) {
                return;
            }

            const cache = await this.instance();
            const validKeys = new Set();
            for (const dir of directoriesList) {
                const files = fs.readdirSync(dir.characters, { withFileTypes: true });
                for (const file of files.filter(f => f.isFile() && path.extname(f.name) === '.png')) {
                    const filePath = path.join(dir.characters, file.name);
                    const cacheKey = getCacheKey(filePath);
                    validKeys.add(path.parse(cache.getDatumPath(cacheKey)).base);
                }
            }
            for (const key of this.hashedKeys) {
                if (!validKeys.has(key)) {
                    await cache.removeItem(key);
                }
            }
        } catch (error) {
            console.error('Error while verifying disk cache:', error);
        }
    }

    dispose() {
        if (this.#syncInterval) {
            clearInterval(this.#syncInterval);
        }
    }
}

export const diskCache = new DiskCache();

/**
 * Gets the cache key for the specified image file.
 * @param {string} inputFile - Path to the image file
 * @returns {string} - Cache key
 */

/**
 * Gets the cache key for the specified image file.
 * @param {string} inputFile - Path to the image file
 * @returns {string} - Cache key
 */
export function getCacheKey(inputFile: string) {
    if (fs.existsSync(inputFile)) {
        const stat = fs.statSync(inputFile);
        return `${inputFile}-${stat.mtimeMs}`;
    }

    return inputFile;
}

/**
 * Reads the character card from the specified image file.
 * @param {string} inputFile - Path to the image file
 * @param {string} inputFormat - 'png'
 * @returns {Promise<string | undefined>} - Character card data
 */

/**
 * Reads the character card from the specified image file.
 * @param {string} inputFile - Path to the image file
 * @param {string} inputFormat - 'png'
 * @returns {Promise<string | undefined>} - Character card data
 */
export async function readCharacterData(inputFile: string, inputFormat: string = 'png') {
    const cacheKey = getCacheKey(inputFile);
    if (memoryCache.has(cacheKey)) {
        return memoryCache.get(cacheKey);
    }
    if (useDiskCache) {
        try {
            const cache = await diskCache.instance();
            const cachedData = await cache.getItem(cacheKey);
            if (cachedData) {
                return cachedData;
            }
        } catch (error) {
            console.warn('Error while reading from disk cache:', error);
        }
    }

    const result = await parse(inputFile, inputFormat);
    if (!isAndroid) {
        memoryCache.set(cacheKey, result);
    }
    if (useDiskCache) {
        try {
            const cache = await diskCache.instance();
            await cache.setItem(cacheKey, result);
        } catch (error) {
            console.warn('Error while writing to disk cache:', error);
        }
    }
    return result;
}

/**
 * Writes the character card to the specified image file.
 * @param {string|Buffer} inputFile - Path to the image file or image buffer
 * @param {string} data - Character card data
 * @param {string} outputFile - Target image file name
 * @param {import('express').Request} request - Express request obejct
 * @param {Crop|undefined} crop - Crop parameters
 * @param {{ shouldRegenerateThumbnail?: boolean }} [options] - Thumbnail regeneration options
 * @returns {Promise<boolean>} - True if the operation was successful
 */

/**
 * Writes the character card to the specified image file.
 * @param {string|Buffer} inputFile - Path to the image file or image buffer
 * @param {string} data - Character card data
 * @param {string} outputFile - Target image file name
 * @param {import('express').Request} request - Express request obejct
 * @param {Crop|undefined} crop - Crop parameters
 * @param {{ shouldRegenerateThumbnail?: boolean }} [options] - Thumbnail regeneration options
 * @returns {Promise<boolean>} - True if the operation was successful
 */
export async function writeCharacterData(inputFile: string|Buffer, data: string, outputFile: string, request: import('express').Request, crop: CharacterCrop | undefined = undefined, options: { shouldRegenerateThumbnail?: boolean; projection?: string; skipCanonicalAuditInvalidation?: boolean } = {}) {
    try {
        const outputImagePath = path.join(request.user.directories.characters, `${outputFile}.png`);
        const outputAvatarName = path.parse(outputImagePath).base;
        const shouldRegenerateThumbnail = options.shouldRegenerateThumbnail ?? true;

        if (options.projection === 'off') {
            // Canonical rows are already committed; the PNG file is an export
            // surface. Only keep the avatar blob + thumbnail warm when a real
            // image source was provided (card-only edits and renames may not
            // have one — their blobs are handled by canonical transactions).
            const hasImageSource = Buffer.isBuffer(inputFile)
                || (typeof inputFile === 'string' && fs.existsSync(inputFile));
            if (!hasImageSource) {
                return true;
            }
            const inputImage = await (async () => {
                try {
                    return Buffer.isBuffer(inputFile)
                        ? await parseImageBuffer(inputFile, crop)
                        : await tryReadImage(inputFile, crop);
                } catch (error) {
                    console.warn('Failed to read image; using fallback avatar.', error);
                    return await fs.promises.readFile(DEFAULT_AVATAR_PATH);
                }
            })();
            const outputImage = write(inputImage, data);
            recordCharacterAvatarBlobSafe(request.user.profile?.handle ?? null, request.user.directories, outputAvatarName, outputImage);
            startThumbnailPregeneration(request.user.directories, 'avatar', outputAvatarName, null, shouldRegenerateThumbnail);
            return true;
        }

        // Reset the cache
        for (const key of memoryCache.keys()) {
            if (Buffer.isBuffer(inputFile)) {
                break;
            }
            if (key.startsWith(inputFile)) {
                memoryCache.delete(key);
                break;
            }
        }
        if (useDiskCache && !Buffer.isBuffer(inputFile)) {
            diskCache.syncQueue.add(request.user.profile.handle);
        }
        /**
         * Read the image, resize, and save it as a PNG into the buffer.
         * @returns {Promise<Buffer>} Image buffer
         */
        async function getInputImage() {
            try {
                if (Buffer.isBuffer(inputFile)) {
                    return await parseImageBuffer(inputFile, crop);
                }

                return await tryReadImage(inputFile, crop);
            } catch (error) {
                const message = Buffer.isBuffer(inputFile) ? 'Failed to read image buffer.' : `Failed to read image: ${inputFile}.`;
                console.warn(message, 'Using a fallback image.', error);
                return await fs.promises.readFile(DEFAULT_AVATAR_PATH);
            }
        }

        if (shouldRegenerateThumbnail && fs.existsSync(outputImagePath)) {
            invalidateThumbnail(request.user.directories, 'avatar', outputAvatarName);
        }

        const inputImage = await getInputImage();

        // Get the chunks
        const outputImage = write(inputImage, data);

        writeFileAtomicSync(outputImagePath, outputImage);
        recordCharacterProjectionLedgerSafe(request.user.profile?.handle ?? null, request.user.directories, outputAvatarName, outputImage);
        recordCharacterAvatarBlobSafe(request.user.profile?.handle ?? null, request.user.directories, outputAvatarName, outputImage);
        if (!options.skipCanonicalAuditInvalidation) {
            invalidateCanonicalCharacterAuditSafe(request.user.profile?.handle ?? null, request.user.directories, `character_write:${outputAvatarName}`);
        }
        startThumbnailPregeneration(request.user.directories, 'avatar', outputAvatarName, null, shouldRegenerateThumbnail);
        return true;
    } catch (err) {
        console.error(err);
        return false;
    }
}
