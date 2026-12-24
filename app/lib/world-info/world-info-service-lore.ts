/**
 * Lore selection and decorator parsing extracted from world-info-service.js.
 * All shell/state access is injected so ordering and error cleanup stay owned
 * by the service.
 */

import { KNOWN_DECORATORS } from './world-info-state.ts';

/** Map a loaded book's entries into tagged lore records. */
function mapBookEntries(data: any, worldName: any) {
    return data ? Object.keys(data.entries).map((x) => data.entries[x]).map(({ uid, ...rest }) => ({ uid, world: worldName, ...rest })) : [];
}

export async function getCharacterLore(deps: any) {
    const { characters, getCurrentShellCharacterId, getCharaFilename, world_info, selected_world_info, chat_metadata, METADATA_KEY, loadWorldInfo } = deps;
    const character = characters[getCurrentShellCharacterId()];
    const name = character?.name;
    /** @type {Set<string>} */
    let worldsToSearch = new Set();

    const baseWorldName = character?.data?.extensions?.world;
    if (baseWorldName) {
        worldsToSearch.add(baseWorldName);
    }

    const fileName = getCharaFilename(getCurrentShellCharacterId());
    const extraCharLore = world_info.charLore?.find((e: any) => e.name === fileName);
    if (extraCharLore) {
        worldsToSearch = new Set([...worldsToSearch, ...extraCharLore.extraBooks]);
    }

    if (!worldsToSearch.size) {
        return [];
    }

    let entries: any[] = [];
    for (const worldName of worldsToSearch) {
        if (selected_world_info.includes(worldName)) {
            console.debug(`[WI] Character ${String(name)}'s world ${String(worldName)} is already activated in global world info! Skipping...`);
            continue;
        }

        if (chat_metadata[METADATA_KEY] === worldName) {
            console.debug(`[WI] Character ${String(name)}'s world ${String(worldName)} is already activated in chat lore! Skipping...`);
            continue;
        }

        const data = await loadWorldInfo(worldName);
        const newEntries = mapBookEntries(data, worldName);
        entries = entries.concat(newEntries);

        if (!newEntries.length) {
            console.debug(`[WI] Character ${String(name)}'s world ${String(worldName)} could not be found or is empty`);
        }
    }

    console.debug(`[WI] Character ${name}'s lore has ${entries.length} world info entries`, [...worldsToSearch]);
    return entries;
}

export async function getGlobalLore(deps: any) {
    const { selected_world_info, loadWorldInfo } = deps;
    if (!selected_world_info?.length) {
        return [];
    }

    let entries: any[] = [];
    for (const worldName of selected_world_info) {
        const data = await loadWorldInfo(worldName);
        entries = entries.concat(mapBookEntries(data, worldName));
    }

    console.debug(`[WI] Global world info has ${entries.length} entries`, selected_world_info);
    return entries;
}

export async function getChatLore(deps: any) {
    const { chat_metadata, METADATA_KEY, selected_world_info, loadWorldInfo } = deps;
    const chatWorld = chat_metadata[METADATA_KEY];

    if (!chatWorld) {
        return [];
    }

    if (selected_world_info.includes(chatWorld)) {
        console.debug(`[WI] Chat world ${chatWorld} is already activated in global world info! Skipping...`);
        return [];
    }

    const data = await loadWorldInfo(chatWorld);
    const entries = mapBookEntries(data, chatWorld);
    console.debug(`[WI] Chat lore has ${entries.length} entries`, [chatWorld]);
    return entries;
}

/**
 * Parse decorators from worldinfo content
 * @param {string} content The content to parse
 * @returns {[string[],string]} The decorators found in the content and the content without decorators
 */
export function parseDecorators(content: any) {
    /** @returns {boolean} true if the decorator is known */
    const isKnownDecorator = (data: any) => {
        if (data.startsWith('@@@')) {
            data = data.substring(1);
        }
        for (let i = 0; i < KNOWN_DECORATORS.length; i++) {
            if (data.startsWith(KNOWN_DECORATORS[i])) {
                return true;
            }
        }
        return false;
    };

    if (content.startsWith('@@')) {
        let newContent = content;
        const splited = content.split('\n');
        let decorators = [];
        let fallbacked = false;

        for (let i = 0; i < splited.length; i++) {
            if (splited[i].startsWith('@@')) {
                if (splited[i].startsWith('@@@') && !fallbacked) {
                    continue;
                }
                if (isKnownDecorator(splited[i])) {
                    decorators.push(splited[i].startsWith('@@@') ? splited[i].substring(1) : splited[i]);
                    fallbacked = false;
                } else {
                    fallbacked = true;
                }
            } else {
                newContent = splited.slice(i).join('\n');
                break;
            }
        }
        return [decorators, newContent];
    }

    return [[], content];
}
