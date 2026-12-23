import type { TagMap } from './core.ts';

export interface AssignmentOperationsDeps {
    getMap: () => TagMap;
    validKeys: (keys: string[]) => string[];
    hasTag: (id: string | null | undefined) => boolean;
    notify: (messageTagsChanged?: boolean) => void;
}

/** Returns unique keys that already exist in the map or match a live avatar. */
function getAssignableKeys(keys: string[], { getMap, validKeys }: Pick<AssignmentOperationsDeps, 'getMap' | 'validKeys'>): string[] {
    return [...new Set(keys)].filter(key => Boolean(key) && (Object.hasOwn(getMap(), key) || validKeys([key]).length > 0));
}

export function createAssignmentOperations({ getMap, validKeys, hasTag, notify }: AssignmentOperationsDeps) {
    function assign(keys: string[], ids: string[], allowMapKeys = false): boolean {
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

    function remove(keys: string[], ids: string[], allowMapKeys = false): boolean {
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

    function reset(keys: string[]): boolean {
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
