import { characters, this_chid } from '/react/login/workspace/characters.js';
import { substituteParams as substituteWorkspaceParams, substituteParamsExtended as substituteWorkspaceParamsExtended } from '/react/login/workspace/prompt-runtime.js';
import { feature_settings, writeExtensionField } from '../../feature-settings.js';
import { getPresetManager, saveSettingsStrict } from '../../preset-manager.js';
import { regexFromString } from '../../utils.js';
import { lodash } from '../../../lib.js';
import { requestSettingsSave, withStrictSettingsSaveFailureHandler } from '/react/login/workspace/settings.js';

/**
 * @readonly
 * @enum {number} Regex scripts types
 */
export const SCRIPT_TYPES = {
    // ORDER MATTERS: defines the regex script priority
    GLOBAL: 0,
    PRESET: 2,
    SCOPED: 1,
};

/**
 * Special type for unknown/invalid script types.
 */
export const SCRIPT_TYPE_UNKNOWN = -1;

/**
 * @typedef {import('../../char-data.js').RegexScriptData} RegexScript
 */

/**
 * @typedef {object} GetRegexScriptsOptions
 * @property {boolean} allowedOnly Only return allowed scripts
 */

/**
 * @type {Readonly<GetRegexScriptsOptions>}
 */
const DEFAULT_GET_REGEX_SCRIPTS_OPTIONS = Object.freeze({ allowedOnly: false });

/**
 * Manages the compiled regex cache with LRU eviction.
 */
export class RegexProvider {
    /** @type {Map<string, RegExp>} */
    #cache = new Map();
    /** @type {number} */
    #maxSize = 1000;

    static instance = new RegexProvider();

    /**
     * Gets a regex instance by its string representation.
     * @param {string} regexString The regex string to retrieve
     * @returns {RegExp?} Compiled regex or null if invalid
     */
    get(regexString) {
        const isCached = this.#cache.has(regexString);
        const regex = isCached
            ? this.#cache.get(regexString)
            : regexFromString(regexString);

        if (!regex) {
            return null;
        }

        if (isCached) {
            // LRU: Move to end by re-inserting
            this.#cache.delete(regexString);
            this.#cache.set(regexString, regex);
        } else {
            // Evict oldest if at capacity
            if (this.#cache.size >= this.#maxSize) {
                const firstKey = this.#cache.keys().next().value;
                this.#cache.delete(firstKey);
            }
            this.#cache.set(regexString, regex);
        }

        // Reset lastIndex for global/sticky regexes
        if (regex.global || regex.sticky) {
            regex.lastIndex = 0;
        }

        return regex;
    }

    /**
     * Clears the entire cache.
     */
    clear() {
        this.#cache.clear();
    }
}

/**
 * Retrieves the list of regex scripts by combining the scripts from the extension settings and the character data
 *
 * @param {GetRegexScriptsOptions} options Options for retrieving the regex scripts
 * @returns {RegexScript[]} An array of regex scripts, where each script is an object containing the necessary information.
 */
export function getRegexScripts(options = DEFAULT_GET_REGEX_SCRIPTS_OPTIONS) {
    return Object.values(SCRIPT_TYPES).flatMap(type => getScriptsByType(type, options));
}

/**
 * Retrieves the regex scripts for a specific type.
 * @param {SCRIPT_TYPES} scriptType The type of regex scripts to retrieve.
 * @param {GetRegexScriptsOptions} options Options for retrieving the regex scripts
 * @returns {RegexScript[]} An array of regex scripts for the specified type.
 */
