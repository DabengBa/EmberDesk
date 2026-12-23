import type { Tag, TagMap } from './core.ts';

export interface FilterOperationsDeps {
    getTags: () => Tag[];
    getMap: () => TagMap;
    validKeys: (keys: string[]) => string[];
}

export interface TagFilterData {
    selected: string[];
    excluded: string[];
}

export interface FilterEntitiesOptions {
    globalDisplayFilters?: boolean;
    subForEntity?: any;
    filterHidden?: boolean;
    search?: any;
    isTagged: (entity: any, id: string) => boolean;
}

export function createFilterOperations({ getTags, getMap, validKeys }: FilterOperationsDeps) {
    function mutual(keys: string[]): Tag[] {
        const resolvedKeys = validKeys(keys);
        if (!resolvedKeys.length) return [];
        return getTags().filter(tag => resolvedKeys.every(key => (getMap()[key] || []).includes(tag.id)));
    }

    function list(key: string): Tag[] {
        return (getMap()[key] || []).map(id => getTags().find(tag => tag.id === id)).filter((tag): tag is Tag => Boolean(tag));
    }

    function filterState(data: Partial<TagFilterData>, id: string, state: string): TagFilterData {
        const selected = (data.selected || []).filter(value => String(value) !== String(id));
        const excluded = (data.excluded || []).filter(value => String(value) !== String(id));
        if (state === 'SELECTED') selected.push(id);
        if (state === 'EXCLUDED') excluded.push(id);
        return { selected, excluded };
    }

    function filterEntities(
        entities: any[],
        data: TagFilterData,
        { globalDisplayFilters = false, subForEntity, filterHidden = true, search, isTagged }: FilterEntitiesOptions,
    ): any[] {
        entities = entities.filter(entity => entity.type !== 'tag' || (!data.selected.includes(entity.id) && !data.excluded.includes(entity.id)));
        if (globalDisplayFilters) {
            const closed = entities.filter(entity => entity.type === 'tag' && entity.item.folder_type === 'CLOSED');
            entities = entities.filter(entity => {
                if (filterHidden && entity.type !== 'tag' && closed.some(folder => isTagged(entity, folder.id) && !data.selected.includes(folder.id))) return false;
                return entity.type !== 'tag' || entity.entities.length > 0 || search;
            });
        }
        if (subForEntity?.type === 'tag') {
            const tag = subForEntity.item;
            const closed = entities.filter(entity => entity.type === 'tag' && entity.item.folder_type === 'CLOSED');
            entities = entities.filter(entity => entity.type !== 'tag' && isTagged(entity, tag.id)
                && !(filterHidden && tag.folder_type !== 'CLOSED' && closed.some(folder => isTagged(entity, folder.id) && !data.selected.includes(folder.id))));
        }
        return entities;
    }

    return { mutual, list, filterState, filterEntities };
}
