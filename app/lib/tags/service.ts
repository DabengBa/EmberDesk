import { createAssignmentOperations } from './service-assignment.ts';
import { createFilterOperations } from './service-filter.ts';
import { createTagLifecycleOperations } from './service-lifecycle.ts';
import { createTagSortOperations } from './service-sort.ts';
import { restoreTagsWithWarnings } from './service-restore.ts';
import type { Tag, TagMap } from './core.ts';

export interface CharacterTagsServiceDeps {
    getTags: () => Tag[];
    getMap: () => TagMap;
    getCharacters: () => any[];
    equalNames: (a: string, b: string) => boolean;
    newTag: (name: string) => Tag;
    changed: (messageTagsChanged?: boolean) => void;
}

/**
 * Model operations over the host's live tag settings. The host retains ownership
 * of settings loading, persistence and presentation.
 */
export function createCharacterTagsService({ getTags, getMap, getCharacters, equalNames, newTag, changed }: CharacterTagsServiceDeps) {
    let draft: string[] = [];
    const find = (name: string): Tag | undefined => getTags().find(tag => equalNames(tag.name, name));
    const validKeys = (keys: string[]): string[] => [...new Set(keys)].filter(key => getCharacters().some(character => character.avatar === key));
    const hasTag = (id: string | null | undefined): boolean => Boolean(id) && getTags().some(tag => tag.id === id);
    const notify = changed;
    const restoreDeps = { getTags, getMap, getCharacters, find, notify };
    const assignment = createAssignmentOperations({ getMap, validKeys, hasTag, notify });
    const filtering = createFilterOperations({ getTags, getMap, validKeys });
    const lifecycle = createTagLifecycleOperations({ getTags, getMap, getCharacters, equalNames, hasTag, find, newTag, notify });
    const sorting = createTagSortOperations({ getMap });

    const getDraft = (): string[] => [...draft];
    const setDraft = (ids: string[]): void => { draft = [...new Set(ids)].filter(hasTag); };
    const restore = (data: any, overwrite = false) => restoreTagsWithWarnings(restoreDeps, data, overwrite);

    return { find, ...assignment, ...filtering, ...lifecycle, ...sorting, getDraft, setDraft, restore, notify };
}
