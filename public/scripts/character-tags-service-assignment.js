/** Returns unique keys that already exist in the map or match a live avatar. */
export function getAssignableKeys(keys, { getMap, validKeys }) {
    return [...new Set(keys)].filter(key => key && (Object.hasOwn(getMap(), key) || validKeys([key]).length));
}

export function createAssignmentOperations({ getMap, validKeys, hasTag, notify }) {
    function assign(keys, ids, allowMapKeys = false) {
        let dirty = false;
        const validIds = [...new Set(ids)].filter(hasTag);
        for (const key of allowMapKeys ? getAssignableKeys(keys, { getMap, validKeys }) : validKeys(keys)) {
            const current = getMap()[key] || [];
            const next = [...new Set([...current, ...validIds])];
            if (next.length !== current.length) {
                getMap()[key] = next;
                dirty = true;
            }
        }
        if (dirty) notify();
        return dirty;
    }

    function remove(keys, ids, allowMapKeys = false) {
        let dirty = false;
        for (const key of allowMapKeys ? getAssignableKeys(keys, { getMap, validKeys }) : validKeys(keys)) {
            const current = getMap()[key] || [];
            const next = current.filter(id => !ids.includes(id));
            if (next.length !== current.length) {
                getMap()[key] = next;
                dirty = true;
            }
        }
        if (dirty) notify();
        return dirty;
    }

    function reset(keys) {
        let dirty = false;
        for (const key of validKeys(keys)) {
            if ((getMap()[key] || []).length) {
                getMap()[key] = [];
                dirty = true;
            }
        }
        if (dirty) notify();
        return dirty;
    }

    return { assign, remove, reset };
}
