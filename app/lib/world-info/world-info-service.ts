/**
 * World Info scan service: buffer, lore selection and the
 * checkWorldInfo evaluation engine. Framework-neutral; all shell state is
 * reached through world-info-shell-context.js and all runtime settings come
 * from world-info-state.js. Documents come from the shared repository;
 * this service neither owns an editor session nor performs persistence.
 */

import {
    METADATA_KEY,
    scan_state,
    sortFn,
    world_info,
    selected_world_info,
} from './world-info-state.ts';
import { getStringHash } from '../utils/index.ts';
import { WorldInfoBuffer } from './world-info-service-buffer.ts';
import { getCharacterLore as loadCharacterLore, getGlobalLore as loadGlobalLore, getChatLore as loadChatLore, parseDecorators as parseWorldInfoDecorators } from './world-info-service-lore.ts';
export { WorldInfoBuffer } from './world-info-service-buffer.ts';
import { emptyResult, scanEntry, buildWorldInfoPromptBuckets, runProbabilityChecks, logScanResult, createScanEventArgs } from './world-info-service-scan.ts';
import { getWorldInfoShellEventSourceProperty, requireWorldInfoShellContext } from './world-info-shell-context.ts';
import { worldInfoRepository } from './world-info-repository.ts';

function getWorldInfoShell() {
    return requireWorldInfoShellContext();
}

function substituteParams(value: any) {
    return getWorldInfoShell().substituteParams(value);
}


function getCurrentShellCharacterId() {
    return getWorldInfoShell().getCurrentCharacterId();
}

function getExtensionPromptByName(promptName: any, promptMap: any) {
    return getWorldInfoShell().getExtensionPromptByName(promptName, promptMap);
}

function getCharaFilename(chid: any) {
    return getWorldInfoShell().getCharaFilename(chid);
}

function getTagKeyForEntity(entityId: any) {
    return getWorldInfoShell().getTagKeyForEntity(entityId);
}

function getRegexedString(content: any, placement: any, options: any) {
    return getWorldInfoShell().getRegexedString(content, placement, options);
}

function getExtensionContext() {
    return getWorldInfoShell().getExtensionContext();
}

const scanShell = {
    substituteParams,
    getCharaFilename,
    getCurrentShellCharacterId,
    getTagKeyForEntity,
};

const regex_placement = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShell().regexPlacement[property];
    },
});


const eventSource: Record<string, any> = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShellEventSourceProperty(property);
    },
});

const event_types: Record<string, any> = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShell().eventTypes[property];
    },
});

const chat_metadata = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShell().getChatMetadata()[property];
    },
    set(_target, property, value) {
        getWorldInfoShell().getChatMetadata()[property] = value;
        return true;
    },
    deleteProperty(_target, property) {
        delete getWorldInfoShell().getChatMetadata()[property];
        return true;
    },
    has(_target, property) {
        return property in getWorldInfoShell().getChatMetadata();
    },
    ownKeys() {
        return Reflect.ownKeys(getWorldInfoShell().getChatMetadata());
    },
    getOwnPropertyDescriptor(_target, property) {
        return Object.getOwnPropertyDescriptor(getWorldInfoShell().getChatMetadata(), property) ?? {
            configurable: true,
            enumerable: true,
            writable: true,
            value: undefined,
        };
    },
});

const characters = new Proxy([], {
    get(_target, property) {
        return getWorldInfoShell().getCharacters()[property];
    },
    set(_target, property, value) {
        getWorldInfoShell().getCharacters()[property] = value;
        return true;
    },
    has(_target, property) {
        return property in getWorldInfoShell().getCharacters();
    },
    ownKeys() {
        return Reflect.ownKeys(getWorldInfoShell().getCharacters());
    },
    getOwnPropertyDescriptor(_target, property) {
        return Object.getOwnPropertyDescriptor(getWorldInfoShell().getCharacters(), property) ?? {
            configurable: true,
            enumerable: true,
            writable: true,
            value: undefined,
        };
    },
});

const extension_prompt_roles = new Proxy({}, {
    get(_target, property) {
        return getWorldInfoShell().extensionPromptRoles[property];
    },
});

/**
 * @typedef {object} WIScanEntry The entry that triggered the scan
 * @property {number} [scanDepth] The depth of the scan
 * @property {boolean} [caseSensitive] If the scan is case sensitive
 * @property {boolean} [matchWholeWords] If the scan should match whole words
 * @property {boolean} [useGroupScoring] Inert compatibility field; group scoring is retired
 * @property {boolean} [matchCharacterDescription] If the scan should match against the character description
 * @property {boolean} [matchCharacterDepthPrompt] If the scan should match against the character depth prompt
 * @property {boolean} [matchScenario] If the scan should match against the character scenario
 * @property {boolean} [matchCreatorNotes] If the scan should match against the creator notes
 * @property {number} [uid] The UID of the entry that triggered the scan
 * @property {string} [world] The world info book of origin of the entry
 * @property {string[]} [key] The primary keys to scan for
 * @property {string[]} [keysecondary] Retired compat field — stored but never scanned
 * @property {number} [selectiveLogic] Retired compat field — stored but never applied
 * @property {number} [sticky] The sticky value of the entry
 * @property {number} [cooldown] The cooldown of the entry
 * @property {number} [delay] The delay of the entry
 * @property {string[]} [decorators] Array of decorators for the entry
 * @property {number} [hash] The hash of the entry
 */

