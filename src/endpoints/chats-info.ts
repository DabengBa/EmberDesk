import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import process from 'node:process';
import { isObjectLike, throttle, type ThrottledFunction } from '../object-utils.ts';
import { record } from '../runtime-log.ts';
import { getConfigValue, tryParse, generateTimestamp, removeOldBackups, formatBytes, tryWriteFileSync, readFirstLine } from '../util.ts';
import { createChatBackupPlan } from './chat-backup-helpers.ts';
import { getChatsProjectionMode } from './chats-canonical.ts';

export type ChatInfo = { file_id?: string; file_name?: string; file_size?: string; chat_items?: number; mes?: string; last_mes?: number | string; chat_metadata?: object; match?: boolean };
const isBackupEnabled = !!getConfigValue('backups.chat.enabled', true, 'boolean');
const maxTotalChatBackups = Number(getConfigValue('backups.chat.maxTotalBackups', -1, 'number'));
const throttleInterval = Number(getConfigValue('backups.chat.throttleInterval', 10_000, 'number'));
export const checkIntegrity = !!getConfigValue('backups.chat.checkIntegrity', true, 'boolean');
export const CHAT_BACKUPS_PREFIX = 'chat_';

function getInteractionPerfChatTimestampMs() {
    if (process.env.EMBERDESK_INTERACTION_PERF_MODE !== '1') {
        return null;
    }

    const rawValue = process.env.EMBERDESK_INTERACTION_PERF_CHAT_MTIME_MS;
    const timestampMs = Number(rawValue);
    return Number.isFinite(timestampMs) ? timestampMs : null;
}

export function applyInteractionPerfChatTimestamp(filePath: string) {
    const timestampMs = getInteractionPerfChatTimestampMs();
    if (timestampMs === null || getChatsProjectionMode() === 'off') {
        return;
    }

    const timestamp = new Date(timestampMs);
    fs.utimesSync(filePath, timestamp, timestamp);
}

/**
 * Saves a chat to the backups directory.
 * @param {string} directory The user's backup directory.
 * @param {string} name The name of the chat.
 * @param {string} data The serialized chat to save.
 * @param {string} backupPrefix The file prefix. Typically CHAT_BACKUPS_PREFIX.
 * @returns
 */
function backupChat(directory: string, name: string, data: string, backupPrefix: string = CHAT_BACKUPS_PREFIX) {
    let backupName = name;
    try {
        if (!isBackupEnabled) { return; }
        if (!fs.existsSync(directory)) {
            console.error(`The chat couldn't be backed up because no directory exists at ${directory}!`);
        }
        const backupPlan = createChatBackupPlan({
            directory,
            name,
            backupPrefix,
            timestamp: generateTimestamp(),
            maxTotalChatBackups,
        });
        backupName = backupPlan.normalizedName;

        tryWriteFileSync(backupPlan.backupFile, data);
        removeOldBackups(directory, backupPlan.perChatCleanupPrefix);
        if (!backupPlan.shouldApplyTotalRetention) {
            return;
        }
        removeOldBackups(directory, backupPlan.totalCleanupPrefix, backupPlan.totalCleanupLimit);
    } catch (err) {
        console.error(`Could not backup chat for ${backupName}`, err);
    }
}

/**
 * @type {Map<string | null, ThrottledFunction<typeof backupChat>>}
 */
const backupFunctions = new Map<string | null, ThrottledFunction<typeof backupChat>>();

/**
 * Gets a backup function for a user.
 * @param {string} handle User handle
 * @returns {typeof backupChat} Backup function
 */
export function getBackupFunction(handle: string | null) {
    if (!backupFunctions.has(handle)) {
        backupFunctions.set(handle, throttle(backupChat, throttleInterval, { leading: true, trailing: true }));
    }
    return backupFunctions.get(handle) || (() => { });
}

process.on('exit', () => {
    for (const func of backupFunctions.values()) {
        func.flush();
    }
});

/**
 * Checks if the chat being saved has the same integrity as the one being loaded.
 * @param {string} filePath Path to the chat file
 * @param {string} integritySlug Integrity slug
 * @returns {Promise<boolean>} Whether the chat is intact
 */
