/**
 * Pure World Info domain helpers: entry projection, sort, field defaults,
 * keyword/regex parsing, and original-data bookkeeping.
 * Includes localized position labels for the workbench presentation.
 */

import { setValueByPath } from './util/primitives.js';
export { parseRegexFromString, isValidRegex, customTokenizer, splitKeywordsAndRegexes } from './world-info-keywords.js';
export { WORLD_INFO_POSITION } from './constants.js';
export {
    normalizeWorldInfoEntryPosition,
    getWorldInfoWorkbenchPositionLabel,
    buildWorldInfoWorkbenchEntrySummary,
    buildWorldInfoWorkbenchEntryDetail,
} from './world-info-domain-entry-projection.js';

export const WORLD_INFO_LOGIC = {
    AND_ANY: 0,
    NOT_ALL: 1,
    NOT_ANY: 2,
    AND_ALL: 3,
};


export const DEFAULT_DEPTH = 4;
export const DEFAULT_WEIGHT = 100;

import { createWorldInfoEntryTemplate } from './world-info-domain-field-defaults.js';

export const NEW_WORLD_INFO_ENTRY_TEMPLATE = createWorldInfoEntryTemplate();

export const WORLD_INFO_WORKBENCH_EDITABLE_FIELDS = new Set([
    'key',
    'comment',
    'content',
    'constant',
    'addMemo',
    'order',
    'position',
    'disable',
    'ignoreBudget',
    'excludeRecursion',
    'preventRecursion',
    'matchCharacterDescription',
    'matchCharacterDepthPrompt',
    'matchScenario',
    'matchCreatorNotes',
    'delayUntilRecursion',
    'probability',
    'useProbability',
    'depth',
    'group',
    'groupOverride',
    'groupWeight',
    'scanDepth',
    'caseSensitive',
    'matchWholeWords',
    'useGroupScoring',
    'role',
    'characterFilterNames',
    'characterFilterTags',
    'characterFilterExclude',
    'triggers',
]);

/**
 * Adds missing fields to WI entries that are present in the entry template, but not in the data.
 * Additionally verify that array/object fields are of the expected type.
 * @param {any[]} data WI entries
 * @param {object} [template] optional template overrides
 * @returns {any[]} Data with backfilled fields
 */
export function addMissingWorldInfoFields(data, template = NEW_WORLD_INFO_ENTRY_TEMPLATE) {
    data.forEach((entry) => {
        Object.entries(template).forEach(([key, value]) => {
            if (!Object.hasOwn(entry, key)) {
                entry[key] = structuredClone(value);
            }
        });

        if (!Array.isArray(entry.key)) {
            entry.key = [];
        }

        if (!Array.isArray(entry.keysecondary)) {
            entry.keysecondary = [];
        }

        if (!entry.characterFilter || typeof entry.characterFilter !== 'object' || Array.isArray(entry.characterFilter)) {
            entry.characterFilter = {
                isExclude: false,
                names: [],
                tags: [],
            };
        }
    });

    return data;
}

/**
 * Sorts World Info entries using pure sort options (no DOM).
 *
 * @param {any[]} data WI entries
 * @param {object} [options={}]
 * @param {{sortField?: string, sortOrder?: string, sortRule?: string}|null} [options.customSort]
 * @param {(uid: string|number) => number} [options.getSearchScore]
 * @returns {any[]} Sorted data (mutates in place for parity with legacy)
 */
export function sortWorldInfoEntries(data, { customSort = null, getSearchScore = null } = {}) {
    const sortField = customSort?.sortField;
    const sortOrder = customSort?.sortOrder ?? 'desc';
    const sortRule = customSort?.sortRule ?? null;
    const orderSign = sortOrder === 'asc' ? 1 : -1;

    if (!data.length) return data;

    /** @type {(a: any, b: any) => number} */
    let primarySort;

    const secondarySort = (a, b) => b.order - a.order;
    const tertiarySort = (a, b) => a.uid - b.uid;

    if (sortRule === 'search') {
        primarySort = (a, b) => {
            const aScore = typeof getSearchScore === 'function' ? getSearchScore(a.uid) : 0;
            const bScore = typeof getSearchScore === 'function' ? getSearchScore(b.uid) : 0;
            return aScore - bScore;
        };
    } else if (sortRule === 'custom') {
        primarySort = (a, b) => {
            const aValue = a.displayIndex;
            const bValue = b.displayIndex;
            return aValue - bValue;
        };
    } else if (sortRule === 'priority') {
        primarySort = (a, b) => {
            const aValue = a.disable ? 2 : a.constant ? 0 : 1;
            const bValue = b.disable ? 2 : b.constant ? 0 : 1;
            return aValue - bValue;
        };
    } else {
        primarySort = (a, b) => {
            const aValue = a[sortField];
            const bValue = b[sortField];

            if (typeof aValue === 'string' && typeof bValue === 'string') {
                if (sortRule === 'length') {
                    return orderSign * (aValue.length - bValue.length);
                }
                return orderSign * aValue.localeCompare(bValue);
            }

            return orderSign * (Number(aValue) - Number(bValue));
        };
    }

    data.sort((a, b) => {
        return primarySort(a, b) || secondarySort(a, b) || tertiarySort(a, b);
    });

    return data;
}

