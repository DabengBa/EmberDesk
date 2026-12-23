import fs from 'node:fs';
import path from 'node:path';

import express from 'express';
import type { Request, Response } from 'express';
import type { UserDirectoryList } from '../user-types.ts';

import sanitize from '../util-filename.ts';
import { thumbnailImage } from '../image-processing.ts';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import { imageSize as sizeOf } from 'image-size';

import { getConfigValue, invalidateFirefoxCache } from '../util.ts';
import { isFirefox } from '../express-common.ts';
import { getThumbnailResolution, isAnimatedWebP, isAnimatedApng, thumbnailDimensions as dimensions } from './image-metadata.ts';

export type ThumbnailType = 'avatar';

export const publicRouter = express.Router();
export const apiRouter = express.Router();

export const SKIPPED_EXTENSIONS = new Set(['.apng', '.mp4', '.webm', '.avi', '.mkv', '.flv', '.gif']);
export const ALLOWED_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.apng']);

const thumbnailsEnabled = !!getConfigValue('thumbnails.enabled', true, 'boolean');
const quality = Math.min(100, Math.max(1, Math.trunc(getConfigValue('thumbnails.quality', 85, 'number'))));
const pngFormat = String(getConfigValue('thumbnails.format', 'jpg')).toLowerCase().trim() === 'png';
const THUMBNAIL_MAX_AGE_SECONDS = 3600;
const THUMBNAIL_CACHE_CONTROL = `private, max-age=${THUMBNAIL_MAX_AGE_SECONDS}, must-revalidate`;

export function areThumbnailsEnabled() {
    return thumbnailsEnabled;
}

/**
 * Applies browser-cacheable thumbnail headers for non-Firefox requests.
 * Firefox keeps using the existing no-store workaround path.
 * @param {import('express').Request} request
 * @param {import('express').Response} response
 */
function applyThumbnailCacheHeaders(request: Request, response: Response) {
    if (isFirefox(request)) {
        return;
    }

    response.setHeader('Cache-Control', THUMBNAIL_CACHE_CONTROL);
}

/**
 * Gets a path to thumbnail folder based on the type.
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {ThumbnailType} type Thumbnail type
 * @returns {string} Path to the thumbnails folder
 */
function getThumbnailFolder(directories: UserDirectoryList, type: ThumbnailType) {
    let thumbnailFolder;

    switch (type) {
        case 'avatar':
            thumbnailFolder = directories.thumbnailsAvatar;
            break;
    }

    return thumbnailFolder;
}

/**
 * Gets a path to the original images folder based on the type.
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {ThumbnailType} type Thumbnail type
 * @returns {string} Path to the original images folder
 */
function getOriginalFolder(directories: UserDirectoryList, type: ThumbnailType) {
    let originalFolder;

    switch (type) {
        case 'avatar':
            originalFolder = directories.characters;
            break;
    }

    return originalFolder;
}

/**
 * Removes the generated thumbnail from the disk.
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {ThumbnailType} type Type of the thumbnail
 * @param {string} file Name of the file
 */
export function invalidateThumbnail(directories: UserDirectoryList, type: ThumbnailType, file: string) {
    const folder = getThumbnailFolder(directories, type);
    if (folder === undefined) throw new Error('Invalid thumbnail type');

    const pathToThumbnail = path.join(folder, sanitize(file));

    if (fs.existsSync(pathToThumbnail)) {
        fs.unlinkSync(pathToThumbnail);
    }
    const pathToSidecar = `${pathToThumbnail}.srchash`;
    if (fs.existsSync(pathToSidecar)) {
        fs.unlinkSync(pathToSidecar);
    }
}

/**
 * Resolves the blob-backed source for an avatar thumbnail, or null when the
 * canonical avatar blob is unavailable (file fallback stays authoritative).
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {ThumbnailType} type Thumbnail type
 * @param {string} file Avatar filename
 * @returns {Promise<{contents: Buffer, contentHash: string, mediaType: string}|null>}
 */
