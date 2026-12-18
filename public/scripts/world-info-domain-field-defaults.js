/**
 * Shared World Info entry field defaults and template definitions.
 * Keeps the legacy editor commands and pure domain helpers aligned without
 * introducing a DOM dependency into the domain module.
 */

import { GENERATION_TYPE_TRIGGERS, WORLD_INFO_POSITION } from '/react/login/workspace/foundation.js';

const WORLD_INFO_LOGIC = {
    AND_ANY: 0,
    NOT_ALL: 1,
    NOT_ANY: 2,
    AND_ALL: 3,
};

const DEFAULT_DEPTH = 4;

const WORLD_INFO_ENTRY_FIELD_DEFINITIONS = {
    key: { default: [], type: 'array' },
    keysecondary: { default: [], type: 'array' },
    comment: { default: '', type: 'string' },
    content: { default: '', type: 'string' },
    constant: { default: false, type: 'boolean' },
    vectorized: { default: false, type: 'boolean' },
    selective: { default: true, type: 'boolean' },
    selectiveLogic: { default: WORLD_INFO_LOGIC.AND_ANY, type: 'enum' },
    addMemo: { default: false, type: 'boolean' },
    order: { default: 100, type: 'number' },
    position: { default: WORLD_INFO_POSITION.before, type: 'number' },
    disable: { default: false, type: 'boolean' },
    ignoreBudget: { default: false, type: 'boolean' },
    excludeRecursion: { default: false, type: 'boolean' },
    preventRecursion: { default: false, type: 'boolean' },
    matchCharacterDescription: { default: false, type: 'boolean' },
    matchCharacterDepthPrompt: { default: false, type: 'boolean' },
    matchScenario: { default: false, type: 'boolean' },
    matchCreatorNotes: { default: false, type: 'boolean' },
    delayUntilRecursion: { default: 0, type: 'number' },
    probability: { default: 100, type: 'number' },
    useProbability: { default: true, type: 'boolean' },
    depth: { default: DEFAULT_DEPTH, type: 'number' },
    outletName: { default: '', type: 'string' },
    group: { default: '', type: 'string' },
    groupOverride: { default: false, type: 'boolean' },
    groupWeight: { default: 100, type: 'number' },
    scanDepth: { default: null, type: 'number?' },
    caseSensitive: { default: null, type: 'boolean?' },
    matchWholeWords: { default: null, type: 'boolean?' },
    useGroupScoring: { default: null, type: 'boolean?' },
    automationId: { default: '', type: 'string' },
    role: { default: 0, type: 'enum' },
    sticky: { default: null, type: 'number?' },
    cooldown: { default: null, type: 'number?' },
    delay: { default: null, type: 'number?' },
    characterFilterNames: { default: [], type: 'array', excludeFromTemplate: true },
    characterFilterTags: { default: [], type: 'array', excludeFromTemplate: true },
    characterFilterExclude: { default: false, type: 'boolean', excludeFromTemplate: true },
    triggers: { default: [], type: 'array', arrayFilter: (value) => GENERATION_TYPE_TRIGGERS.includes(value) },
};

export function createWorldInfoEntryFieldDefinitions() {
    return Object.fromEntries(
        Object.entries(WORLD_INFO_ENTRY_FIELD_DEFINITIONS)
            .map(([key, value]) => [key, { ...value }]),
    );
}

export function createWorldInfoEntryTemplate() {
    return Object.fromEntries(
        Object.entries(WORLD_INFO_ENTRY_FIELD_DEFINITIONS)
            .filter(([_, value]) => !value.excludeFromTemplate)
            .map(([key, value]) => [key, structuredClone(value.default)]),
    );
}
