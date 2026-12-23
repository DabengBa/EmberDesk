import fs from 'node:fs';
import path from 'node:path';
import { getPath } from './object-utils.ts';
import sanitize from './util-filename.ts';
import { sync as writeFileAtomicSync } from 'write-file-atomic';
import { extractFileFromZipBuffer, extractFilesFromZipBuffer, normalizeZipEntryPath, ensureDirectory } from './util.ts';
import { DEFAULT_AVATAR_PATH } from './constants.ts';
import type { UserDirectoryList } from './user-types.ts';

type CharXAsset = { type: string; name: string; ext: string; zipPath: string; order: number };
type StoredCharXAsset = CharXAsset & { storageCategory: string; baseName: string };
type CharXCard = { data?: { assets?: Array<{ uri?: unknown; ext?: string; type?: unknown; name?: unknown } | null> } };

// 'embeded://' is intentional - RisuAI exports use this misspelling
const CHARX_EMBEDDED_URI_PREFIXES = ['embeded://', 'embedded://', '__asset:'];
const CHARX_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'apng', 'avif', 'bmp', 'jfif']);
const CHARX_EXPRESSION_TYPES = new Set(['emotion', 'expression', 'sprite']);
const CHARX_BACKGROUND_TYPES = new Set(['background']);

// ZIP local file header signature: PK\x03\x04
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4B, 0x03, 0x04]);

/**
 * Find ZIP data start in buffer (handles SFX/self-extracting archives).
 * @param {Buffer} buffer
 * @returns {Buffer} Buffer starting at ZIP signature, or original if not found
 */
function findZipStart(buffer: Buffer) {
    const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const index = buf.indexOf(ZIP_SIGNATURE);
    if (index > 0) {
        return buf.slice(index);
    }
    return buf;
}

/**
 * @typedef {Object} CharXAsset
 * @property {string} type - Asset type (emotion, expression, background, etc.)
 * @property {string} name - Asset name from metadata
 * @property {string} ext - File extension (lowercase, no dot)
 * @property {string} zipPath - Normalized path within the ZIP archive
 * @property {number} order - Original index in assets array
 * @property {string} [storageCategory] - 'background' | 'misc' (set by mapCharXAssetsForStorage)
 * @property {string} [baseName] - Normalized filename base (set by mapCharXAssetsForStorage)
 */

/**
 * @typedef {Object} CharXParseResult
 * @property {Object} card - Parsed card.json (CCv2 or CCv3 spec)
 * @property {string|Buffer} avatar - Avatar image buffer or DEFAULT_AVATAR_PATH
 * @property {CharXAsset[]} auxiliaryAssets - Assets mapped for storage
 * @property {number} skippedExpressions - Recognized expression assets excluded from storage
 * @property {Map<string, Buffer>} extractedBuffers - Map of zipPath to extracted buffer
 */

export class CharXParser {
    #data;

    /**
     * @param {ArrayBuffer|Buffer} data
     */
    constructor(data: ArrayBuffer|Buffer) {
        // Handle SFX (self-extracting) ZIP archives by finding the actual ZIP start
        this.#data = findZipStart(Buffer.isBuffer(data) ? data : Buffer.from(data));
    }