async function getBlobSource(directories: UserDirectoryList, type: ThumbnailType, file: string) {
    if (type !== 'avatar') {
        return null;
    }
    try {
        // Dynamic import keeps this route's module surface unchanged for tests
        // that mock ../util.ts — the canonical chain pulls many util exports.
        const { getCharacterAvatarBlobContents } = await import('../canonical-avatar-blob-service.ts');
        const handle = (directories as UserDirectoryList & { handle?: string })?.handle ?? path.basename(path.resolve(directories?.root ?? 'default-user'));
        return await getCharacterAvatarBlobContents({ handle, directories, avatarFilename: file });
    } catch {
        return null;
    }
}

/**
 * Returns the cached thumbnail result when it is still valid, or null when it must be regenerated.
 * @param {string} pathToCachedFile - Path to the cached thumbnail.
 * @param {string} pathToSidecar - Path to the cached source hash sidecar.
 * @param {string} pathToOriginalFile - Path to the original image.
 * @param {ThumbnailType} type - Type of thumbnail to generate.
 * @param {{contents: Buffer, contentHash: string, mediaType: string}|null} blobSource - Blob-backed source, if any.
 * @returns {{path: string, aspectRatio: number, resolution: number}|null} Cached thumbnail result, or null to regenerate.
 */
function getCachedThumbnailResult(pathToCachedFile: string, pathToSidecar: string, pathToOriginalFile: string, type: ThumbnailType, blobSource: Awaited<ReturnType<typeof getBlobSource>>) {
    try {
        if (blobSource) {
            // Blob source is content-addressed: regenerate only when the hash moved.
            const cachedHash = fs.existsSync(pathToSidecar) ? fs.readFileSync(pathToSidecar, 'utf8').trim() : null;
            if (cachedHash !== blobSource.contentHash) {
                return null;
            }
        } else {
            // Check if original image was updated after thumbnail creation
            const originalFileExists = fs.existsSync(pathToOriginalFile);
            if (originalFileExists) {
                const originalStat = fs.statSync(pathToOriginalFile);
                const cachedStat = fs.statSync(pathToCachedFile);

                if (originalStat.mtimeMs > cachedStat.ctimeMs) {
                    // Original file changed, regenerate thumbnail
                    return null;
                }
            }
        }

        const buffer = fs.readFileSync(pathToCachedFile);
        const fileDimensions = sizeOf(buffer);
        const ratio = (fileDimensions.height > 0) ? (fileDimensions.width / fileDimensions.height) : 1.0;
        // When a thumbnail exists, return the current resolution from config so the JSON can be updated.
        const resolution = getThumbnailResolution(type);
        return { path: pathToCachedFile, aspectRatio: ratio, resolution };
    } catch {
        // fall through to regeneration
    }
    return null;
}

/**
 * Checks animated formats before thumbnailing; animated images are served directly.
 * @param {string} file - The filename of the image.
 * @param {string} pathToOriginalFile - Path to the original image.
 * @param {boolean|null} isKnownAnimated - If false, assumes static and skips this check.
 * @param {Buffer|null} sourceBuffer - Optional source bytes.
 * @returns {boolean} Whether the image is animated and generation must be skipped.
 */
function isAnimatedImage(file: string, pathToOriginalFile: string, isKnownAnimated: boolean | null, sourceBuffer: Buffer | null) {
    const fileExtension = path.extname(file).toLowerCase();

    // Animated images are served directly, not flattened into thumbnails.
    // If isKnownAnimated is false, we assume the caller knows it is static and skip this check.
    if (fileExtension === '.webp' && isKnownAnimated !== false) {
        const buffer = sourceBuffer ?? fs.readFileSync(pathToOriginalFile);
        const isAnimated = isAnimatedWebP(buffer);
        if (isAnimated) {
            // The client is expected to handle it.
            return true;
        }
    }

    // For PNG files, check if they are actually APNGs.
    if (fileExtension === '.png' && isKnownAnimated !== false) {
        const buffer = sourceBuffer ?? fs.readFileSync(pathToOriginalFile);
        const isAnimated = isAnimatedApng(buffer);
        if (isAnimated) {
            // The client is expected to handle it.
            return true;
        }
    }

    if (SKIPPED_EXTENSIONS.has(fileExtension)) {
        return true;
    }
    return false;
}

