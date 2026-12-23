import { FILTER_TYPES, FILTER_STATES, DEFAULT_FILTER_STATE, isFilterState } from '../characters/filters.js';
import { accountStorage } from '../account-storage.ts';
import { requireCharacterTagsShellContext } from './shell-context.ts';
import {
    tags,
    tag_map,
    tag_filter_type,
    characterTagsService,
    compareTagsForSort,
    type Tag,
} from './core.ts';
import { isBogusFolder } from './model.ts';
import { resolveTagListElements } from './render.ts';
import { onViewTagsListClick } from './popup.ts';

const CHARACTER_FILTER_SELECTOR = '#rm_characters_block .rm_tag_filter';
const ACTIONABLE_FILTER_STORAGE_KEYS = Object.freeze({
    FAV: 'TagFilterState_FAV',
});

export interface ActionableTag extends Tag {
    action: (filterHelper?: any, event?: any) => any;
    icon?: string;
    class?: string;
    title?: string;
}

export function getFilterHelper(_listSelector?: any): any {
    return requireCharacterTagsShellContext().state.entitiesFilter;
}

export function getFilterStorageKey(filterHelper: any): string | null {
    if (filterHelper === requireCharacterTagsShellContext().state.entitiesFilter) {
        return 'CharacterList';
    }
    return null;
}

export function isMainCharacterList(filterHelper: any): boolean {
    return filterHelper === requireCharacterTagsShellContext().state.entitiesFilter;
}

export function filterByFav(filterHelper: any): void {
    const current = filterHelper.getFilterData(FILTER_TYPES.FAV);
    const state = isFilterState(current, FILTER_STATES.SELECTED) ? DEFAULT_FILTER_STATE : FILTER_STATES.SELECTED.key;

    const storagePrefix = getFilterStorageKey(filterHelper);
    if (storagePrefix) {
        const contextStorageKey = `${storagePrefix}_${ACTIONABLE_FILTER_STORAGE_KEYS.FAV}`;
        accountStorage.setItem(contextStorageKey, state);
    }

    if (isMainCharacterList(filterHelper)) {
        ACTIONABLE_TAGS.FAV.filter_state = state;
    }

    filterHelper.setFilterData(FILTER_TYPES.FAV, state);
}

export const ACTIONABLE_TAGS: Record<string, ActionableTag> = {
    FAV: { id: '1', sort_order: 1, name: 'Show only favorites', color: 'color-mix(in srgb, var(--golden) 50%, transparent)', filter_state: undefined, action: filterByFav, icon: 'fa-solid fa-star', class: 'filterByFavorites' },
    VIEW: { id: '2', sort_order: 4, name: 'Manage tags', color: 'color-mix(in srgb, var(--SmartThemeEmColor) 45%, transparent)', action: onViewTagsListClick, icon: 'fa-solid fa-gear', class: 'manageTags' },
};

export const InListActionable: Record<string, ActionableTag> = {
};

let tagIdToFilterType: Map<string, any> | null = null;

export function getTagIdToFilterType(): Map<string, any> {
    tagIdToFilterType ??= new Map([
        [ACTIONABLE_TAGS.FAV.id, FILTER_TYPES.FAV],
    ]);
    return tagIdToFilterType;
}

export function chooseBogusFolder(_source: any, tagId?: string, remove = false): void {
    // Navigation is based on the filter model, not React-owned chips.
    if (tagId === 'back') {
        tagId = getOpenBogusFolders().at(-1)?.id;
        remove = true;
    }
    if (tagId) setCharacterTagFilterState(tagId, remove ? DEFAULT_FILTER_STATE : FILTER_STATES.SELECTED.key, requireCharacterTagsShellContext().state.entitiesFilter);
}

/**
 * Retrieves all currently open bogus folders
 */
export function getOpenBogusFolders(): Tag[] {
    return (requireCharacterTagsShellContext().state.entitiesFilter.getFilterData(FILTER_TYPES.TAG)?.selected ?? [])
        .map((tagId: string) => tags.find(x => x.id === tagId))
        .filter((tag: Tag | undefined): tag is Tag => Boolean(tag) && isBogusFolder(tag));
}

