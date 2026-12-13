import { record } from './runtime-log.ts';
import path from 'node:path';
import fs from 'node:fs';
import { USER_DIRECTORY_TEMPLATE, PUBLIC_DIRECTORIES, UPLOADS_DIRECTORY } from './constants.ts';
import { getAllUserHandles, toAvatarKey } from './user-storage.ts';
import storage from 'node-persist';
import type { UserDirectoryList } from './user-types.ts';

const PUBLIC_USER_AVATAR = '/img/default-user.png';

/**
 * Cache for user directories.
 * @type {Map<string, UserDirectoryList>}
 */
const DIRECTORIES_CACHE = new Map<string, UserDirectoryList>();

/**
 * @typedef {Object} UserDirectoryList
 * @property {string} root - The root directory for the user
 * @property {string} thumbnails - The directory where the thumbnails are stored
 * @property {string} thumbnailsAvatar - The directory where the avatar thumbnails are stored
 * @property {string} worlds - The directory where the WI are stored
 * @property {string} avatars - The directory where the avatars are stored
 * @property {string} userImages - The directory where the images are stored
 * @property {string} chats - The directory where the chats are stored
 * @property {string} characters - The directory where the characters are stored
 * @property {string} backgrounds - The directory where the backgrounds are stored
 * @property {string} openAI_Settings - The directory where the OpenAI settings are stored
 * @property {string} assets - The directory where the assets are stored
 * @property {string} files - The directory where the uploaded files are stored
 * @property {string} backups - The directory where the backups are stored
 * @property {string} storage - The directory where the durable canonical storage files are stored
 */

/**
 * Gets the directories listing for the provided user.
 * @param {string} handle User handle
 * @returns {UserDirectoryList} User directories
 */
export function getUserDirectories(handle: string): UserDirectoryList {
    if (DIRECTORIES_CACHE.has(handle)) {
        const cache = DIRECTORIES_CACHE.get(handle);
        if (cache) {
            return cache;
        }
    }

    const directories = structuredClone(USER_DIRECTORY_TEMPLATE);
    for (const key in directories) {
        const directoryKey = key as keyof UserDirectoryList;
        directories[directoryKey] = path.join(globalThis.DATA_ROOT, handle, USER_DIRECTORY_TEMPLATE[directoryKey]);
    }
    DIRECTORIES_CACHE.set(handle, directories);
    return directories;
}

/**
 * Gets a list of all user directories.
 * @returns {Promise<UserDirectoryList[]>} - The list of user directories
 */
export async function getUserDirectoriesList(): Promise<UserDirectoryList[]> {
    const userHandles = await getAllUserHandles();
    const directoriesList = userHandles.map(handle => getUserDirectories(handle));
    return directoriesList;
}

/**
 * Ensures that the content directories exist.
 * @returns {Promise<UserDirectoryList[]>} - The list of user directories
 */
export async function ensurePublicDirectoriesExist(): Promise<UserDirectoryList[]> {
    for (const dir of Object.values(PUBLIC_DIRECTORIES)) {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
    }

    const userHandles = await getAllUserHandles();
    const directoriesList = userHandles.map(handle => getUserDirectories(handle));
    for (const userDirectories of directoriesList) {
        for (const dir of Object.values(userDirectories)) {
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
        }
    }
    return directoriesList;
}

export function getUserUploadsPath(directories: Pick<UserDirectoryList, 'root'>): string {
    return path.join(directories.root, UPLOADS_DIRECTORY);
}

export function cleanUploads(directories: UserDirectoryList[]): void {
    const paths = [path.join(globalThis.DATA_ROOT, UPLOADS_DIRECTORY), ...directories.map(getUserUploadsPath)];
    for (const uploadsPath of paths) {
        try {
            if (!fs.existsSync(uploadsPath)) continue;
            const uploads = fs.readdirSync(uploadsPath);
            if (!uploads.length) continue;
            record('user-directories', `Cleaning uploads folder (${uploads.length} files)`, 'debug');
            for (const file of uploads) {
                fs.unlinkSync(path.join(uploadsPath, file));
            }
        } catch (error) {
            console.error(error);
        }
    }
}

/**
 * Gets the avatar URL for the provided user.
 * @param {string} handle User handle
 * @returns {Promise<string>} User avatar URL
 */
export async function getUserAvatar(handle: string): Promise<string> {
    try {
        // Check if the user has a custom avatar
        const avatarKey = toAvatarKey(handle);
        const avatar = await storage.getItem(avatarKey);

        if (avatar) {
            return avatar;
        }

        return PUBLIC_USER_AVATAR;
    } catch {
        // Ignore errors
        return PUBLIC_USER_AVATAR;
    }
}
