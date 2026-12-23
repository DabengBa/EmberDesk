import { getCharacterTagsShellContext } from '../tags/shell-context.ts';
import { DEFAULT_FILTER_STATE, tag_map } from '../tags/core.ts';
import { includesIgnoreCaseAndAccents } from '../utils/index.ts';

type AnyRecord = Record<string, any>;

export type FilterType = 'search' | 'tag' | 'folder' | 'fav' | 'world_info_search';

export const FILTER_TYPES = {
    SEARCH: 'search' as const,
    TAG: 'tag' as const,
    FAV: 'fav' as const,
    WORLD_INFO_SEARCH: 'world_info_search' as const,
};

export interface FilterState {
    key: string;
    class: string;
}

export const FILTER_STATES: {
    SELECTED: FilterState;
    EXCLUDED: FilterState;
    UNDEFINED: FilterState;
    [key: string]: FilterState;
} = {
    SELECTED: { key: 'SELECTED', class: 'selected' },
    EXCLUDED: { key: 'EXCLUDED', class: 'excluded' },
    UNDEFINED: { key: 'UNDEFINED', class: 'undefined' },
};

export { DEFAULT_FILTER_STATE };

/**
 * Robust check if one state equals the other. It does not care whether it's the state key or the state value object.
 */
export function isFilterState(a: FilterState | string, b: FilterState | string): boolean {
    const states = Object.keys(FILTER_STATES);

    const aKey = typeof a == 'string' && states.includes(a) ? a : states.find(key => FILTER_STATES[key] === a);
    const bKey = typeof b == 'string' && states.includes(b) ? b : states.find(key => FILTER_STATES[key] === b);

    return aKey === bKey;
}

export const fuzzySearchCategories = Object.freeze({
    characters: 'characters',
    worldInfo: 'worldInfo',
    tags: 'tags',
});

/**
 * Helper class for filtering data.
 */
export class FilterHelper {
    onDataChanged: () => void;
    scoreCache: Map<FilterType, Map<string | number, number>>;
    fuzzySearchCaches: Record<string, { resultMap: Map<string, any> }>;

    constructor(onDataChanged: () => void) {
        this.onDataChanged = onDataChanged;
        this.scoreCache = new Map();
        this.fuzzySearchCaches = {
            [fuzzySearchCategories.worldInfo]: { resultMap: new Map() },
        };
    }

    /**
     * Checks if the filter data has any values.
     */
    hasAnyFilter(): boolean {
        function checkRecursive(obj: unknown): boolean {
            if (typeof obj === 'string' && obj.length > 0 && obj !== 'UNDEFINED') {
                return true;
            } else if (typeof obj === 'boolean' && obj) {
                return true;
            } else if (Array.isArray(obj) && obj.length > 0) {
                return true;
            } else if (typeof obj === 'object' && obj !== null && Object.keys(obj).length > 0) {
                for (const key in obj) {
                    if (checkRecursive((obj as AnyRecord)[key])) {
                        return true;
                    }
                }
            }
            return false;
        }

        return checkRecursive(this.filterData);
    }

    filterFunctions: Record<string, (data: any[]) => any[]> = {
        [FILTER_TYPES.SEARCH]: this.searchFilter.bind(this),
        [FILTER_TYPES.FAV]: this.favFilter.bind(this),
        [FILTER_TYPES.TAG]: this.tagFilter.bind(this),
        [FILTER_TYPES.WORLD_INFO_SEARCH]: this.wiSearchFilter.bind(this),
    };

    filterData: Record<string, any> = {
        [FILTER_TYPES.SEARCH]: '',
        [FILTER_TYPES.FAV]: false,
        [FILTER_TYPES.TAG]: { excluded: [] as string[], selected: [] as string[] },
        [FILTER_TYPES.WORLD_INFO_SEARCH]: '',
    };

    /**
     * Applies a fuzzy search filter to the World Info data.
     */
    wiSearchFilter(data: any[]): any[] {
        const term = this.filterData[FILTER_TYPES.WORLD_INFO_SEARCH];

        if (!term) {
            return data;
        }

        const fuzzySearchResults: AnyRecord[] = getCharacterTagsShellContext()?.fuzzySearchWorldInfo?.(data, term, this.fuzzySearchCaches) ?? [];
        this.cacheScores(FILTER_TYPES.WORLD_INFO_SEARCH, new Map(fuzzySearchResults.map(i => [i.item?.uid, i.score])));

        const filteredData = data.filter(entity => fuzzySearchResults.find(x => x.item === entity));
        return filteredData;
    }

    /**
     * Checks if the given entity is tagged with the given tag ID.
     */
    isElementTagged(entity: AnyRecord, tagId: string): boolean {
        const isCharacter = entity.type === 'character';
        const lookupValue = isCharacter ? entity.item.avatar : String(entity.id);
        const isTagged = Array.isArray(tag_map[lookupValue]) && tag_map[lookupValue].includes(tagId);

        return isTagged;
    }