export function getScriptsByType(scriptType, { allowedOnly } = DEFAULT_GET_REGEX_SCRIPTS_OPTIONS) {
    switch (scriptType) {
        case SCRIPT_TYPE_UNKNOWN:
            return [];
        case SCRIPT_TYPES.GLOBAL:
            if (allowedOnly && feature_settings?.regex_global_disabled === true) return [];
            return feature_settings.regex ?? [];
        case SCRIPT_TYPES.SCOPED: {
            if (allowedOnly && !feature_settings?.character_allowed_regex?.includes(characters?.[this_chid]?.avatar)) {
                return [];
            }
            const scopedScripts = characters[this_chid]?.data?.extensions?.regex_scripts;
            return Array.isArray(scopedScripts) ? scopedScripts : [];
        }
        case SCRIPT_TYPES.PRESET: {
            if (allowedOnly && !feature_settings?.preset_allowed_regex?.[getCurrentPresetAPI()]?.includes(getCurrentPresetName())) {
                return [];
            }
            const presetManager = getPresetManager();
            const presetScripts = presetManager?.readPresetExtensionField({ path: 'regex_scripts' });
            return Array.isArray(presetScripts) ? presetScripts : [];
        }
        default:
            console.warn(`getScriptsByType: Invalid script type ${scriptType}`);
            return [];
    }
}

let globalRegexWriteRevision = 0;
let globalRegexScopeWriteRevision = 0;

/**
 * Capture the identity, not the current list, before any asynchronous work.
 * @param {SCRIPT_TYPES} scriptType Scope to capture
 * @returns {object} Opaque target, or throws when unavailable
 */
export function captureRegexTarget(scriptType) {
    if (scriptType === SCRIPT_TYPES.GLOBAL) return { type: scriptType };
    if (scriptType === SCRIPT_TYPES.SCOPED) {
        const character = characters[this_chid];
        if (!character?.avatar) throw new Error('Character not available');
        return { type: scriptType, avatar: character.avatar, character };
    }
    if (scriptType === SCRIPT_TYPES.PRESET) {
        const manager = getPresetManager();
        const apiId = manager?.apiId;
        const name = manager?.getSelectedPresetName();
        const preset = name && manager.getCompletionPresetByName(name);
        if (!apiId || !name || !preset) throw new Error('Preset not available');
        return { type: scriptType, manager, apiId, name, preset };
    }
    throw new Error('Invalid regex script type');
}

function resolveRegexTarget(target) {
    if (target?.type === SCRIPT_TYPES.GLOBAL) return target;
    if (target?.type === SCRIPT_TYPES.SCOPED) {
        const index = characters.indexOf(target.character);
        if (index < 0 || target.character.avatar !== target.avatar) throw new Error('Character no longer exists');
        return { ...target, index };
    }
    if (target?.type === SCRIPT_TYPES.PRESET) {
        if (target.manager.apiId !== target.apiId || target.manager.getCompletionPresetByName(target.name) !== target.preset) {
            throw new Error('Preset no longer exists');
        }
        return target;
    }
    throw new Error('Invalid regex target');
}

/** @param {object} target Captured target @returns {RegexScript[]} Current scripts */
export function getScriptsForTarget(target) {
    const resolved = resolveRegexTarget(target);
    let scripts;
    if (resolved.type === SCRIPT_TYPES.GLOBAL) scripts = feature_settings.regex;
    if (resolved.type === SCRIPT_TYPES.SCOPED) scripts = resolved.character.data?.extensions?.regex_scripts;
    if (resolved.type === SCRIPT_TYPES.PRESET) scripts = resolved.manager.readPresetExtensionField({ name: resolved.name, path: 'regex_scripts' });
    return Array.isArray(scripts) ? scripts : [];
}

// Pending authorizations are tracked per target, not per settings document.
const pendingRegexAuthorizations = new Map();

