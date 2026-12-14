import { record } from '../runtime-log.ts';
import fs from 'node:fs';
import path from 'node:path';

import { createContentImportRouter } from './content-import-routes.ts';

import { getConfigValue, color } from '../util.ts';
import { serverDirectory } from '../server-directory.ts';
import {
    isHostWhitelisted as isExternalHostWhitelisted,
} from './external-content-import-service.ts';
import type { Downloader, ExternalContentSource } from './external-content-import-service.ts';
import { createExternalContentDownloaders } from './content-manager-downloaders.ts';
import { seedGlobalContent, seedContentForUser } from './content-manager-seeding.ts';

export type ContentItem = { filename: string; type: string; name?: string; folder?: string | null };
type ContentType = string;


const contentDirectory = path.join(serverDirectory, 'default/content');
const templatesDirectory = path.join(serverDirectory, 'default/templates');
const scaffoldDirectory = path.join(serverDirectory, 'default/scaffold');
const contentIndexPath = path.join(contentDirectory, 'index.json');
const scaffoldIndexPath = path.join(scaffoldDirectory, 'index.json');

const WHITELIST_GENERIC_URL_DOWNLOAD_SOURCES = getConfigValue('whitelistImportDomains', []);

/**
 * @typedef {Object} ContentItem
 * @property {string} filename
 * @property {string} type
 * @property {string} [name]
 * @property {string|null} [folder]
 */

/**
 * @typedef {string} ContentType
 * @enum {string}
 */
export const CONTENT_TYPES = {
    CHARACTER: 'character',
    WORLD: 'world',
    AVATAR: 'avatar',
    OPENAI_PRESET: 'openai_preset',
    ERROR_PAGE: 'error_page',
    STYLESHEET: 'stylesheet',
};

/**
 * @enum {string}
 */
export const CONTENT_SCOPE = {
    USER: 'user',
    GLOBAL: 'global',
};

/**
 * Gets the scope of a content type.
 * @param {CONTENT_TYPES} type Content type
 * @returns {CONTENT_SCOPE} Resolved content scope
 */
function getScopeByType(type: string) {
    const globalTypes = [
        CONTENT_TYPES.ERROR_PAGE,
        CONTENT_TYPES.STYLESHEET,
    ];
    return globalTypes.includes(type) ? CONTENT_SCOPE.GLOBAL : CONTENT_SCOPE.USER;
}

/**
 * Gets the default presets from the content directory.
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {object[]} Array of default presets
 */
export function getDefaultPresets(directories: import('../user-types.ts').UserDirectoryList) {
    try {
        const contentIndex = getContentIndex(CONTENT_SCOPE.USER);
        const presets = [];

        for (const contentItem of contentIndex) {
            if (contentItem.type.endsWith('_preset')) {
                contentItem.name = path.parse(contentItem.filename).name;
                contentItem.folder = getUserTargetByType(contentItem.type, directories);
                presets.push(contentItem);
            }
        }

        return presets;
    } catch (err) {
        console.warn('Failed to get default presets', err);
        return [];
    }
}

/**
 * Gets a default JSON file from the content directory.
 * @param {string} filename Name of the file to get
 * @returns {object | null} JSON object or null if the file doesn't exist
 */
export function getDefaultPresetFile(filename: string) {
    return readDefaultJsonFile(contentDirectory, filename);
}

/**
 * Gets a bootstrap JSON template from `default/templates`. Unlike
 * `default/content`, templates are never content-seeded into user
 * directories; they exist only as code-side defaults.
 * @param {string} filename Name of the file to get
 * @returns {object | null} JSON object or null if the file doesn't exist
 */
export function getDefaultTemplateFile(filename: string) {
    return readDefaultJsonFile(templatesDirectory, filename);
}

function readDefaultJsonFile(directory: string, filename: string) {
    try {
        const contentPath = path.join(directory, filename);

        if (!fs.existsSync(contentPath)) {
            return null;
        }

        const fileContent = fs.readFileSync(contentPath, 'utf8');
        return JSON.parse(fileContent);
    } catch (err) {
        console.warn(`Failed to get default file ${filename}`, err);
        return null;
    }
}

/**
 * Checks for new content and seeds it for all users.
 * @param {import('../user-types.ts').UserDirectoryList[]} directoriesList List of user directories
 * @param {string[]} forceCategories List of categories to force check (even if content check is skipped)
 * @returns {Promise<void>}
 */