/**
 * Generates or retrieves a thumbnail for a given file.
 * @param {import('../user-types.ts').UserDirectoryList} directories - User's directory configuration.
 * @param {ThumbnailType} type - Type of thumbnail ('avatar').
 * @param {string} file - The filename of the image.
 * @param {boolean} [forceGenerate=false] - Whether to force generation even if a thumbnail exists.
 * @param {boolean|null} [isKnownAnimated=null] - If true, skips generation. If false, assumes static. If null, checks.
 * @returns {Promise<{path: string|null, aspectRatio: number|null, resolution: number|null}>} Path to thumbnail, its aspect ratio, and resolution.
 */
export async function generateThumbnail(directories: UserDirectoryList, type: ThumbnailType, file: string, forceGenerate = false, isKnownAnimated: boolean | null = null) {
    // If the caller has already determined the file is animated, skip processing.
    if (isKnownAnimated) {
        return { path: null, aspectRatio: null, resolution: null };
    }

    const thumbnailFolder = getThumbnailFolder(directories, type);
    const originalFolder = getOriginalFolder(directories, type);
    if (thumbnailFolder === undefined || originalFolder === undefined) throw new Error('Invalid thumbnail type');
    const pathToCachedFile = path.join(thumbnailFolder, file);
    const pathToSidecar = `${pathToCachedFile}.srchash`;

    try {
        const blobSource = await getBlobSource(directories, type, file);
        const pathToOriginalFile = path.join(originalFolder, file);

        // Check if thumbnail already exists and return it if not forcing regeneration
        if (!forceGenerate && fs.existsSync(pathToCachedFile)) {
            const cachedResult = getCachedThumbnailResult(pathToCachedFile, pathToSidecar, pathToOriginalFile, type, blobSource);
            if (cachedResult) {
                return cachedResult;
            }
        }

        if (!blobSource && !fs.existsSync(pathToOriginalFile)) {
            console.error(`[generateThumbnail] Cannot generate thumbnail, original file not found: ${pathToOriginalFile}`);
            return { path: null, aspectRatio: null, resolution: null };
        }

        const sourceBuffer = blobSource?.contents ?? null;

        if (isAnimatedImage(file, pathToOriginalFile, isKnownAnimated, sourceBuffer)) {
            return { path: null, aspectRatio: null, resolution: null };
        }

        // Process the image to generate thumbnail
        const result = await processSingleImage(file, originalFolder, thumbnailFolder, type, sourceBuffer);
        if (result.success && blobSource) {
            writeFileAtomicSync(pathToSidecar, blobSource.contentHash!);
        }
        if (result.success) {
            return { path: pathToCachedFile, aspectRatio: result.aspectRatio ?? null, resolution: result.resolution ?? null };
        } else {
            console.error(`[generateThumbnail] Failed to process image ${file}:`, result.error);
            return { path: null, aspectRatio: null, resolution: null };
        }
    } catch (error) {
        console.error(`[generateThumbnail] Unexpected error processing ${file}:`, error);
        return { path: null, aspectRatio: null, resolution: null };
    }
}

/**
 * Processes a single image to generate its thumbnail.
 * @param {string} file - The filename of the image.
 * @param {string} originalFolder - Path to the original image folder.
 * @param {string} thumbnailFolder - Path to the thumbnail output folder.
 * @param {ThumbnailType} type - The type of thumbnail to generate.
 * @param {Buffer|null} [sourceBuffer] - Optional source bytes (blob-backed sources skip disk reads).
 * @returns {Promise<{success: boolean, filename?: string, error?: string, aspectRatio?: number, resolution?: number}>} Result of the processing.
 */