/** @param {object} target Captured target @param {boolean} [allowed] Desired authorization @returns {Promise<void>} */
export async function authorizeRegexTarget(target, allowed = true) {
    const resolved = resolveRegexTarget(target);
    if (resolved.type === SCRIPT_TYPES.GLOBAL) {
        const revision = ++globalRegexScopeWriteRevision;
        const hadPrevious = Object.hasOwn(feature_settings, 'regex_global_disabled');
        const previous = feature_settings.regex_global_disabled;
        if (allowed) delete feature_settings.regex_global_disabled;
        else feature_settings.regex_global_disabled = true;
        let failed = false;
        const rollback = () => {
            if (failed) return;
            failed = true;
            if (revision !== globalRegexScopeWriteRevision) return;
            if (Object.hasOwn(feature_settings, 'regex_global_disabled') !== !allowed) return;
            if (hadPrevious) feature_settings.regex_global_disabled = previous;
            else delete feature_settings.regex_global_disabled;
        };
        try {
            await withStrictSettingsSaveFailureHandler(() => {
                rollback();
                requestSettingsSave();
            }, saveSettingsStrict);
        } catch (error) {
            rollback();
            throw error;
        }
        resolveRegexTarget(target);
        return;
    }
    const scoped = resolved.type === SCRIPT_TYPES.SCOPED;
    const id = scoped ? resolved.avatar : resolved.name;
    const key = JSON.stringify(scoped ? [resolved.type, id] : [resolved.type, resolved.apiId, id]);
    const getList = () => scoped ? feature_settings.character_allowed_regex : feature_settings.preset_allowed_regex?.[resolved.apiId];
    const existing = getList();
    const beforeIndex = Array.isArray(existing) ? existing.indexOf(id) : -1;
    const before = beforeIndex !== -1;
    if (!Array.isArray(existing)) {
        if (scoped) feature_settings.character_allowed_regex = [];
        else lodash.set(feature_settings, ['preset_allowed_regex', resolved.apiId], []);
    }
    const list = getList();
    const previous = pendingRegexAuthorizations.get(key);
    const token = {
        list, allowed, beforeIndex, failed: false, committed: false,
        previous: previous?.list === list && previous.allowed === before ? previous : null,
    };
    pendingRegexAuthorizations.set(key, token);
    if (allowed && !before) list.push(id);
    if (!allowed && before) list.splice(list.indexOf(id), 1);
    const rollback = () => {
        if (token.failed) return;
        token.failed = true;
        const current = getList();
        if (pendingRegexAuthorizations.get(key) === token) {
            // A failed optimistic change is not a confirmed rollback point.
            // Keep an older pending write responsible if it settles later.
            let rollback = token;
            while (rollback.previous?.failed) rollback = rollback.previous;
            if (current === list && current.includes(id) === allowed) {
                const restoreAllowed = rollback.beforeIndex !== -1;
                if (restoreAllowed && !current.includes(id)) current.splice(Math.min(rollback.beforeIndex, current.length), 0, id);
                if (!restoreAllowed && current.includes(id)) current.splice(current.indexOf(id), 1);
                if (rollback.previous && !rollback.previous.committed) pendingRegexAuthorizations.set(key, rollback.previous);
                else pendingRegexAuthorizations.delete(key);
            } else {
                pendingRegexAuthorizations.delete(key);
            }
        }
    };
    try {
        await withStrictSettingsSaveFailureHandler(rollback, saveSettingsStrict);
    } catch (error) {
        rollback(); // Also handle failures before a save reaches the owner.
        throw error;
    }
    token.committed = true;
    if (pendingRegexAuthorizations.get(key) === token) pendingRegexAuthorizations.delete(key);
    resolveRegexTarget(target);
}

/**
 * Saves an array of regex scripts for a specific type.
 * @param {RegexScript[]} scripts An array of regex scripts to save.
 * @param {SCRIPT_TYPES} scriptType The type of regex scripts to save.
 * @param {object} [target] Captured target; enables strict persistence.
 * @returns {Promise<void>}
 */
