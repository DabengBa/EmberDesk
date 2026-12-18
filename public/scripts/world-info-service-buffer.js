/**
 * World Info scan buffer extracted from world-info-service.js.
 * All shell state stays behind world-info-shell-context.js; this module only
 * depends on state primitives and regex helpers.
 */

import {
    MAX_SCAN_DEPTH,
    world_info_depth,
    world_info_case_sensitive,
    world_info_match_whole_words,
} from './world-info-state.js';
import { parseRegexFromString } from './world-info-domain.js';
import { escapeRegex } from '/react/login/workspace/foundation.js';

/** @typedef {import('./world-info-service.js').WIGlobalScanData} WIGlobalScanData (doc-only) */

/**
 * Represents a scanning buffer for one evaluation of World Info.
 */
export class WorldInfoBuffer {
    /**
     * @type {Map<string, object>} Map of entries that need to be activated no matter what
     */
    static externalActivations = new Map();

    static snapshotExternalActivations() {
        return [...WorldInfoBuffer.externalActivations.entries()];
    }

    static consumeExternalActivations(activations) {
        for (const [key, entry] of activations) {
            if (WorldInfoBuffer.externalActivations.get(key) === entry) WorldInfoBuffer.externalActivations.delete(key);
        }
    }

    /** @type {WIGlobalScanData} Chat independent data to be scanned */
    #globalScanData = null;
    /** @type {string[]} */
    #depthBuffer = [];
    /** @type {string[]} */
    #injectBuffer = [];
    /** @type {number} */
    #startDepth = 0;

    constructor(messages, globalScanData) {
        this.#initDepthBuffer(messages);
        this.#globalScanData = globalScanData;
    }

    #initDepthBuffer(messages) {
        for (let depth = 0; depth < MAX_SCAN_DEPTH; depth++) {
            if (messages[depth]) {
                this.#depthBuffer[depth] = messages[depth].trim();
            }
            if (depth === messages.length - 1) break;
        }
    }

    #transformString(str, entry) {
        const caseSensitive = entry.caseSensitive ?? world_info_case_sensitive;
        return caseSensitive ? str : str.toLowerCase();
    }

    get(entry) {
        let depth = entry.scanDepth ?? world_info_depth;
        if (depth <= this.#startDepth) return '';
        if (depth < 0) {
            console.error(`[WI] Invalid WI scan depth ${depth}. Must be >= 0`);
            return '';
        }
        if (depth > MAX_SCAN_DEPTH) {
            console.warn(`[WI] Invalid WI scan depth ${depth}. Truncating to ${MAX_SCAN_DEPTH}`);
            depth = MAX_SCAN_DEPTH;
        }

        const MATCHER = '\x01';
        const JOINER = '\n' + MATCHER;
        let result = MATCHER + this.#depthBuffer.slice(this.#startDepth, depth).join(JOINER);

        if (entry.matchCharacterDescription && this.#globalScanData.characterDescription) {
            result += JOINER + this.#globalScanData.characterDescription;
        }
        if (entry.matchCharacterDepthPrompt && this.#globalScanData.characterDepthPrompt) {
            result += JOINER + this.#globalScanData.characterDepthPrompt;
        }
        if (entry.matchScenario && this.#globalScanData.scenario) {
            result += JOINER + this.#globalScanData.scenario;
        }
        if (entry.matchCreatorNotes && this.#globalScanData.creatorNotes) {
            result += JOINER + this.#globalScanData.creatorNotes;
        }
        if (this.#injectBuffer.length > 0) {
            result += JOINER + this.#injectBuffer.join(JOINER);
        }
        return result;
    }

    matchKeys(haystack, needle, entry) {
        const keyRegex = parseRegexFromString(needle);
        if (keyRegex) return keyRegex.test(haystack);

        haystack = this.#transformString(haystack, entry);
        const transformedString = this.#transformString(needle, entry);
        const matchWholeWords = entry.matchWholeWords ?? world_info_match_whole_words;

        if (matchWholeWords) {
            const keyWords = transformedString.split(/\s+/);
            if (keyWords.length > 1) return haystack.includes(transformedString);
            const regex = new RegExp(`(?:^|\\W)(${escapeRegex(transformedString)})(?:$|\\W)`);
            if (regex.test(haystack)) return true;
        } else {
            return haystack.includes(transformedString);
        }
        return false;
    }

    addInject(message) {
        this.#injectBuffer.push(message);
    }

    getExternallyActivated(entry) {
        return WorldInfoBuffer.externalActivations.get(`${entry.world}.${entry.uid}`);
    }

    resetExternalEffects() {
        WorldInfoBuffer.externalActivations = new Map();
    }
}
