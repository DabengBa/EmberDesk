import toastr from '../notifications.ts';
import { escapeHtml } from '../utils/index.ts';
import { FILTER_TYPES } from '../characters/filters.ts';
import { requireCharacterTagsShellContext } from './shell-context.ts';
import { tag_map, TAG_FOLDER_DEFAULT_TYPE, characterTagsService, compareTagsForSort, type Tag } from './core.ts';
import { resolveTagListElements, printTagList } from './render.ts';

export function filterByTagState(
    entities: any[],
    { globalDisplayFilters = false, subForEntity = undefined, filterHidden = true }: {
        globalDisplayFilters?: boolean;
        subForEntity?: any;
        filterHidden?: boolean;
    } = {},
): any[] {
    return characterTagsService.filterEntities(entities, requireCharacterTagsShellContext().state.entitiesFilter.getFilterData(FILTER_TYPES.TAG), {
        globalDisplayFilters, subForEntity, filterHidden,
        search: requireCharacterTagsShellContext().state.entitiesFilter.getFilterData(FILTER_TYPES.SEARCH),
        isTagged: (entity: any, id: string) => requireCharacterTagsShellContext().state.entitiesFilter.isElementTagged(entity, id),
    });
}

export function isBogusFolder(tag: { folder_type?: string } | null | undefined): boolean {
    return tag?.folder_type !== undefined && tag.folder_type !== TAG_FOLDER_DEFAULT_TYPE;
}

export function renameTagKey(oldKey: string, newKey: string): void {
    characterTagsService.renameKey(oldKey, newKey);
}

export function getDraftTagIds(): string[] {
    if (requireCharacterTagsShellContext().state.menu_type === 'create') return characterTagsService.getDraft();
    const key = getTagKey();
    return key ? [...(tag_map[key] || [])] : [];
}

export function assignTagIdsToAvatar(avatar: string, ids: string[]): void {
    characterTagsService.replace(avatar, ids);
}

export function deleteTagKey(avatar: string): void {
    characterTagsService.deleteKey(avatar);
}

export function getTagsList(key: string | null | undefined, sort = true): Tag[] {
    if (key === null || key === undefined) {
        return [];
    }

    const list = characterTagsService.list(key);
    if (sort) list.sort(compareTagsForSort);
    return list;
}

export function getTagKey(): string | null {
    const state = requireCharacterTagsShellContext().state;
    if (state.this_chid != null && state.this_chid !== '' && state.menu_type === 'character_edit') {
        return state.characters[Number(state.this_chid)]?.avatar ?? null;
    }

    return null;
}

export function getTagKeyForEntity(entityOrKey: any): string | undefined {
    let x = entityOrKey;

    if (typeof x === 'object' && x !== null && 'id' in x) {
        x = x.id;
    }

    const characters = requireCharacterTagsShellContext().state.characters;
    let character: any;
    if (!character && characters.indexOf(x) >= 0) character = x;
    if (!character && !isNaN(parseInt(entityOrKey))) character = characters[x];
    if (!character) character = characters.find((y: any) => y.avatar === x);

    if (character) {
        return character.avatar;
    }

    if (x in tag_map) {
        return x;
    }

    return undefined;
}

export function getTagKeyForEntityElement(element: any): string | undefined {
    let elements = resolveTagListElements(element);
    while (elements.length) {
        const parents = [...new Set(elements.map((node: any) => node.parentNode ?? node.parentElement).filter((parent: any) => parent && parent.nodeType !== 11))];
        if (!parents.length) break;
        const chid = elements[0].getAttribute?.('data-chid');
        if (chid) {
            return getTagKeyForEntity(chid);
        }
        elements = parents;
    }

    return undefined;
}

export function searchCharByName(charName?: string, { suppressLogging = false }: { suppressLogging?: boolean } = {}): string | null {
    const ctx = requireCharacterTagsShellContext();
    const entity = charName
        ? ctx.findChar?.({ name: charName })
        : (ctx.state.this_chid != null && ctx.state.this_chid !== '' ? ctx.state.characters[Number(ctx.state.this_chid)] : undefined);
    const key = getTagKeyForEntity(entity);
    if (!key) {
        if (!suppressLogging) toastr.warning(`Character ${charName} not found.`);
        return null;
    }
    return key;
}

export function addTagsToEntity(
    tag: Tag | Tag[],
    entityId: any,
    { tagListSelector = null, tagListOptions = {} }: { tagListSelector?: any; tagListOptions?: Record<string, any> } = {},
): boolean {
    const tags = Array.isArray(tag) ? tag : [tag];
    const entityIds = Array.isArray(entityId) ? entityId : [entityId];

    const keys = entityIds.map(id => id == null ? getTagKey() : getTagKeyForEntity(id)).filter(Boolean) as string[];
    const result = characterTagsService.assign(keys, tags.map(item => item.id), true);

    tagListOptions.addTag = tags;

    if (tagListSelector) printTagList(tagListSelector, tagListOptions);

    return result;
}

export function removeTagFromEntity(
    tag: Tag,
    entityId: any,
    { tagListSelector = null, tagElement = null }: { tagListSelector?: any; tagElement?: Element | null } = {},
): boolean {
    const ids = Array.isArray(entityId) ? entityId : [entityId];
    const keys = ids.map(id => id == null ? getTagKey() : getTagKeyForEntity(id)).filter(Boolean) as string[];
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

function removeTagFromMap(tagId: string, characterId: any = null): boolean {
    const key = characterId !== null && characterId !== undefined ? getTagKeyForEntity(characterId) : getTagKey();
    return key ? characterTagsService.remove([key], [tagId], true) : false;
}

export { removeTagFromMap };

export function getExistingTags(newTags: string[]): Tag[] {
    const existingTags: Tag[] = [];
    for (const tagName of newTags) {
        const foundTag = getTag(tagName);
        if (foundTag) {
            existingTags.push(foundTag);
        }
    }
    return existingTags;
}

export function getTag(tagName: string, options: { createNew: true }): Tag;
export function getTag(tagName: string, options?: { createNew?: boolean }): Tag | undefined;
export function getTag(tagName: string, { createNew = false }: { createNew?: boolean } = {}): Tag | undefined {
    let tag = characterTagsService.find(tagName);
    if (!tag && createNew) {
        tag = createNewTag(tagName);
    }
    return tag;
}

function createNewTag(tagName: string): Tag {
    const existing = getTag(tagName);
    if (existing) {
        toastr.warning(`Cannot create new tag. A tag with the name already exists:<br />${escapeHtml(existing.name)}`, 'Creating Tag', { escapeHtml: false });
        return existing;
    }

    const tag = characterTagsService.create(tagName);
    console.debug('Created new tag', tag.name, 'with id', tag.id);
    return tag;
}