async function processSingleImage(file: string, originalFolder: string, thumbnailFolder: string, type: ThumbnailType, sourceBuffer: Buffer | null = null) {
    const pathToOriginalFile = path.join(originalFolder, file);
    const pathToCachedFile = path.join(thumbnailFolder, file);

    try {
        const fileBuffer = sourceBuffer ?? fs.readFileSync(pathToOriginalFile);
        const thumbnailResolution = getThumbnailResolution(type);
        const [width, height] = dimensions[type];
        const { buffer, aspectRatio } = await thumbnailImage(fileBuffer, { width, height, format: pngFormat ? 'png' : 'jpg', quality });

        writeFileAtomicSync(pathToCachedFile, buffer);

        return { success: true, aspectRatio, resolution: thumbnailResolution };
    } catch (error) {
        console.warn(`[Thumbnails] Failed to process image ${file}:`, error);
        return { success: false, filename: file, error: (error as Error).message };
    }
}

/**
 * Public endpoint for serving thumbnails.
 * @param {express.Request} request - The Express request object.
 * @param {express.Response} response - The Express response object.
 */
publicRouter.get('/', async function (request, response) {
    try {
        const { file: rawFile, type, animated } = request.query;
        if (typeof rawFile !== 'string' || typeof type !== 'string') return response.sendStatus(400);
        if (type !== 'avatar') return response.sendStatus(400);

        const file = sanitize(rawFile);
        if (file !== rawFile) return response.sendStatus(403);

        const serveOriginal = async () => {
            const blobSource = await getBlobSource(request.user.directories, type, file);
            if (blobSource) {
                applyThumbnailCacheHeaders(request, response);
                invalidateFirefoxCache(file, request, response);
                response.setHeader('Content-Type', blobSource.mediaType ?? 'image/png');
                return response.send(blobSource.contents);
            }
            const folder = getOriginalFolder(request.user.directories, type);
            const pathToOriginalFile = path.resolve(path.join(folder, file));
            if (!fs.existsSync(pathToOriginalFile)) return response.sendStatus(404);
            applyThumbnailCacheHeaders(request, response);
            invalidateFirefoxCache(pathToOriginalFile, request, response);
            return response.sendFile(pathToOriginalFile);
        };

        if (!thumbnailsEnabled) {
            return serveOriginal();
        }

        const animatedEnabled = animated === 'true';
        const fileExtension = path.extname(file).toLowerCase();
        const isAnimatedFormat = SKIPPED_EXTENSIONS.has(fileExtension);

        // Serve original for animated formats or GIFs
        if (animatedEnabled && isAnimatedFormat) {
            return serveOriginal();
        }

        if (fileExtension === '.gif') {
            return serveOriginal();
        }

        const thumbnailFolder = getThumbnailFolder(request.user.directories, type);
        const pathToCachedFile = path.join(thumbnailFolder, file);

        // Try to generate thumbnail if it doesn't exist
        if (!fs.existsSync(pathToCachedFile)) {
            const thumbResult = await generateThumbnail(request.user.directories, type, file, false);
            // If generation failed (path is null), serve the original file
            if (!thumbResult.path) {
                return serveOriginal();
            }
        }

        if (fs.existsSync(pathToCachedFile)) {
            applyThumbnailCacheHeaders(request, response);
            invalidateFirefoxCache(pathToCachedFile, request, response);
            return response.sendFile(file, { root: thumbnailFolder, dotfiles: 'allow' });
        }

        // Send a 404 so the frontend can display a placeholder
        return response.sendStatus(404);
    } catch (error) {
        console.error('Failed getting thumbnail', error);
        return response.sendStatus(500);
    }
});

export const router = express.Router();
router.use(publicRouter);
router.use(apiRouter);