export async function saveScriptsByType(scripts, scriptType, target) {
    if (target) {
        const resolved = resolveRegexTarget(target);
        if (resolved.type !== scriptType) throw new Error('Regex target type mismatch');
        if (scriptType === SCRIPT_TYPES.GLOBAL) {
            const revision = ++globalRegexWriteRevision;
            const hadPrevious = Object.hasOwn(feature_settings, 'regex');
            const previous = feature_settings.regex;
            const staged = JSON.stringify(scripts);
            feature_settings.regex = scripts;
            try {
                await saveSettingsStrict();
            } catch (error) {
                // Do not overwrite a replacement or an in-place edit made while
                // this save was pending.
                if (revision === globalRegexWriteRevision && feature_settings.regex === scripts && JSON.stringify(scripts) === staged) {
                    if (hadPrevious) feature_settings.regex = previous;
                    else delete feature_settings.regex;
                }
                throw error;
            }
        } else if (scriptType === SCRIPT_TYPES.SCOPED) {
            await writeExtensionField(resolved.index, 'regex_scripts', scripts, { strict: true });
        } else {
            await resolved.manager.writePresetExtensionField({ name: resolved.name, path: 'regex_scripts', value: scripts, strict: true, expectedPreset: resolved.preset });
        }
        resolveRegexTarget(target);
        return;
    }
    switch (scriptType) {
        case SCRIPT_TYPES.GLOBAL:
            globalRegexWriteRevision++;
            feature_settings.regex = scripts;
            requestSettingsSave();
            break;
        case SCRIPT_TYPES.SCOPED:
            await writeExtensionField(this_chid, 'regex_scripts', scripts);
            break;
        case SCRIPT_TYPES.PRESET: {
            const presetManager = getPresetManager();
            await presetManager.writePresetExtensionField({ path: 'regex_scripts', value: scripts });
            break;
        }
        default:
            console.warn(`saveScriptsByType: Invalid script type ${scriptType}`);
            break;
    }
}

/**
 * Check if character's regexes are allowed to be used; if character is undefined, returns false
 * @param {Character|undefined} character
 * @returns {boolean}
 */
export function isScopedScriptsAllowed(character) {
    return !!feature_settings?.character_allowed_regex?.includes(character?.avatar);
}

/**
 * Allow character's regexes to be used; if character is undefined, do nothing
 * @param {Character|undefined} character
 * @returns {void}
 */
export function allowScopedScripts(character) {
    const avatar = character?.avatar;
    if (!avatar) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.SCOPED, avatar]));
    if (!Array.isArray(feature_settings?.character_allowed_regex)) {
        feature_settings.character_allowed_regex = [];
    }
    if (!feature_settings.character_allowed_regex.includes(avatar)) {
        feature_settings.character_allowed_regex.push(avatar);
        requestSettingsSave();
    }
}

/**
 * Disallow character's regexes to be used; if character is undefined, do nothing
 * @param {Character|undefined} character
 * @returns {void}
 */
export function disallowScopedScripts(character) {
    const avatar = character?.avatar;
    if (!avatar) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.SCOPED, avatar]));
    if (!Array.isArray(feature_settings?.character_allowed_regex)) {
        return;
    }
    const index = feature_settings.character_allowed_regex.indexOf(avatar);
    if (index !== -1) {
        feature_settings.character_allowed_regex.splice(index, 1);
        requestSettingsSave();
    }
}

/**
 * Check if preset's regexes are allowed to be used
 * @param {string} apiId API ID
 * @param {string} presetName Preset name
 * @returns {boolean} True if allowed, false if not
 */
export function isPresetScriptsAllowed(apiId, presetName) {
    if (!apiId || !presetName) {
        return false;
    }
    return !!feature_settings?.preset_allowed_regex?.[apiId]?.includes(presetName);
}

/**
 * Allow preset's regexes to be used
 * @param {string} apiId API ID
 * @param {string} presetName Preset name
 * @returns {void}
 */
export function allowPresetScripts(apiId, presetName) {
    if (!apiId || !presetName) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.PRESET, apiId, presetName]));
    if (!Array.isArray(feature_settings?.preset_allowed_regex?.[apiId])) {
        lodash.set(feature_settings, ['preset_allowed_regex', apiId], []);
    }
    if (!feature_settings.preset_allowed_regex[apiId].includes(presetName)) {
        feature_settings.preset_allowed_regex[apiId].push(presetName);
        requestSettingsSave();
    }
}

