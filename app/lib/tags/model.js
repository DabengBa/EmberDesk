import toastr from '../../compat/workspace-notifications.js';
import { escapeHtml } from '../utils/index.ts';
import { FILTER_TYPES } from '../characters/filters.js';
import { requireCharacterTagsShellContext } from './shell-context.js';
import { tag_map, TAG_FOLDER_DEFAULT_TYPE, characterTagsService, compareTagsForSort } from './core.js';
import { resolveTagListElements, printTagList } from './render.js';

export function filterByTagState(entities, { globalDisplayFilters = false, subForEntity = undefined, filterHidden = true } = {}) {
    return characterTagsService.filterEntities(entities, requireCharacterTagsShellContext().state.entitiesFilter.getFilterData(FILTER_TYPES.TAG), {
        globalDisplayFilters, subForEntity, filterHidden,
        search: requireCharacterTagsShellContext().state.entitiesFilter.getFilterData(FILTER_TYPES.SEARCH),
        isTagged: (entity, id) => requireCharacterTagsShellContext().state.entitiesFilter.isElementTagged(entity, id),
    });
}

export function isBogusFolder(tag) {
    return tag?.folder_type !== undefined && tag.folder_type !== TAG_FOLDER_DEFAULT_TYPE;
}

export function renameTagKey(oldKey, newKey) {
    characterTagsService.renameKey(oldKey, newKey);
}

export function getDraftTagIds() {
    if (requireCharacterTagsShellContext().state.menu_type === 'create') return characterTagsService.getDraft();
    const key = getTagKey();
    return key ? [...(tag_map[key] || [])] : [];
}

export function assignTagIdsToAvatar(avatar, ids) {
    characterTagsService.replace(avatar, ids);
}

export function deleteTagKey(avatar) {
    characterTagsService.deleteKey(avatar);
}

export function getTagsList(key, sort = true) {
    if (key === null || key === undefined) {
        return [];
    }

    const list = characterTagsService.list(key);
    if (sort) list.sort(compareTagsForSort);
    return list;
}

export function getTagKey() {
    if (requireCharacterTagsShellContext().state.this_chid !== undefined && requireCharacterTagsShellContext().state.menu_type === 'character_edit') {
        return requireCharacterTagsShellContext().state.characters[requireCharacterTagsShellContext().state.this_chid].avatar;
    }

    return null;
}

export function getTagKeyForEntity(entityOrKey) {
    let x = entityOrKey;

    if (typeof x === 'object' && x !== null && 'id' in x) {
        x = x.id;
    }

    let character;
    if (!character && requireCharacterTagsShellContext().state.characters.indexOf(x) >= 0) character = x;
    if (!character && !isNaN(parseInt(entityOrKey))) character = requireCharacterTagsShellContext().state.characters[x];
    if (!character) character = requireCharacterTagsShellContext().state.characters.find(y => y.avatar === x);

    if (character) {
        return character.avatar;
    }

    if (x in tag_map) {
        return x;
    }

    return undefined;
}

export function getTagKeyForEntityElement(element) {
    let elements = resolveTagListElements(element);
    while (elements.length) {
        const parents = [...new Set(elements.map(node => node.parentNode ?? node.parentElement).filter(parent => parent && parent.nodeType !== 11))];
        if (!parents.length) break;
        const chid = elements[0].getAttribute?.('data-chid');
        if (chid) {
            return getTagKeyForEntity(chid);
        }
        elements = parents;
    }

    return undefined;
}

export function searchCharByName(charName, { suppressLogging = false } = {}) {
    const entity = charName
        ? requireCharacterTagsShellContext().findChar?.({ name: charName })
        : requireCharacterTagsShellContext().state.characters[requireCharacterTagsShellContext().state.this_chid];
    const key = getTagKeyForEntity(entity);
    if (!key) {
        if (!suppressLogging) toastr.warning(`Character ${charName} not found.`);
        return null;
    }
    return key;
}

export function addTagsToEntity(tag, entityId, { tagListSelector = null, tagListOptions = {} } = {}) {
    const tags = Array.isArray(tag) ? tag : [tag];
    const entityIds = Array.isArray(entityId) ? entityId : [entityId];

    const keys = entityIds.map(id => id == null ? getTagKey() : getTagKeyForEntity(id)).filter(Boolean);
    const result = characterTagsService.assign(keys, tags.map(item => item.id), true);

    tagListOptions.addTag = tags;

    if (tagListSelector) printTagList(tagListSelector, tagListOptions);

    return result;
}

export function removeTagFromEntity(tag, entityId, { tagListSelector = null, tagElement = null } = {}) {
    const ids = Array.isArray(entityId) ? entityId : [entityId];
    const keys = ids.map(id => id == null ? getTagKey() : getTagKeyForEntity(id)).filter(Boolean);
    const result = characterTagsService.remove(keys, [tag.id], true);

    if (tagListSelector) {
        for (const container of resolveTagListElements(tagListSelector)) {
            for (const node of container.querySelectorAll('.tag')) {
                if (node.getAttribute('id') === String(tag.id)) node.remove();
            }
        }
    }
    if (tagElement) tagElement.remove();

    return result;
}

function removeTagFromMap(tagId, characterId = null) {
    const key = characterId !== null && characterId !== undefined ? getTagKeyForEntity(characterId) : getTagKey();
    return key ? characterTagsService.remove([key], [tagId], true) : false;
}

export { removeTagFromMap };

export function getExistingTags(newTags) {
    let existingTags = [];
    for (let tagName of newTags) {
        let foundTag = getTag(tagName);
        if (foundTag) {
            existingTags.push(foundTag);
        }
    }
    return existingTags;
}

export function getTag(tagName, { createNew = false } = {}) {
    let tag = characterTagsService.find(tagName);
    if (!tag && createNew) {
        tag = createNewTag(tagName);
    }
    return tag;
}

function createNewTag(tagName) {
    const existing = getTag(tagName);
    if (existing) {
        toastr.warning(`Cannot create new tag. A tag with the name already exists:<br />${escapeHtml(existing.name)}`, 'Creating Tag', { escapeHtml: false });
        return existing;
    }

    const tag = characterTagsService.create(tagName);
    console.debug('Created new tag', tag.name, 'with id', tag.id);
    return tag;
}