export async function checkChatIntegrity(filePath: string, integritySlug: string) {
    // If the chat file doesn't exist, assume it's intact
    if (!fs.existsSync(filePath)) {
        return true;
    }

    // Parse the first line of the chat file as JSON
    const firstLine = await readFirstLine(filePath);
    const jsonData = tryParse(firstLine);
    const chatIntegrity = jsonData?.chat_metadata?.integrity;

    // If the chat has no integrity metadata, assume it's intact
    if (!chatIntegrity) {
        record('chats', `File "${filePath}" does not have integrity metadata matching "${integritySlug}". The integrity validation has been skipped.`, 'debug');
        return true;
    }

    // Check if the integrity matches
    return chatIntegrity === integritySlug;
}

/**
 * @typedef {Object} ChatInfo
 * @property {string} [file_id] - The name of the chat file (without extension)
 * @property {string} [file_name] - The name of the chat file (with extension)
 * @property {string} [file_size] - The size of the chat file in a human-readable format
 * @property {number} [chat_items] - The number of chat items in the file
 * @property {string} [mes] - The last message in the chat
 * @property {number|string} [last_mes] - The timestamp of the last message
 * @property {object} [chat_metadata] - Additional chat metadata
 * @property {boolean} [match] - Whether the chat matches the search criteria
 */

/**
 * Reads the information from a chat file.
 * @param {string} pathToFile - Path to the chat file
 * @param {object} additionalData - Additional data to include in the result
 * @param {boolean} withMetadata - Whether to read chat metadata
 * @param {ChatMatchFunction|null} matcher - Optional function to match messages
 * @returns {Promise<ChatInfo>}
 *
 * @typedef {(textArray: string[]) => boolean} ChatMatchFunction
 */
export async function getChatInfo(pathToFile: string, additionalData: object = {}, withMetadata: boolean = false, matcher: ((textArray: string[]) => boolean) | null = null): Promise<ChatInfo> {
    const parsedPath = path.parse(pathToFile);
    const stats = await fs.promises.stat(pathToFile);
    const hasMatcher = (typeof matcher === 'function');

    const chatData: ChatInfo = {
        match: false,
        file_id: parsedPath.name,
        file_name: parsedPath.base,
        file_size: formatBytes(stats.size),
        chat_items: 0,
        mes: '[The chat is empty]',
        last_mes: stats.mtimeMs,
        ...additionalData,
    };

    if (stats.size === 0) {
        return chatData;
    }

    return new Promise((res) => {
        const fileStream = fs.createReadStream(pathToFile);
        const rl = readline.createInterface({
            input: fileStream,
            crlfDelay: Infinity,
        });

        let lastLine: string | undefined;
        let itemCounter = 0;
        let hasAnyMatch = false;
        let matchBuffer: string[] = [];
        rl.on('line', (line) => {
            if (withMetadata && itemCounter === 0) {
                const jsonData = tryParse(line);
                if (jsonData && isObjectLike(jsonData.chat_metadata)) {
                    chatData.chat_metadata = jsonData.chat_metadata;
                }
            }
            // Skip matching if any match was already found
            if (hasMatcher && !hasAnyMatch && itemCounter > 0) {
                const jsonData = tryParse(line);
                if (jsonData) {
                    matchBuffer.push(jsonData.mes || '');
                    if (matcher(matchBuffer)) {
                        hasAnyMatch = true;
                        matchBuffer = [];
                    }
                }
            }
            itemCounter++;
            lastLine = line;
        });
        rl.on('close', () => {
            rl.close();

            if (lastLine) {
                const jsonData = tryParse(lastLine);
                if (jsonData && (jsonData.name || jsonData.character_name || jsonData.chat_metadata)) {
                    chatData.chat_items = (itemCounter - 1);
                    chatData.mes = jsonData.mes || '[The message is empty]';
                    chatData.last_mes = jsonData.send_date || new Date(Math.round(stats.mtimeMs)).toISOString();
                    chatData.match = hasMatcher ? hasAnyMatch : true;

                    res(chatData);
                } else {
                    console.warn('Found an invalid or corrupted chat file:', pathToFile);
                    res({});
                }
            }
        });
    });
}
