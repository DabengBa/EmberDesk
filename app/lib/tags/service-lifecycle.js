export function createTagLifecycleOperations({ getTags, getMap, getCharacters, equalNames, hasTag, find, newTag, notify }) {
    function create(name) {
        const existing = find(name);
        if (existing) return existing;
        const tag = newTag(name);
        getTags().push(tag);
        notify(false);
        return tag;
    }

    function rename(id, name) {
        const tag = getTags().find(item => item.id === id);
        name = name.trim();
        if (!tag || !name || getTags().some(item => item !== tag && equalNames(item.name, name))) return false;
        if (tag.name !== name) { tag.name = name; notify(); }
        return true;
    }

    function setProperty(id, field, value) {
        const tag = getTags().find(item => item.id === id);
        if (!tag || tag[field] === value) return false;
        tag[field] = value;
        notify(false);
        return true;
    }

    function deleteTag(id, mergeId = null) {
        const index = getTags().findIndex(tag => tag.id === id);
        if (index < 0) return false;
        if (mergeId === id || !hasTag(mergeId)) mergeId = null;
        for (const key of Object.keys(getMap())) {
            const ids = getMap()[key];
            if (Array.isArray(ids) && ids.includes(id)) {
                getMap()[key] = [...new Set(ids.flatMap(value => value === id ? (mergeId ? [mergeId] : []) : [value]))];
            }
        }
        getTags().splice(index, 1);
        notify();
        return true;
    }

    function copyKey(oldKey, newKey) {
        getMap()[newKey] = [...new Set([...(getMap()[newKey] || []), ...(getMap()[oldKey] || [])])];
        notify();
    }

    function renameKey(oldKey, newKey) {
        if (oldKey === newKey) return;
        getMap()[newKey] = getMap()[oldKey] || [];
        delete getMap()[oldKey];
        notify();
    }

    function replace(key, ids) {
        if (!key) return;
        getMap()[key] = [...new Set(ids)].filter(hasTag);
        notify();
    }

    function deleteKey(key) {
        if (Object.hasOwn(getMap(), key)) {
            delete getMap()[key];
            notify();
        }
    }

    function reorder(ids) {
        ids.forEach((id, index) => { const tag = getTags().find(item => item.id === id); if (tag) tag.sort_order = index; });
        notify(false);
    }

    function prune() {
        const assigned = new Set(Object.values(getMap()).flat());
        const avatars = new Set(getCharacters().map(character => String(character.avatar)));
        for (let i = getTags().length - 1; i >= 0; i--) if (!assigned.has(getTags()[i].id)) getTags().splice(i, 1);
        for (const key of Object.keys(getMap())) if (!avatars.has(key)) delete getMap()[key];
        notify();
    }

    return { create, rename, setProperty, deleteTag, copyKey, renameKey, replace, deleteKey, reorder, prune };
}
