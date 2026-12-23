import type { FuseResult } from 'fuse.js';
import { Fuse } from '../shared-libs.ts';
import { fuzzySearchCategories } from '../characters/workspace-characters.ts';

export interface FuzzySearchKey<T = any> {
    name: string;
    weight: number;
    getFn?: (obj: T) => string;
}

export type FuzzySearchCacheMap = Record<string, { resultMap: Map<string, FuseResult<any>[]> }>;

/**
 * Common function to perform fuzzy search with optional caching
 */
export function performFuzzySearch<T>(
    type: string,
    data: T[],
    keys: FuzzySearchKey<T>[],
    searchValue: string,
    fuzzySearchCaches: FuzzySearchCacheMap | null = null,
): FuseResult<T>[] {
    // Check cache if provided
    if (fuzzySearchCaches) {
        const cache = fuzzySearchCaches[type];
        if (cache?.resultMap.has(searchValue)) {
            return cache.resultMap.get(searchValue) as FuseResult<T>[];
        }
    }

    const fuse = new Fuse(data, {
        keys: keys,
        includeScore: true,
        ignoreLocation: true,
        useExtendedSearch: true,
        threshold: 0.2,
    });

    const results = fuse.search(searchValue);

    // Store in cache if provided
    if (fuzzySearchCaches) {
        fuzzySearchCaches[type]?.resultMap.set(searchValue, results);
    }
    return results;
}

/**
 * Fuzzy search world info entries by a search term
 */
export function fuzzySearchWorldInfo<T = any>(
    data: T[],
    searchValue: string,
    fuzzySearchCaches: FuzzySearchCacheMap | null = null,
): FuseResult<T>[] {
    const keys: FuzzySearchKey<T>[] = [
        { name: 'key', weight: 20 },
        { name: 'group', weight: 15 },
        { name: 'comment', weight: 10 },
        { name: 'keysecondary', weight: 10 },
        { name: 'content', weight: 3 },
        { name: 'uid', weight: 1 },
        { name: 'automationId', weight: 1 },
    ];

    return performFuzzySearch(fuzzySearchCategories.worldInfo, data, keys, searchValue, fuzzySearchCaches);
}