export function isBogusFolderOpen(): boolean {
    return getOpenBogusFolders().length > 0;
}

export function determineTagFilterState(filterHelper: any, tag: Tag, isFilterActionable: boolean): string {
    if (isFilterActionable) {
        const filterType = getTagIdToFilterType().get(tag.id) || null;
        if (filterType) {
            return filterHelper.getFilterData(filterType) || DEFAULT_FILTER_STATE;
        }
    } else {
        const tagFilterData = filterHelper.getFilterData(FILTER_TYPES.TAG);
        if (tagFilterData.excluded.includes(tag.id)) {
            return 'EXCLUDED';
        }
        if (tagFilterData.selected.includes(tag.id)) {
            return 'SELECTED';
        }
    }

    return DEFAULT_FILTER_STATE;
}

export function createCharacterTagFilterViewState(filterHelper: any) {
    const actionTags = Object.values(ACTIONABLE_TAGS);

    const toChipModel = (tag: ActionableTag) => {
        const isActionableFilter = 'filter_state' in tag;
        return {
            id: String(tag.id),
            name: String(tag.name ?? ''),
            title: tag.title ? String(tag.title) : '',
            icon: tag.icon ? String(tag.icon) : '',
            className: tag.class ? String(tag.class) : '',
            color: tag.color ?? '',
            color2: tag.color2 ?? '',
            actionable: true,
            removable: false,
            filterState: isActionableFilter ? determineTagFilterState(filterHelper, tag, true) : null,
        };
    };

    const usedTagIds = new Set(Object.values(tag_map).flat());
    const printableTags = tags.filter(tag => usedTagIds.has(tag.id)).sort(compareTagsForSort);
    const tagModels = printableTags.map(tag => ({
        id: String(tag.id),
        name: String(tag.name ?? ''),
        title: tag.title ? String(tag.title) : '',
        icon: '',
        className: tag.class ? String(tag.class) : '',
        color: tag.color ?? '',
        color2: tag.color2 ?? '',
        actionable: false,
        removable: false,
        filterState: determineTagFilterState(filterHelper, tag, false),
    }));
    const activeTags = tagModels
        .filter(tag => !isFilterState(tag.filterState, FILTER_STATES.UNDEFINED))
        .map(tag => ({ ...tag, removable: true, blockLegacyRemove: true }));

    const drilldownTags = getOpenBogusFolders().map(tag => ({
        id: String(tag.id),
        name: String(tag.name ?? ''),
        title: tag.title ? String(tag.title) : '',
        icon: '',
        className: tag.class ? String(tag.class) : '',
        color: tag.color ?? '',
        color2: tag.color2 ?? '',
        actionable: false,
        removable: true,
        filterState: null,
    }));

    const tagFilterData = filterHelper.getFilterData(FILTER_TYPES.TAG) ?? { selected: [], excluded: [] };

    return {
        actionableTags: actionTags.map(toChipModel),
        inListActionableTags: Object.values(InListActionable).map(toChipModel),
        tags: tagModels,
        activeTags,
        drilldownTags,
        hasActiveTagFilters: (Array.isArray(tagFilterData.selected) ? tagFilterData.selected.length : 0) > 0
            || (Array.isArray(tagFilterData.excluded) ? tagFilterData.excluded.length : 0) > 0,
    };
}

export function writeCharacterTagFilterState(tagId: string, nextState: any, filterHelper: any): string {
    const tagFilterData = filterHelper.getFilterData(FILTER_TYPES.TAG) ?? { selected: [], excluded: [] };
    const resolvedState: string = isFilterState(nextState, FILTER_STATES.SELECTED) ? FILTER_STATES.SELECTED.key
        : isFilterState(nextState, FILTER_STATES.EXCLUDED) ? FILTER_STATES.EXCLUDED.key : FILTER_STATES.UNDEFINED.key;
    filterHelper.setFilterData(FILTER_TYPES.TAG, characterTagsService.filterState(tagFilterData, tagId, resolvedState));

    const existingTag = tags.find(tag => String(tag.id) === String(tagId));
    if (existingTag && isMainCharacterList(filterHelper)) {
        characterTagsService.setProperty(existingTag.id, 'filter_state', resolvedState);
    }
    const storagePrefix = getFilterStorageKey(filterHelper);
    if (storagePrefix && existingTag) {
        accountStorage.setItem(`${storagePrefix}_tag_${tagId}`, resolvedState);
    }

    return resolvedState;
}