export async function checkForNewContent(directoriesList: import('../user-types.ts').UserDirectoryList[], forceCategories: string[] = []) {
    try {
        const contentCheckSkip = getConfigValue('skipContentCheck', false, 'boolean');
        if (contentCheckSkip && forceCategories?.length === 0) {
            return;
        }

        const userContentIndex = getContentIndex(CONTENT_SCOPE.USER);
        const globalContentIndex = getContentIndex(CONTENT_SCOPE.GLOBAL);
        let anyContentAdded = false;

        const globalSeedResult = await seedGlobalContent(globalContentIndex, getGlobalTargetByType);
        if (globalSeedResult) {
            anyContentAdded = true;
        }

        for (const directories of directoriesList) {
            const userSeedResult = await seedContentForUser(userContentIndex, directories, forceCategories, CONTENT_TYPES, getUserTargetByType);

            if (userSeedResult) {
                anyContentAdded = true;
            }
        }

        if (anyContentAdded && !contentCheckSkip && forceCategories?.length === 0) {
            record('content', `Content updated. ${color.blue('If you don\'t want to receive content updates in the future, set')} ${color.yellow('skipContentCheck')} ${color.blue('to true in the config.jsonc file.')}`);
        }
    } catch (err) {
        console.error('Content check failed', err);
    }
}

/**
 * Gets combined content index from the content and scaffold directories.
 * @param {CONTENT_SCOPE} scope Scope of content to get
 * @returns {ContentItem[]} Array of content index
 */
function getContentIndex(scope: string = CONTENT_SCOPE.USER) {
    const result: (ContentItem & { scope?: string })[] = [];

    collectContentIndex(result, scaffoldIndexPath, scaffoldDirectory);
    collectContentIndex(result, contentIndexPath, contentDirectory);

    return result.filter((item) => item.scope === scope);
}

function collectContentIndex(result: ContentItem[], indexPath: string, directory: string) {
    if (!fs.existsSync(indexPath)) {
        return;
    }

    const indexText = fs.readFileSync(indexPath, 'utf8');
    const index = JSON.parse(indexText);
    if (!Array.isArray(index)) {
        return;
    }

    index.forEach((item) => {
        item.folder = directory;
        item.scope = getScopeByType(item.type);
    });
    result.push(...index);
}

/**
 * Gets content by type and format.
 * @param {string} type Type of content
 * @param {'json'|'string'|'raw'} format Format of content
 * @param {CONTENT_SCOPE} scope Scope of content to get
 * @returns {string[]|Buffer[]} Array of content
 */
export function getContentOfType(type: string, format: 'json'|'string'|'raw', scope: string = CONTENT_SCOPE.USER) {
    const contentIndex = getContentIndex(scope);
    const indexItems = contentIndex.filter((item) => item.type === type && item.folder);
    const files = [];
    for (const item of indexItems) {
        if (!item.folder) {
            continue;
        }
        try {
            const filePath = path.join(item.folder, item.filename);
            const fileContent = fs.readFileSync(filePath);
            switch (format) {
                case 'json':
                    files.push(JSON.parse(fileContent.toString()));
                    break;
                case 'string':
                    files.push(fileContent.toString());
                    break;
                case 'raw':
                    files.push(fileContent);
                    break;
            }
        } catch {
            // Ignore errors
        }
    }
    return files;
}

/**
 * Gets the target directory for the specified asset type.
 * @param {ContentType} type Asset type
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {string | null} Target directory
 */
export function getUserTargetByType(type: ContentType, directories: import('../user-types.ts').UserDirectoryList) {
    switch (type) {
        case CONTENT_TYPES.CHARACTER:
            return directories.characters;
        case CONTENT_TYPES.WORLD:
            return directories.worlds;
        case CONTENT_TYPES.AVATAR:
            return directories.avatars;
        // openai_preset has no file target: presets seed into canonical
        // preset_documents (see seedCanonicalPresetsForUser).
        default:
            return null;
    }
}

/**
 * Gets the target directory for global content types.
 * @param {CONTENT_TYPES} type Content type
 * @returns {string | null} Target directory
 */
export function getGlobalTargetByType(type: string) {
    switch (type) {
        case CONTENT_TYPES.ERROR_PAGE:
            return path.join(globalThis.DATA_ROOT, '_errors');
        case CONTENT_TYPES.STYLESHEET:
            return path.join(globalThis.DATA_ROOT, '_css');
        default:
            return null;
    }
}

/**
 * Gets the content log from the content log file.
 * @param {string} contentLogPath Path to the content log file
 * @returns {string[]} Array of content log lines
 */
/**
 * Filter to get the domain host of a url instead of a blanket string search.
 * @param {String} url URL to strip
 * @returns {String} Domain name
 */
export function getHostFromUrl(url: string) {
    try {
        return new URL(url).hostname.trim().toLowerCase().replace(/\.$/, '');
    } catch {
        return '';
    }
}

/**
 * Checks if host is part of generic download source whitelist.
 * @param {String} host Host to check
 * @returns {boolean} If the host is on the whitelist.
 */
export function isHostWhitelisted(host: string) {
    return isExternalHostWhitelisted(host, WHITELIST_GENERIC_URL_DOWNLOAD_SOURCES);
}

export function getImportDomainAllowlist() {
    return WHITELIST_GENERIC_URL_DOWNLOAD_SOURCES;
}

export const EXTERNAL_CONTENT_DOWNLOADERS: Record<ExternalContentSource, Downloader> = createExternalContentDownloaders();

export const router = createContentImportRouter(WHITELIST_GENERIC_URL_DOWNLOAD_SOURCES, EXTERNAL_CONTENT_DOWNLOADERS);