/**
 * @typedef {object} WIPromptResult
 * @property {string} worldInfo - Merged world info for the single WI prompt marker
 * @property {string} worldInfoBefore - World info that goes before the prompt (story-string bucket)
 * @property {string} worldInfoAfter - World info that goes after the prompt (story-string bucket)
 * @property {Array} worldInfoDepth - Array of depth entries
 * @property {{[key: string]: string[]}} outletEntries - Array of entries to be added to an outlet
 */

/**
 * @typedef {object} WIActivated
 * @property {string} worldInfoBefore The world info before the chat.
 * @property {string} worldInfoAfter The world info after the chat.
 * @property {any[]} WIDepthEntries The depth entries.
 * @property {{[key: string]: string[]}} outletEntries - Array of entries to be added to an outlet
 * @property {Set<any>} allActivatedEntries All entries.
 */

/**
 * @typedef {object} WIEntryFieldDefinition
 * @property {any} default - Default value for the field
 * @property {string} type - Type of the field, can be 'string', 'number', 'boolean', 'array', 'enum'
 * @property {boolean} [excludeFromTemplate=false] - Whether to exclude this field from the template
 * @property {(value: any) => boolean} [arrayFilter] - Optional filter function for array fields to filter out unwanted values
 */
// End typedef area

/** @type {Readonly<WIGlobalScanData>} */
const defaultGlobalScanData = Object.freeze({
    trigger: 'normal',
    characterDescription: '',
    characterDepthPrompt: '',
    scenario: '',
    creatorNotes: '',
});

export async function loadWorldInfo(name: any) {
    return worldInfoRepository.load(name);
}

const loreDeps = {
    characters,
    getCurrentShellCharacterId,
    getCharaFilename,
    get world_info() { return world_info; },
    get selected_world_info() { return selected_world_info; },
    chat_metadata,
    METADATA_KEY,
    loadWorldInfo,
};

async function getCharacterLore() {
    return loadCharacterLore(loreDeps);
}

async function getGlobalLore() {
    return loadGlobalLore(loreDeps);
}

async function getChatLore() {
    return loadChatLore(loreDeps);
}

export async function getSortedEntries({ ownsRun = () => true } = {}) {
    try {
        if (!ownsRun()) return [];
        const [
            globalLore,
            characterLore,
            chatLore,
        ] = await Promise.all([
            getGlobalLore(),
            getCharacterLore(),
            getChatLore(),
        ]);

        if (!ownsRun()) return [];
        await eventSource.emit(event_types.WORLDINFO_ENTRIES_LOADED, { globalLore, characterLore, chatLore });
        if (!ownsRun()) return [];

        // Insertion strategy is fixed to "sorted evenly": global and
        // character lore merge into one list sorted by insertion order.
        let entries = [...globalLore, ...characterLore].sort(sortFn);

        // Chat lore always goes first, then the rest
        entries = [...chatLore.sort(sortFn), ...entries];

        // Calculate hash and parse decorators. Split maps to preserve old hashes.
        entries = entries.map((entry) => {
            const [decorators, content] = parseWorldInfoDecorators(entry.content || '');
            return { ...entry, decorators, content };
        }).map((entry) => {
            const hash = getStringHash(JSON.stringify(entry));
            return { ...entry, hash };
        });

        console.debug(`[WI] Found ${entries.length} world lore entries. Sorted evenly by insertion order.`);

        // Need to deep clone the entries to avoid modifying the cached data
        return structuredClone(entries);
    } catch (e) {
        console.error(e);
        return [];
    }
}

/**
 * Performs a scan on the chat and returns the world info activated.
 * @param {string[]} chat The chat messages to scan, in reverse order.
 * @param {number} maxContext The maximum context size of the generation.
 * @param {boolean} isDryRun Whether to perform a dry run.
 * @param {WIGlobalScanData} globalScanData Chat independent context to be scanned
 * @returns {Promise<WIActivated>} The world info activated.
 */