export function setCharacterTagFilterState(tagId: string, nextState: any, filterHelper: any = requireCharacterTagsShellContext().state.entitiesFilter): string {
    return writeCharacterTagFilterState(tagId, nextState, filterHelper);
}

export function cycleCharacterTagFilterState(tagId: string, filterHelper: any = requireCharacterTagsShellContext().state.entitiesFilter): string {
    const tagFilterData = filterHelper.getFilterData(FILTER_TYPES.TAG) ?? { selected: [], excluded: [] };
    const selected: string[] = Array.isArray(tagFilterData.selected) ? tagFilterData.selected : [];
    const excluded: string[] = Array.isArray(tagFilterData.excluded) ? tagFilterData.excluded : [];

    let nextState: string;
    if (selected.includes(tagId)) {
        nextState = FILTER_STATES.EXCLUDED.key;
    } else if (excluded.includes(tagId)) {
        nextState = FILTER_STATES.UNDEFINED.key;
    } else {
        nextState = FILTER_STATES.SELECTED.key;
    }

    return writeCharacterTagFilterState(tagId, nextState, filterHelper);
}

export function openCharacterTagManager(): Promise<void> {
    return onViewTagsListClick();
}

export function runCharacterTagFilterAction(tagId: string, filterHelper: any = requireCharacterTagsShellContext().state.entitiesFilter): boolean {
    const actionableTags = [...Object.values(ACTIONABLE_TAGS), ...Object.values(InListActionable)];
    const tag = actionableTags.find(item => String(item.id) === String(tagId));
    if (!tag || typeof tag.action !== 'function') {
        return false;
    }

    tag.action.call(null, filterHelper, null);
    return true;
}

export function loadFilterStatesForContext(filterHelper: any, storagePrefix: string): void {
    const validStates = new Set(Object.keys(FILTER_STATES));
    const readState = (storageKey: string): string | null => {
        const v = accountStorage.getItem(storageKey);
        return v && validStates.has(v) ? v : null;
    };

    const favState = readState(`${storagePrefix}_${ACTIONABLE_FILTER_STORAGE_KEYS.FAV}`);
    if (favState) {
        filterHelper.setFilterData(FILTER_TYPES.FAV, favState === FILTER_STATES.SELECTED.key ? favState : DEFAULT_FILTER_STATE, true);
    }

    const tagFilterData = filterHelper.getFilterData(FILTER_TYPES.TAG);
    for (const tag of tags) {
        const state = readState(`${storagePrefix}_tag_${tag.id}`);
        if (state === 'SELECTED' && !tagFilterData.selected.includes(tag.id)) {
            tagFilterData.selected.push(tag.id);
        } else if (state === 'EXCLUDED' && !tagFilterData.excluded.includes(tag.id)) {
            tagFilterData.excluded.push(tag.id);
        }
    }
    filterHelper.setFilterData(FILTER_TYPES.TAG, tagFilterData, true);
}

function toggleTagThreeState(element: Element, { stateOverride = undefined }: { stateOverride?: any } = {}): string {
    const filterStates = FILTER_STATES as Record<string, { key: string; class: string }>;
    const states = Object.keys(filterStates);

    function getStateIndex(key: string | null, fallback: string): number {
        const index = key !== null ? states.indexOf(key) : -1;
        return index !== -1 ? index : states.indexOf(fallback);
    }

    const overrideKey = typeof stateOverride == 'string' && states.includes(stateOverride)
        ? stateOverride
        : states.find(key => filterStates[key] === stateOverride);

    const currentStateIndex = getStateIndex(element.getAttribute('data-toggle-state'), DEFAULT_FILTER_STATE);
    const targetStateIndex = overrideKey !== undefined ? getStateIndex(overrideKey, DEFAULT_FILTER_STATE) : (currentStateIndex + 1) % states.length;

    element.setAttribute('data-toggle-state', states[targetStateIndex]);

    states.forEach(state => {
        element.classList.toggle(filterStates[state].class, state === states[targetStateIndex]);
    });

    if (states[currentStateIndex] !== states[targetStateIndex]) {
        console.debug('toggle three-way filter from', states[currentStateIndex], 'to', states[targetStateIndex], 'on', element);
    }

    return states[targetStateIndex];
}