/**
 * Disallow preset's regexes to be used
 * @param {string} apiId API ID
 * @param {string} presetName Preset name
 * @returns {void}
 */
export function disallowPresetScripts(apiId, presetName) {
    if (!apiId || !presetName) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.PRESET, apiId, presetName]));
    if (!Array.isArray(feature_settings?.preset_allowed_regex?.[apiId])) {
        return;
    }
    const index = feature_settings.preset_allowed_regex[apiId].indexOf(presetName);
    if (index !== -1) {
        feature_settings.preset_allowed_regex[apiId].splice(index, 1);
        requestSettingsSave();
    }
}

/**
 * Gets the current API ID from the preset manager.
 * @returns {string|null} Current API ID, or null if no preset manager
 */
export function getCurrentPresetAPI() {
    return getPresetManager()?.apiId ?? null;
}

/**
 * Gets the name of the currently selected preset.
 * @returns {string|null} The name of the currently selected preset, or null if no preset manager
 */
export function getCurrentPresetName() {
    return getPresetManager()?.getSelectedPresetName() ?? null;
}

/**
 * @readonly
 * @enum {number} Where the regex script should be applied
 */
export const regex_placement = {
    /**
     * @deprecated MD Display is deprecated. Do not use.
     */
    MD_DISPLAY: 0,
    USER_INPUT: 1,
    AI_OUTPUT: 2,
    SLASH_COMMAND: 3,
    // 4 - sendAs (legacy)
    WORLD_INFO: 5,
    REASONING: 6,
};

/**
 * @readonly
 * @enum {number} How to substitute parameters in the find regex
 */
export const substitute_find_regex = {
    NONE: 0,
    RAW: 1,
    ESCAPED: 2,
};

function sanitizeRegexMacro(x) {
    return (x && typeof x === 'string') ?
        x.replaceAll(/[\n\r\t\v\f\0.^$*+?{}[\]\\/|()]/gs, function (s) {
            switch (s) {
                case '\n':
                    return '\\n';
                case '\r':
                    return '\\r';
                case '\t':
                    return '\\t';
                case '\v':
                    return '\\v';
                case '\f':
                    return '\\f';
                case '\0':
                    return '\\0';
                default:
                    return '\\' + s;
            }
        }) : x;
}

/**
 * Parent function to fetch a regexed version of a raw string
 * @param {string} rawString The raw string to be regexed
 * @param {regex_placement} placement The placement of the string
 * @param {RegexParams} params The parameters to use for the regex script
 * @returns {string} The regexed string
 * @typedef {{characterOverride?: string, isMarkdown?: boolean, isPrompt?: boolean, isEdit?: boolean, depth?: number }} RegexParams The parameters to use for the regex script
 */