//MARK: checkWorldInfo
export async function checkWorldInfo(chat: any, maxContext: any, isDryRun: any, globalScanData = defaultGlobalScanData, { ownsRun = () => true, promptMap }: Record<string, any> = {}) {
    if (!ownsRun()) return emptyResult();
    const context = getExtensionContext();
    const buffer = new WorldInfoBuffer(chat, globalScanData);

    console.debug(`[WI] --- START WI SCAN (on ${chat.length} messages, trigger = ${globalScanData.trigger})${isDryRun ? ' (DRY RUN)' : ''} ---`);

    // Add the depth or AN if enabled
    // Put this code here since otherwise, the chat reference is modified
    const scanPrompts = promptMap ?? context.extensionPrompts;
    for (const key of Object.keys(scanPrompts)) {
        if (scanPrompts[key]?.scan) {
            const prompt = await getExtensionPromptByName(key, promptMap);
            if (!ownsRun()) return emptyResult();
            if (prompt) buffer.addInject(prompt);
        }
    }

    let scanState = scan_state.INITIAL;
    let count = 0;
    const allActivatedEntries = new Map();
    const failedProbabilityChecks = new Set();
    const sortedEntries = await getSortedEntries({ ownsRun });
    if (!ownsRun()) return emptyResult();

    if (sortedEntries.length === 0) {
        buffer.resetExternalEffects();
        return emptyResult();
    }

    console.debug(`[WI] --- SEARCHING ENTRIES (on ${sortedEntries.length} entries, context size ${maxContext}) ---`);

    while (scanState) {
        count++;
        console.debug(`[WI] --- LOOP #${count} START ---`);
        console.debug('[WI] Scan state', Object.entries(scan_state).find(x => x[1] === scanState));
        const nextScanState = scan_state.NONE;
        const activatedNow = new Set();
        const scanEntryDeps = { buffer, context, globalScanData, activatedNow, failedProbabilityChecks, allActivatedEntries, shell: scanShell };

        for (const entry of sortedEntries) scanEntry(entry, scanEntryDeps);

        console.debug(`[WI] Search done. Found ${activatedNow.size} possible entries.`);
        const newEntries = [...activatedNow].sort((a, b) => sortedEntries.indexOf(a) - sortedEntries.indexOf(b));
        await runProbabilityChecks(newEntries, allActivatedEntries, failedProbabilityChecks, scanShell);
        if (!ownsRun()) return emptyResult();

        const successfulNewEntries = newEntries.filter(x => !failedProbabilityChecks.has(x));
        logScanResult(count, newEntries, successfulNewEntries, allActivatedEntries);
        const curScanState = scanState;
        scanState = nextScanState;
        const args = createScanEventArgs({ curScanState, scanState, count, newEntries, successfulNewEntries, allActivatedEntries, sortedEntries });
        await eventSource.emit(event_types.WORLDINFO_SCAN_DONE, args);
        if (!ownsRun()) return emptyResult();
        if (args.state.next !== scanState) {
            console.debug('[WI] Scan state changed from', scanState, 'to', args.state.next);
            scanState = args.state.next;
        }
    }

    console.debug('[WI] --- BUILDING PROMPT ---');
    const buckets = buildWorldInfoPromptBuckets(allActivatedEntries, {
        getRegexedString,
        regexPlacement: regex_placement,
        extensionPromptRoles: extension_prompt_roles,
    });
    buffer.resetExternalEffects();
    console.log(`[WI] ${isDryRun ? 'Hypothetically adding' : 'Adding'} ${allActivatedEntries.size} entries to prompt`, Array.from(allActivatedEntries.values()));
    console.debug(`[WI] --- DONE${isDryRun ? ' (DRY RUN)' : ''} ---`);
    return { ...buckets, outletEntries: {}, allActivatedEntries: new Set(allActivatedEntries.values()) };
}

/**
 * Gets the world info based on chat messages.
 * @param {string[]} chat - The chat messages to scan, in reverse order.
 * @param {number} maxContext - The maximum context size of the generation.
 * @param {boolean} isDryRun - If true, the function will not emit any events.
 * @param {WIGlobalScanData} globalScanData Chat independent context to be scanned
 * @returns {Promise<WIPromptResult>} The world info string and depth.
 */
export async function getWorldInfoPrompt(chat: any, maxContext: any, isDryRun: any, globalScanData: any, { ownsRun = () => true, promptMap }: Record<string, any> = {}) {
    const activatedWorldInfo = await checkWorldInfo(chat, maxContext, isDryRun, globalScanData, { ownsRun, promptMap });
    const worldInfoBefore = activatedWorldInfo.worldInfoBefore;
    const worldInfoAfter = activatedWorldInfo.worldInfoAfter;
    // The single `worldInfo` prompt marker injects both legacy buckets,
    // before-entries first.
    const worldInfo = [worldInfoBefore, worldInfoAfter].filter(Boolean).join('\n');

    if (ownsRun() && !isDryRun && activatedWorldInfo.allActivatedEntries && activatedWorldInfo.allActivatedEntries.size > 0) {
        const arg = Array.from(activatedWorldInfo.allActivatedEntries.values());
        await eventSource.emit(event_types.WORLD_INFO_ACTIVATED, arg);
    }

    return {
        worldInfo,
        worldInfoBefore,
        worldInfoAfter,
        worldInfoDepth: activatedWorldInfo.WIDepthEntries ?? [],
        outletEntries: activatedWorldInfo.outletEntries ?? {},
    };
}