function runTagFilters(listElement: any): void {
    const containers = resolveTagListElements(listElement);
    const tagIds = containers.flatMap(el => Array.from(el.querySelectorAll('.tag.selected:not(.actionable)'), tag => tag.getAttribute('id')));
    const excludedTagIds = containers.flatMap(el => Array.from(el.querySelectorAll('.tag.excluded:not(.actionable)'), tag => tag.getAttribute('id')));
    const filterHelper = getFilterHelper(listElement);
    filterHelper.setFilterData(FILTER_TYPES.TAG, { excluded: excludedTagIds, selected: tagIds });
}

export function printTagFilters(_type: number = tag_filter_type.character): void {
    removeMissingTagFilters();
}

export function updateTagFilterIndicator(filterSelector?: any): void {
    const selector = filterSelector || CHARACTER_FILTER_SELECTOR;
    const tagFilters = resolveTagListElements(selector);
    const hasActiveTags = tagFilters.some(filter => filter.querySelector('.tag:not(.actionable).selected, .tag:not(.actionable).excluded'));
    for (const filter of tagFilters) {
        for (const button of filter.closest('.rm_tag_controls')?.querySelectorAll('.showTagList') ?? []) button.classList.toggle('indicator', hasActiveTags);
    }
}

export function onClearAllFiltersClick(filterHelper: any): void {
    console.debug('clear all filters clicked');

    const { selected = [], excluded = [] } = filterHelper.getFilterData(FILTER_TYPES.TAG) || {};
    for (const id of new Set<string>([...selected, ...excluded])) writeCharacterTagFilterState(id, DEFAULT_FILTER_STATE, filterHelper);
    if (filterHelper.getFilterData(FILTER_TYPES.FAV) !== DEFAULT_FILTER_STATE) {
        const storagePrefix = getFilterStorageKey(filterHelper);
        if (storagePrefix) accountStorage.setItem(`${storagePrefix}_${ACTIONABLE_FILTER_STORAGE_KEYS.FAV}`, DEFAULT_FILTER_STATE);
        if (isMainCharacterList(filterHelper)) ACTIONABLE_TAGS.FAV.filter_state = DEFAULT_FILTER_STATE;
        filterHelper.setFilterData(FILTER_TYPES.FAV, DEFAULT_FILTER_STATE);
    }

    if (isMainCharacterList(filterHelper)) requireCharacterTagsShellContext().resetCharacterSearch?.();
}

function removeMissingTagFilters(): void {
    const tagIds = new Set(tags.map(tag => tag.id));
    const assignedTagIds = new Set(Object.values(tag_map).flat());
    const openBogusFolderIds = new Set(getOpenBogusFolders().map(tag => tag.id));
    const isEmptyOpenBogusFolder = (tagId: string) => openBogusFolderIds.has(tagId) && !assignedTagIds.has(tagId);

    for (const helper of [requireCharacterTagsShellContext().state.entitiesFilter]) {
        const { selected, excluded } = helper.getFilterData(FILTER_TYPES.TAG);
        let anyRemoved = false;

        if (Array.isArray(selected)) {
            for (let i = selected.length - 1; i >= 0; i--) {
                if (!tagIds.has(selected[i]) || isEmptyOpenBogusFolder(selected[i])) {
                    selected.splice(i, 1);
                    anyRemoved = true;
                }
            }
        }

        if (Array.isArray(excluded)) {
            for (let i = excluded.length - 1; i >= 0; i--) {
                if (!tagIds.has(excluded[i]) || isEmptyOpenBogusFolder(excluded[i])) {
                    excluded.splice(i, 1);
                    anyRemoved = true;
                }
            }
        }

        if (anyRemoved) {
            helper.setFilterData(FILTER_TYPES.TAG, { selected, excluded });
        }
    }
}

export { toggleTagThreeState, runTagFilters };
