import { createAssignmentOperations } from './character-tags-service-assignment.js';
import { createFilterOperations } from './character-tags-service-filter.js';
import { createTagLifecycleOperations } from './character-tags-service-lifecycle.js';
import { createTagSortOperations } from './character-tags-service-sort.js';
import { restoreTagsWithWarnings } from './character-tags-service-restore.js';

/**
 * Model operations over the host's live tag settings. The host retains ownership
 * of settings loading, persistence and presentation.
 * @param {object} deps
 * @param {() => any[]} deps.getTags
 * @param {() => Record<string, string[]>} deps.getMap
 * @param {() => any[]} deps.getCharacters
 * @param {(a: string, b: string) => boolean} deps.equalNames
 * @param {(name: string) => any} deps.newTag
 * @param {(messageTagsChanged: boolean) => void} deps.changed
 */
export function createCharacterTagsService({ getTags, getMap, getCharacters, equalNames, newTag, changed }) {
    let draft = [];
    const find = name => getTags().find(tag => equalNames(tag.name, name));
    const validKeys = keys => [...new Set(keys)].filter(key => getCharacters().some(character => character.avatar === key));
    const hasTag = id => getTags().some(tag => tag.id === id);
    const notify = changed;
    const restoreDeps = { getTags, getMap, getCharacters, find, notify };
    const assignment = createAssignmentOperations({ getMap, validKeys, hasTag, notify });
    const filtering = createFilterOperations({ getTags, getMap, validKeys });
    const lifecycle = createTagLifecycleOperations({ getTags, getMap, getCharacters, equalNames, hasTag, find, newTag, notify });
    const sorting = createTagSortOperations({ getMap });

    const getDraft = () => [...draft];
    const setDraft = ids => { draft = [...new Set(ids)].filter(hasTag); };
    const restore = (data, overwrite = false) => restoreTagsWithWarnings(restoreDeps, data, overwrite);

    return { find, ...assignment, ...filtering, ...lifecycle, ...sorting, getDraft, setDraft, restore, notify };
}