    /**
     * Applies a tag filter to the data.
     */
    tagFilter(data: any[]): any[] {
        const TAG_LOGIC_AND = true; // switch to false to use OR logic for combining tags
        const { selected, excluded }: { selected: string[]; excluded: string[] } = this.filterData[FILTER_TYPES.TAG];

        if (!selected.length && !excluded.length) {
            return data;
        }

        const getIsTagged = (entity: AnyRecord) => {
            const isTag = entity.type === 'tag';
            const tagFlags = selected.map(tagId => this.isElementTagged(entity, tagId));
            const trueFlags = tagFlags.filter(x => x);
            const isTagged = TAG_LOGIC_AND ? tagFlags.length === trueFlags.length : trueFlags.length > 0;

            const excludedTagFlags = excluded.map(tagId => this.isElementTagged(entity, tagId));
            const isExcluded = excludedTagFlags.includes(true);

            if (isTag) {
                return true;
            } else if (isExcluded) {
                return false;
            } else if (selected.length > 0 && !isTagged) {
                return false;
            } else {
                return true;
            }
        };

        return data.filter(entity => getIsTagged(entity));
    }

    /**
     * Applies a favorite filter to the data.
     */
    favFilter(data: any[]): any[] {
        const state = this.filterData[FILTER_TYPES.FAV];
        const isFav = (entity: AnyRecord) => entity.item.fav || entity.item.fav == 'true';

        return this.filterDataByState(data, state, isFav, { includeFolders: true });
    }

    /**
     * Filters an array of entities based on a tri-state filter value.
     */
    filterDataByState(
        data: any[],
        state: FilterState | string,
        filterFunc: (entity: AnyRecord) => unknown,
        { includeFolders = false }: { includeFolders?: boolean } = {},
    ): any[] {
        if (isFilterState(state, FILTER_STATES.SELECTED)) {
            return data.filter(entity => filterFunc(entity) || (includeFolders && entity.type == 'tag'));
        }
        if (isFilterState(state, FILTER_STATES.EXCLUDED)) {
            return data.filter(entity => !filterFunc(entity) || (includeFolders && entity.type == 'tag'));
        }

        return data;
    }

    /**
     * Applies a search filter to the data.
     */
    searchFilter(data: any[]): any[] {
        if (!this.filterData[FILTER_TYPES.SEARCH]) {
            return data;
        }

        const searchValue = this.filterData[FILTER_TYPES.SEARCH];

        function getIsValidSearch(entity: AnyRecord) {
            return includesIgnoreCaseAndAccents(entity.item?.name, searchValue);
        }

        return data.filter(entity => getIsValidSearch(entity));
    }

    /**
     * Sets the filter data for the given filter type.
     */
    setFilterData(filterType: string, data: any, suppressDataChanged = false) {
        const oldData = this.filterData[filterType];
        this.filterData[filterType] = data;

        // only trigger a data change if the data actually changed
        if (JSON.stringify(oldData) !== JSON.stringify(data) && !suppressDataChanged) {
            this.onDataChanged();
        }
    }

    /**
     * Gets the filter data for the given filter type.
     */
    getFilterData(filterType: FilterType) {
        return this.filterData[filterType];
    }

    /**
     * Applies all filters to the given data.
     */
    applyFilters(
        data: any[],
        {
            clearScoreCache = true,
            tempOverrides = {},
            clearFuzzySearchCaches = true,
        }: {
            clearScoreCache?: boolean;
            tempOverrides?: Partial<Record<FilterType, any>>;
            clearFuzzySearchCaches?: boolean;
        } = {},
    ): any[] {
        if (clearScoreCache) this.clearScoreCache();

        if (clearFuzzySearchCaches) this.clearFuzzySearchCaches();

        // Save original filter states
        const originalStates: Record<string, any> = {};
        for (const key in tempOverrides) {
            originalStates[key] = this.filterData[key];
            this.filterData[key] = tempOverrides[key as FilterType];
        }

        try {
            const result = Object.values(this.filterFunctions)
                .reduce((currentData, fn) => fn(currentData), data);

            // Restore original filter states
            for (const key in originalStates) {
                this.filterData[key] = originalStates[key];
            }

            return result;
        } catch (error) {
            // Restore original filter states in case of an error
            for (const key in originalStates) {
                this.filterData[key] = originalStates[key];
            }
            throw error;
        }
    }

    /**
     * Cache scores for a specific filter type.
     */
    cacheScores(type: FilterType, results: Map<string | number, number>) {
        const typeScores = this.scoreCache.get(type) || new Map<string | number, number>();
        for (const [uid, score] of results) {
            typeScores.set(uid, score);
        }
        this.scoreCache.set(type, typeScores);
        console.debug('search scores cached', type, typeScores);
    }

    /**
     * Get the cached score for an item by type and its identifier.
     */
    getScore(type: FilterType, uid: string | number): number | undefined {
        return this.scoreCache.get(type)?.get(uid) ?? undefined;
    }

    /**
     * Clear the score cache for a specific type, or completely if no type is specified.
     */
    clearScoreCache(type?: FilterType) {
        if (type) {
            this.scoreCache.set(type, new Map());
        } else {
            this.scoreCache = new Map();
        }
    }

    /**
     * Clears fuzzy search caches.
     */
    clearFuzzySearchCaches() {
        for (const cache of Object.values(this.fuzzySearchCaches)) {
            cache.resultMap.clear();
        }
    }
}

export let entitiesFilter: FilterHelper;

export function initializeEntitiesFilter(onDataChanged: () => void): FilterHelper {
    return entitiesFilter ??= new FilterHelper(onDataChanged);
}
