import type { JsonObject } from './character-text-replace-service-types.ts';

export function getAtPath(object: unknown, path: string[]): unknown {
    let current: unknown = object;
    for (const key of path) {
        if (current == null || typeof current !== 'object') {
            return undefined;
        }
        current = (current as JsonObject)[key];
    }
    return current;
}

export function setAtPath(object: JsonObject, path: string[], value: unknown) {
    let current: JsonObject = object;
    for (let index = 0; index < path.length - 1; index++) {
        const next = current[path[index]];
        if (next == null || typeof next !== 'object') {
            return false;
        }
        current = next as JsonObject;
    }
    current[path[path.length - 1]] = value;
    return true;
}

export function dedupeStrings(values: unknown[]) {
    const seen = new Set();
    return values.filter(value => {
        const key = String(value);
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}