/**
 * Build the list pipeline used by workbench summaries: normalize -> filter -> sort -> project.
 * @param {Record<string, object>|null|undefined} entriesMap
 * @param {object} [options]
 * @param {(entries: any[]) => any[]} [options.applyFilters]
 * @param {{sortField?: string, sortOrder?: string, sortRule?: string}|null} [options.customSort]
 * @param {(uid: string|number) => number} [options.getSearchScore]
 * @returns {any[]}
 */
export function buildWorldInfoEntryList(entriesMap, {
    applyFilters = null,
    customSort = null,
    getSearchScore = null,
} = {}) {
    if (!entriesMap || typeof entriesMap !== 'object') {
        return [];
    }

    let entriesArray = Object.keys(entriesMap).map(uid => {
        const entry = entriesMap[uid];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
            return null;
        }
        entry.displayIndex = entry.displayIndex ?? entry.uid;
        return entry;
    }).filter(entry => entry !== null);

    entriesArray = addMissingWorldInfoFields(entriesArray);

    if (typeof applyFilters === 'function') {
        entriesArray = applyFilters(entriesArray);
    }

    entriesArray = sortWorldInfoEntries(entriesArray, { customSort, getSearchScore });
    return entriesArray;
}

// ---------------------------------------------------------------------------
// Keyword / regex parsing and original-data bookkeeping.
// Pure helpers shared by the legacy editor and generation-time scanning.
// ---------------------------------------------------------------------------

export const wi_anchor_position = {
    before: 0,
    after: 1,
};

/**
 * Maps world info entry field names to their original-data entry paths.
 */
export const originalWIDataKeyMap = {
    'displayIndex': 'extensions.display_index',
    'excludeRecursion': 'extensions.exclude_recursion',
    'preventRecursion': 'extensions.prevent_recursion',
    'delayUntilRecursion': 'extensions.delay_until_recursion',
    'selectiveLogic': 'selectiveLogic',
    'comment': 'comment',
    'constant': 'constant',
    'order': 'insertion_order',
    'depth': 'extensions.depth',
    'probability': 'extensions.probability',
    'position': 'extensions.position',
    'role': 'extensions.role',
    'content': 'content',
    'enabled': 'enabled',
    'key': 'keys',
    'keysecondary': 'secondary_keys',
    'selective': 'selective',
    'matchWholeWords': 'extensions.match_whole_words',
    'useGroupScoring': 'extensions.use_group_scoring',
    'caseSensitive': 'extensions.case_sensitive',
    'matchCharacterDescription': 'extensions.match_character_description',
    'matchCharacterDepthPrompt': 'extensions.match_character_depth_prompt',
    'matchScenario': 'extensions.match_scenario',
    'matchCreatorNotes': 'extensions.match_creator_notes',
    'scanDepth': 'extensions.scan_depth',
    'automationId': 'extensions.automation_id',
    'vectorized': 'extensions.vectorized',
    'groupOverride': 'extensions.group_override',
    'groupWeight': 'extensions.group_weight',
    'sticky': 'extensions.sticky',
    'cooldown': 'extensions.cooldown',
    'delay': 'extensions.delay',
    'triggers': 'extensions.triggers',
    'ignoreBudget': 'extensions.ignore_budget',
};

/**
 * Sets the value of a specific key in the original data entry corresponding to the given uid.
 * @param {object} data - The data object containing the original data entries.
 * @param {number} uid - The unique identifier of the data entry.
 * @param {string} key - The key of the value to be set.
 * @param {any} value - The value to be set.
 */
export function setWIOriginalDataValue(data, uid, key, value) {
    if (data.originalData && Array.isArray(data.originalData.entries)) {
        const originalEntry = data.originalData.entries.find(x => x.uid === uid);

        if (!originalEntry) {
            return;
        }

        setValueByPath(originalEntry, key, value);
    }
}

/**
 * Deletes the original data entry corresponding to the given uid from the provided data object.
 * Non-strict equality is used to allow for both string and number comparisons.
 * @param {object} data - The data object containing the original data entries
 * @param {number} uid - The unique identifier of the data entry to be deleted
 */
export function deleteWIOriginalDataValue(data, uid) {
    if (data.originalData && Array.isArray(data.originalData.entries)) {
        const originalIndex = data.originalData.entries.findIndex(x => x.uid == uid);

        if (originalIndex >= 0) {
            data.originalData.entries.splice(originalIndex, 1);
        }
    }
}