export function getRegexedString(rawString, placement, { characterOverride, isMarkdown, isPrompt, isEdit, depth } = {}) {
    // WTF have you passed me?
    if (typeof rawString !== 'string') {
        console.warn('getRegexedString: rawString is not a string. Returning empty string.');
        return '';
    }

    if (!rawString || placement === undefined) {
        return rawString;
    }
    let finalString = rawString;

    const allRegex = getRegexScripts({ allowedOnly: true });
    allRegex.forEach((script) => {
        if (
            // Script applies to Markdown and input is Markdown
            (script.markdownOnly && isMarkdown) ||
            // Script applies to Generate and input is Generate
            (script.promptOnly && isPrompt) ||
            // Script applies to all cases when neither "only"s are true, but there's no need to do it when `isMarkdown`, the as source (chat history) should already be changed beforehand
            (!script.markdownOnly && !script.promptOnly && !isMarkdown && !isPrompt)
        ) {
            if (isEdit && !script.runOnEdit) {
                console.debug(`getRegexedString: Skipping script ${script.scriptName} because it does not run on edit`);
                return;
            }

            // Check if the depth is within the min/max depth
            if (typeof depth === 'number') {
                if (!isNaN(script.minDepth) && script.minDepth !== null && script.minDepth >= -1 && depth < script.minDepth) {
                    console.debug(`getRegexedString: Skipping script ${script.scriptName} because depth ${depth} is less than minDepth ${script.minDepth}`);
                    return;
                }

                if (!isNaN(script.maxDepth) && script.maxDepth !== null && script.maxDepth >= 0 && depth > script.maxDepth) {
                    console.debug(`getRegexedString: Skipping script ${script.scriptName} because depth ${depth} is greater than maxDepth ${script.maxDepth}`);
                    return;
                }
            }

            if (script.placement.includes(placement)) {
                finalString = runRegexScript(script, finalString, { characterOverride });
            }
        }
    });

    return finalString;
}
/**
 * Runs the provided regex script on the given string
 * @param {RegexScript} regexScript The regex script to run
 * @param {string} rawString The string to run the regex script on
 * @param {RegexScriptParams} params The parameters to use for the regex script
 * @returns {string} The new string
 * @typedef {{characterOverride?: string}} RegexScriptParams The parameters to use for the regex script
 */
export function runRegexScript(regexScript, rawString, { characterOverride } = {}) {
    let newString = rawString;
    if (!regexScript || !!(regexScript.disabled) || !regexScript?.findRegex || !rawString) {
        return newString;
    }

    const getRegexString = () => {
        switch (Number(regexScript.substituteRegex)) {
            case substitute_find_regex.NONE:
                return regexScript.findRegex;
            case substitute_find_regex.RAW:
                return substituteWorkspaceParamsExtended(regexScript.findRegex);
            case substitute_find_regex.ESCAPED:
                return substituteWorkspaceParamsExtended(regexScript.findRegex, {}, sanitizeRegexMacro);
            default:
                console.warn(`runRegexScript: Unknown substituteRegex value ${regexScript.substituteRegex}. Using raw regex.`);
                return regexScript.findRegex;
        }
    };
    const regexString = getRegexString();
    const findRegex = RegexProvider.instance.get(regexString);

    // The user skill issued. Return with nothing.
    if (!findRegex) {
        return newString;
    }

    // Run replacement. Currently does not support the Overlay strategy
    newString = rawString.replace(findRegex, function (match) {
        const args = [...arguments];
        const replaceString = regexScript.replaceString.replace(/{{match}}/gi, '$0');
        const replaceWithGroups = replaceString.replaceAll(/\$(\d+)|\$<([^>]+)>/g, (_, num, groupName) => {
            if (num) {
                // Handle numbered capture groups ($1, $2, etc.)
                match = args[Number(num)];
            } else if (groupName) {
                // Handle named capture groups ($<name>)
                const groups = args[args.length - 1];
                match = groups && typeof groups === 'object' && groups[groupName];
            }

            // No match found - return the empty string
            if (!match) {
                return '';
            }

            // Remove trim strings from the match
            const filteredMatch = filterString(match, regexScript.trimStrings, { characterOverride });

            return filteredMatch;
        });

        // Substitute at the end
        return substituteWorkspaceParams(replaceWithGroups);
    });

    return newString;
}

/**
 * Filters anything to trim from the regex match
 * @param {string} rawString The raw string to filter
 * @param {string[]} trimStrings The strings to trim
 * @param {RegexScriptParams} params The parameters to use for the regex filter
 * @returns {string} The filtered string
 */
function filterString(rawString, trimStrings, { characterOverride } = {}) {
    let finalString = rawString;
    trimStrings.forEach((trimString) => {
        const subTrimString = substituteWorkspaceParams(trimString, { name2Override: characterOverride });
        finalString = finalString.replaceAll(subTrimString, '');
    });

    return finalString;
}