    /**
     * Parse the CharX archive and extract card data and assets.
     * @returns {Promise<CharXParseResult>}
     */
    async parse() {
        // The archive helper passes this buffer through to the ZIP reader; its
        // legacy declaration only names ArrayBufferLike.
        const cardBuffer = await extractFileFromZipBuffer(this.#data, 'card.json');

        if (!cardBuffer) {
            throw new Error('Failed to extract card.json from CharX file');
        }

        const card = JSON.parse(cardBuffer.toString());

        if (card.spec === undefined) {
            throw new Error('Invalid CharX card file: missing spec field');
        }

        const embeddedAssets = this.collectCharXAssets(card);
        const iconAsset = this.pickCharXIconAsset(embeddedAssets);
        const report = { skippedExpressions: 0 };
        const auxiliaryAssets = this.mapCharXAssetsForStorage(embeddedAssets, report);

        const archivePaths = new Set<string>();

        if (iconAsset?.zipPath) {
            archivePaths.add(iconAsset.zipPath);
        }
        for (const asset of auxiliaryAssets) {
            if (asset?.zipPath) {
                archivePaths.add(asset.zipPath);
            }
        }

        let extractedBuffers = new Map<string, Buffer>();
        if (archivePaths.size > 0) {
            extractedBuffers = await extractFilesFromZipBuffer(this.#data, [...archivePaths]);
        }

        /** @type {string|Buffer} */
        let avatar: string | Buffer = DEFAULT_AVATAR_PATH;
        if (iconAsset?.zipPath) {
            const iconBuffer = extractedBuffers.get(iconAsset.zipPath);
            if (iconBuffer) {
                avatar = iconBuffer;
            }
        }

        return { card, avatar, auxiliaryAssets, extractedBuffers, skippedExpressions: report.skippedExpressions };
    }

    getEmbeddedZipPathFromUri(uri: unknown) {
        if (typeof uri !== 'string') {
            return null;
        }

        const trimmed = uri.trim();
        if (!trimmed) {
            return null;
        }

        const lower = trimmed.toLowerCase();
        for (const prefix of CHARX_EMBEDDED_URI_PREFIXES) {
            if (lower.startsWith(prefix)) {
                const rawPath = trimmed.slice(prefix.length);
                return normalizeZipEntryPath(rawPath);
            }
        }

        return null;
    }

    /**
     * Normalize extension string: lowercase, strip leading dot.
     * @param {string} ext
     * @returns {string}
     */
    normalizeExtString(ext: string) {
        if (typeof ext !== 'string') return '';
        return ext.trim().toLowerCase().replace(/^\./, '');
    }

    /**
     * Strip trailing image extension from asset name if present.
     * Handles cases like "image.png" with ext "png" → "image" (avoids "image.png.png")
     * @param {string} name - Asset name that may contain extension
     * @param {string} expectedExt - The expected extension (lowercase, no dot)
     * @returns {string} Name with trailing extension stripped if it matched
     */
    stripTrailingImageExtension(name: string, expectedExt: string) {
        if (!name || !expectedExt) return name;
        const lower = name.toLowerCase();
        // Check if name ends with the expected extension
        if (lower.endsWith(`.${expectedExt}`)) {
            return name.slice(0, -(expectedExt.length + 1));
        }
        // Also check for any known image extension at the end
        for (const ext of CHARX_IMAGE_EXTENSIONS) {
            if (lower.endsWith(`.${ext}`)) {
                return name.slice(0, -(ext.length + 1));
            }
        }
        return name;
    }

    deriveCharXAssetExtension(assetExt: string | undefined, zipPath: string) {
        const metaExt = this.normalizeExtString(assetExt as string);
        const pathExt = this.normalizeExtString(path.extname(zipPath || ''));
        return metaExt || pathExt;
    }

    collectCharXAssets(card: CharXCard) {
        const assets = getPath(card, 'data.assets');
        if (!Array.isArray(assets)) {
            return [];
        }

        return assets.map((asset, index) => {
            if (!asset) {
                return null;
            }

            const zipPath = this.getEmbeddedZipPathFromUri(asset.uri);
            if (!zipPath) {
                return null;
            }

            const ext = this.deriveCharXAssetExtension(asset.ext, zipPath);
            const type = typeof asset.type === 'string' ? asset.type.toLowerCase() : '';
            const name = typeof asset.name === 'string' ? asset.name : '';

            return {
                type,
                name,
                ext,
                zipPath,
                order: index,
            };
        }).filter(Boolean) as CharXAsset[];
    }

    pickCharXIconAsset(assets: CharXAsset[]) {
        const iconAssets = assets.filter(asset => asset.type === 'icon' && CHARX_IMAGE_EXTENSIONS.has(asset.ext) && asset.zipPath);
        if (iconAssets.length === 0) {
            return null;
        }

        const mainIcon = iconAssets.find(asset => asset.name?.toLowerCase() === 'main');
        return mainIcon || iconAssets[0];
    }

    /**
     * Normalize asset name for filesystem storage.
     * @param {string} name - Original asset name
     * @param {string} fallback - Fallback name if normalization fails
     * @returns {string} Normalized filename base (without extension)
     */
    getCharXAssetBaseName(name: string, fallback: string) {
        const cleaned = (String(name ?? '').trim() || '');
        if (!cleaned) {
            return fallback.toLowerCase();
        }

        const separator = '_';
        // Convert to lowercase, collapse non-alphanumeric runs to separator, trim edges
        const base = cleaned
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, separator)
            .replace(new RegExp(`^${separator}|${separator}$`, 'g'), '');

        if (!base) {
            return fallback.toLowerCase();
        }

        const sanitized = sanitize(base);
        return (sanitized || fallback).toLowerCase();
    }

    mapCharXAssetsForStorage(assets: CharXAsset[], report = { skippedExpressions: 0 }) {
        return assets.reduce<StoredCharXAsset[]>((acc, asset) => {
            if (!asset?.zipPath) {
                return acc;
            }

            const ext = (asset.ext || '').toLowerCase();
            if (!CHARX_IMAGE_EXTENSIONS.has(ext)) {
                return acc;
            }

            if (asset.type === 'icon' || asset.type === 'user_icon') {
                return acc;
            }

            if (CHARX_EXPRESSION_TYPES.has(asset.type)) {
                // Expressions are no longer persisted as character sprite assets.
                report.skippedExpressions += 1;
                return acc;
            }

            let storageCategory;
            if (CHARX_BACKGROUND_TYPES.has(asset.type)) {
                storageCategory = 'background';
            } else {
                storageCategory = 'misc';
            }

            // Strip trailing extension from name if present (e.g., "image.png" with ext "png")
            const nameWithoutExt = this.stripTrailingImageExtension(asset.name, ext);
            acc.push({
                ...asset,
                ext,
                storageCategory,
                baseName: this.getCharXAssetBaseName(nameWithoutExt, `${storageCategory}-${asset.order ?? 0}`),
            });

            return acc;
        }, []);
    }
}

/**
 * Delete existing file with same base name (any extension) before overwriting.
 * @param {string} dirPath - Directory path
 * @param {string} baseName - Base filename without extension
 */
function deleteExistingByBaseName(dirPath: string, baseName: string) {
    try {
        const files = fs.readdirSync(dirPath, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name);
        for (const file of files) {
            if (path.parse(file).name === baseName) {
                fs.unlinkSync(path.join(dirPath, file));
            }
        }
    } catch {
        // Directory doesn't exist yet or other error, that's fine
    }
}

/**
 * Persist extracted CharX assets to appropriate user directories.
 * Note: Uses sync writes consistent with existing file handling.
 * @param {Array} assets - Mapped assets from CharXParser
 * @param {Map<string, Buffer>} bufferMap - Extracted file buffers
 * @param {Object} directories - User directories object
 * @param {string} characterFolder - Character folder name (sanitized)
 * @returns {Promise<{backgrounds: number, misc: number, skipped: number, failed: number}>}
 */
type CharXSummary = { backgrounds: number; misc: number; skipped: number; failed: number };
type CharXStorageTarget = UserDirectoryList & { handle?: string };

function createMiscPathResolver(directories: CharXStorageTarget, characterFolder: string) {
    let miscPath: string | null = null;
    return () => {
        if (miscPath) {
            return miscPath;
        }
        // Use the image gallery path: user/images/{characterName}/
        const candidate = path.join(directories.userImages, characterFolder);
        if (!ensureDirectory(candidate)) {
            return null;
        }
        miscPath = candidate;
        return miscPath;
    };
}

function persistCharXBackground(asset: StoredCharXAsset, buffer: Buffer, directories: CharXStorageTarget, characterFolder: string) {
    // Store in character-specific backgrounds folder: characters/{charName}/backgrounds/
    const backgroundDir = path.join(directories.characters, characterFolder, 'backgrounds');
    if (!ensureDirectory(backgroundDir)) {
        return false;
    }
    // Delete existing background with same base name
    deleteExistingByBaseName(backgroundDir, asset.baseName);
    const fileName = `${asset.baseName}.${asset.ext || 'png'}`;
    writeFileAtomicSync(path.join(backgroundDir, fileName), buffer);
    return true;
}

async function writeCanonicalUserImage(asset: StoredCharXAsset, buffer: Buffer, directories: CharXStorageTarget, characterFolder: string, handle: string | null) {
    const fileName = `${asset.baseName}.${asset.ext || 'png'}`;
    const compatibilityPath = `user/images/${characterFolder}/${fileName}`;
    try {
        const { ensureCanonicalSliceBackend } = await import('./canonical-backend.ts');
        const { writeCanonicalManagedMedia } = await import('./endpoints/canonical-managed-media-write-service.ts');
        const resolvedHandle = handle ?? directories.handle ?? path.basename(path.resolve(directories.root));
        await ensureCanonicalSliceBackend('managed_media', directories, resolvedHandle);
        const canonicalResult = await writeCanonicalManagedMedia({
            handle: resolvedHandle,
            directories,
            compatibilityPath,
            ownerType: 'user_image',
            ownerId: compatibilityPath,
            role: 'user_image',
            displayName: fileName,
            contents: buffer,
        });
        return !!(canonicalResult as { authorityCommitted?: boolean }).authorityCommitted;
    } catch (error) {
        console.warn(`CharX: Canonical write skipped for ${compatibilityPath}:`, error);
        return false;
    }
}

async function persistCharXMisc(asset: StoredCharXAsset, buffer: Buffer, directories: CharXStorageTarget, characterFolder: string, handle: string | null, ensureMiscPath: () => string | null) {
    const fileName = `${asset.baseName}.${asset.ext || 'png'}`;
    const committed = await writeCanonicalUserImage(asset, buffer, directories, characterFolder, handle);
    if (!committed) {
        const miscDir = ensureMiscPath();
        if (!miscDir) {
            return false;
        }
        // Overwrite existing misc asset with same name
        const filePath = path.join(miscDir, fileName);
        writeFileAtomicSync(filePath, buffer);
    }
    return true;
}

export async function persistCharXAssets(assets: StoredCharXAsset[], bufferMap: Map<string, Buffer>, directories: CharXStorageTarget, characterFolder: string, { handle = null }: { handle?: string | null } = {}) {
    const summary: CharXSummary = { backgrounds: 0, misc: 0, skipped: 0, failed: 0 };
    if (!Array.isArray(assets) || assets.length === 0) {
        return summary;
    }

    const ensureMiscPath = createMiscPathResolver(directories, characterFolder);

    for (const asset of assets) {
        if (!asset?.zipPath) {
            summary.skipped += 1;
            continue;
        }
        const buffer = bufferMap.get(asset.zipPath);
        if (!buffer) {
            console.warn(`CharX: Asset ${asset.zipPath} missing or unsupported, skipping.`);
            summary.skipped += 1;
            continue;
        }

        try {
            if (asset.storageCategory === 'background') {
                if (!persistCharXBackground(asset, buffer, directories, characterFolder)) {
                    summary.failed += 1;
                    continue;
                }
                summary.backgrounds += 1;
                continue;
            }

            if (asset.storageCategory === 'misc') {
                // user/images/* is a managed-media domain: write through the
                // canonical service so the asset stays listable under
                // projection 'off'. Fall back to a plain file write when the
                // canonical slice is unavailable.
                if (!await persistCharXMisc(asset, buffer, directories, characterFolder, handle, ensureMiscPath)) {
                    summary.failed += 1;
                    continue;
                }
                summary.misc += 1;
            }
        } catch (error) {
            summary.failed += 1;
            console.warn(`CharX: Failed to save asset "${asset.name}": ${(error as Error).message}`);
        }
    }

    return summary;
}
