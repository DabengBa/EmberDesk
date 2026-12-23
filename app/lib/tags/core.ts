import { requireCharacterTagsShellContext } from './shell-context.ts';
import { uuidv4, equalsIgnoreCaseAndAccents } from '../utils/index.ts';
import { createCharacterTagsService } from './service.ts';

export interface Tag {
    id: string;
    name: string;
    folder_type?: string;
    filter_state?: string;
    sort_order?: number;
    is_hidden_on_character_card?: boolean;
    color?: string;
    color2?: string;
    create_date?: number;
    [key: string]: any;
}

export type TagMap = Record<string, string[] | undefined>;

export interface TagView extends Tag {
    count: number;
}

export const tag_filter_type = {
    character: 0,
} as const;

export const tag_import_setting = {
    ASK: 1,
    NONE: 2,
    ALL: 3,
    ONLY_EXISTING: 4,
} as const;

export const tag_sort_mode = {
    MANUAL: 'manual',
    ALPHABETICAL: 'alphabetical',
    BY_ENTRIES: 'by_entries',
} as const;

export const TAG_FOLDER_TYPES = {
    OPEN: { icon: '✔', class: 'folder_open', fa_icon: 'fa-folder-open', tooltip: 'Open Folder (Show all characters even if not selected)', color: 'green', size: '1' },
    CLOSED: { icon: '👁', class: 'folder_closed', fa_icon: 'fa-eye-slash', tooltip: 'Closed Folder (Hide all characters unless selected)', color: 'lightgoldenrodyellow', size: '0.7' },
    NONE: { icon: '✕', class: 'no_folder', tooltip: 'No Folder', color: 'red', size: '1' },
} as const;

export const TAG_FOLDER_DEFAULT_TYPE = 'NONE';
export const DEFAULT_FILTER_STATE = 'UNDEFINED';

export let tags: Tag[] = [];

export let tag_map: TagMap = {};

const tagListeners = new Set<() => void>();
let tagRevision = 0;

const DEFAULT_TAGS: Tag[] = [
    { id: uuidv4(), name: 'Plain Text', create_date: Date.now() },
    { id: uuidv4(), name: 'OpenAI', create_date: Date.now() },
    { id: uuidv4(), name: 'W++', create_date: Date.now() },
    { id: uuidv4(), name: 'Boostyle', create_date: Date.now() },
    { id: uuidv4(), name: 'PList', create_date: Date.now() },
    { id: uuidv4(), name: 'AliChat', create_date: Date.now() },
];

// Shared with the independently bundled React chat without importing the legacy shell.
(globalThis as Record<PropertyKey, unknown>)[Symbol.for('emberdesk.messageTagRuntime')] = {
    subscribe(listener: () => void) {
        tagListeners.add(listener);
        return () => tagListeners.delete(listener);
    },
    getSnapshot: () => tagRevision,
    getAttributes: (avatarSrc: string) => getMessageTagAttributes(avatarSrc),
};

export const characterTagsService = createCharacterTagsService({
    getTags: () => tags,
    getMap: () => tag_map,
    getCharacters: () => requireCharacterTagsShellContext().state.characters,
    equalNames: equalsIgnoreCaseAndAccents,
    newTag: name => newTag(name),
    changed: () => {
        tagRevision++;
        requireCharacterTagsShellContext().saveSettingsDebounced?.();
        requireCharacterTagsShellContext().printCharactersDebounced?.();

        for (const listener of tagListeners) listener();
    },
});

export function notifyTagRevision(): void {
    tagRevision++;
    for (const listener of tagListeners) listener();
}

export function loadTagsSettings(settings: { tags?: Tag[]; tag_map?: TagMap }): void {
    tags = settings.tags !== undefined ? settings.tags : DEFAULT_TAGS;
    tag_map = settings.tag_map !== undefined ? settings.tag_map : Object.create(null);
    tagRevision++;
    for (const listener of tagListeners) listener();
}

export function clearDraftCharacterTags(): void {
    characterTagsService.setDraft([]);
}

/**
 * Compares two given tags and returns the compare result
 */
export function compareTagsForSort(a: Tag, b: Tag, counts: Map<string, number> | null = null): number {
    return characterTagsService.compare(a, b, requireCharacterTagsShellContext().state?.power_user?.tag_sort_mode ?? 'manual', counts || undefined);
}

export function sortTags(tagList: Tag[], counts: Map<string, number> | null = null): Tag[] {
    return tagList.slice().sort((a, b) => compareTagsForSort(a, b, counts));
}

export function createTagRuntime<T, C>(getValue: () => T, commands: C) {
    let revision = -1;
    let snapshot: T;
    return {
        getSnapshot(): T {
            if (revision !== tagRevision) {
                snapshot = getValue();
                revision = tagRevision;
            }
            return snapshot;
        },
        subscribe(listener: () => void) {
            tagListeners.add(listener);
            return () => tagListeners.delete(listener);
        },
        commands,
    };
}

function getTagViews(): TagView[] {
    const allIds = Object.values(tag_map).flat();
    const counts = new Map(tags.map(tag => [tag.id, allIds.filter(id => id === tag.id).length]));
    return sortTags(tags, counts).map(tag => ({ ...tag, count: counts.get(tag.id) || 0 }));
}

export { getTagViews };

/**
 * Creates a new tag object with the given tag name and default properties
 */
export function newTag(tagName: string): Tag {
    return {
        id: uuidv4(),
        name: tagName,
        folder_type: TAG_FOLDER_DEFAULT_TYPE,
        filter_state: DEFAULT_FILTER_STATE,
        sort_order: Math.max(0, ...tags.map(t => t.sort_order ?? 0)) + 1,
        is_hidden_on_character_card: false,
        color: '',
        color2: '',
        create_date: Date.now(),
    };
}

export function applyCharacterTagsToMessageDivs(_options: Record<string, unknown> = {}): void {
    tagRevision++;
    for (const listener of tagListeners) listener();
}

function getMessageTagAttributes(avatarSrc: string): Record<string, string> {
    const avatar = extractCharacterAvatar(avatarSrc);
    const ids = avatar ? tag_map?.[avatar] : undefined;
    if (!ids?.length) return {};
    const namesById = new Map(tags.map(tag => [tag.id, tag.name]));
    const names = ids.map(id => namesById.get(id)).filter((n): n is string => Boolean(n));
    if (!names.length) return {};
    const attributes: Record<string, string> = { 'data-char-tags': names.map(name => name.replace(/,/g, ' ')).join(',') };
    for (const name of names) {
        const normalized = normalizeTagName(name);
        if (normalized) attributes[`data-char-tag-${normalized}`] = '';
    }
    return attributes;
}

/**
 * Normalizes a tag name by trimming, converting spaces to hyphens, replacing accented characters,
 * removing special characters, and converting to lowercase.
 */
export function normalizeTagName(name: string | null | undefined): string {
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
 */
export function extractCharacterAvatar(avatarSrc: string | null | undefined): string | null {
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
