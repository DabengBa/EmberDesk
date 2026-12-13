import { requireCharacterTagsShellContext } from './character-tags-shell-context.js';
import { DEFAULT_FILTER_STATE } from './filters.js';
import { uuidv4, equalsIgnoreCaseAndAccents } from './utils.js';
import { power_user } from './power-user.js';
import { createCharacterTagsService } from './character-tags-service.js';

/** @enum {number} */
export const tag_filter_type = {
    character: 0,
};

/** @enum {number} */
export const tag_import_setting = {
    ASK: 1,
    NONE: 2,
    ALL: 3,
    ONLY_EXISTING: 4,
};

/** @enum {string} */
export const tag_sort_mode = {
    MANUAL: 'manual',
    ALPHABETICAL: 'alphabetical',
    BY_ENTRIES: 'by_entries',
};

export const TAG_FOLDER_TYPES = {
    OPEN: { icon: '✔', class: 'folder_open', fa_icon: 'fa-folder-open', tooltip: 'Open Folder (Show all characters even if not selected)', color: 'green', size: '1' },
    CLOSED: { icon: '👁', class: 'folder_closed', fa_icon: 'fa-eye-slash', tooltip: 'Closed Folder (Hide all characters unless selected)', color: 'lightgoldenrodyellow', size: '0.7' },
    NONE: { icon: '✕', class: 'no_folder', tooltip: 'No Folder', color: 'red', size: '1' },
};
export const TAG_FOLDER_DEFAULT_TYPE = 'NONE';
export { DEFAULT_FILTER_STATE };

/** @type {Tag[]} */
export let tags = [];

/** @type {{[identifier: string]: string[]?}} */
export let tag_map = {};

const tagListeners = new Set();
let tagRevision = 0;

/** @type {{[key: string]: Tag}} */
const DEFAULT_TAGS = [
    { id: uuidv4(), name: 'Plain Text', create_date: Date.now() },
    { id: uuidv4(), name: 'OpenAI', create_date: Date.now() },
    { id: uuidv4(), name: 'W++', create_date: Date.now() },
    { id: uuidv4(), name: 'Boostyle', create_date: Date.now() },
    { id: uuidv4(), name: 'PList', create_date: Date.now() },
    { id: uuidv4(), name: 'AliChat', create_date: Date.now() },
];

// Shared with the independently bundled React chat without importing the legacy shell.
globalThis[Symbol.for('emberdesk.messageTagRuntime')] = {
    subscribe(listener) {
        tagListeners.add(listener);
        return () => tagListeners.delete(listener);
    },
    getSnapshot: () => tagRevision,
    getAttributes: avatarSrc => getMessageTagAttributes(avatarSrc),
};

export const characterTagsService = createCharacterTagsService({
    getTags: () => tags,
    getMap: () => tag_map,
    getCharacters: () => requireCharacterTagsShellContext().state.characters,
    equalNames: equalsIgnoreCaseAndAccents,
    newTag: name => newTag(name),
    changed: () => {
        tagRevision++;
        requireCharacterTagsShellContext().saveSettingsDebounced();
        requireCharacterTagsShellContext().printCharactersDebounced();

        for (const listener of tagListeners) listener();
    },
});

export function notifyTagRevision() {
    tagRevision++;
    for (const listener of tagListeners) listener();
}

export function loadTagsSettings(settings) {
    tags = settings.tags !== undefined ? settings.tags : DEFAULT_TAGS;
    tag_map = settings.tag_map !== undefined ? settings.tag_map : Object.create(null);
    tagRevision++;
    for (const listener of tagListeners) listener();
}

export function clearDraftCharacterTags() {
    characterTagsService.setDraft([]);
}

/**
 * Compares two given tags and returns the compare result
 * @param {Tag} a - First tag
 * @param {Tag} b - Second tag
 * @param {Map<string, number>} [counts=null] - Optional map of tag ID to usage count
 * @returns {number} The compare result
 */
export function compareTagsForSort(a, b, counts = null) {
    return characterTagsService.compare(a, b, power_user.tag_sort_mode, counts || undefined);
}

export function sortTags(tags, counts = null) {
    return tags.slice().sort((a, b) => compareTagsForSort(a, b, counts));
}

export function createTagRuntime(getValue, commands) {
    let revision = -1;
    let snapshot;
    return {
        getSnapshot() {
            if (revision !== tagRevision) {
                snapshot = getValue();
                revision = tagRevision;
            }
            return snapshot;
        },
        subscribe(listener) {
            tagListeners.add(listener);
            return () => tagListeners.delete(listener);
        },
        commands,
    };
}

function getTagViews() {
    const allIds = Object.values(tag_map).flat();
    const counts = new Map(tags.map(tag => [tag.id, allIds.filter(id => id === tag.id).length]));
    return sortTags(tags, counts).map(tag => ({ ...tag, count: counts.get(tag.id) || 0 }));
}

export { getTagViews };

/**
 * Creates a new tag object with the given tag name and default properties
 * @param {string} tagName - The name of the tag
 * @return {Tag} The newly created tag object
 */
export function newTag(tagName) {
    return {
        id: uuidv4(),
        name: tagName,
        folder_type: TAG_FOLDER_DEFAULT_TYPE,
        filter_state: DEFAULT_FILTER_STATE,
        sort_order: Math.max(0, ...tags.map(t => t.sort_order)) + 1,
        is_hidden_on_character_card: false,
        color: '',
        color2: '',
        create_date: Date.now(),
    };
}

export function applyCharacterTagsToMessageDivs(_options = {}) {
    tagRevision++;
    for (const listener of tagListeners) listener();
}

function getMessageTagAttributes(avatarSrc) {
    const avatar = extractCharacterAvatar(avatarSrc);
    const ids = avatar && tag_map?.[avatar];
    if (!ids?.length) return {};
    const namesById = new Map(tags.map(tag => [tag.id, tag.name]));
    const names = ids.map(id => namesById.get(id)).filter(Boolean);
    if (!names.length) return {};
    const attributes = { 'data-char-tags': names.map(name => name.replace(/,/g, ' ')).join(',') };
    for (const name of names) {
        const normalized = normalizeTagName(name);
        if (normalized) attributes[`data-char-tag-${normalized}`] = '';
    }
    return attributes;
}

/**
 * Normalizes a tag name by trimming, converting spaces to hyphens, replacing accented characters,
 * removing special characters, and converting to lowercase.
 * @param {string} name The tag name to normalize.
 * @returns {string} The normalized tag name.
 */
export function normalizeTagName(name) {
    if (!name?.trim()) {
        return '';
    }

    return name.trim()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9\s_-]/g, '')
        .replace(/[\s_]+/g, '-')
        .toLowerCase();
}

/**
 * Extracts the character avatar file name from the avatar source URL.
 * @param {string} avatarSrc The source URL of the character avatar.
 * @returns {string|null} The normalized avatar file name, or null if the input is falsy or invalid.
 */
export function extractCharacterAvatar(avatarSrc) {
    if (!avatarSrc) {
        return null;
    }

    try {
        const url = new URL(avatarSrc, window.location.origin);
        return url?.searchParams.get('file');
    } catch (error) {
        console.error('Unable to parse character avatar using avatarSrc', avatarSrc, error);
        return null;
    }
}
