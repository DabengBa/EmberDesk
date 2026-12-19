export function createFilterOperations({ getTags, getMap, validKeys }) {
    function mutual(keys) {
        const resolvedKeys = validKeys(keys);
        if (!resolvedKeys.length) return [];
        return getTags().filter(tag => resolvedKeys.every(key => (getMap()[key] || []).includes(tag.id)));
    }

    function list(key) {
        return (getMap()[key] || []).map(id => getTags().find(tag => tag.id === id)).filter(Boolean);
    }

    function filterState(data, id, state) {
        const selected = (data.selected || []).filter(value => String(value) !== String(id));
        const excluded = (data.excluded || []).filter(value => String(value) !== String(id));
        if (state === 'SELECTED') selected.push(id);
        if (state === 'EXCLUDED') excluded.push(id);
        return { selected, excluded };
    }

    function filterEntities(entities, data, { globalDisplayFilters = false, subForEntity, filterHidden = true, search, isTagged }) {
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
