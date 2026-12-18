/**
 * Leaf-level pure utilities with zero module dependencies.
 * Safe to import from domain modules without pulling the utils graph.
 */

/**
 * cyrb53 (c) 2018 bryc (https://github.com/bryc/code/blob/master/jshash/experimental/cyrb53.js)
 * License: Public domain (or MIT if needed). Attribution appreciated.
 * A fast and simple 53-bit string hash function with decent collision resistance.
 */
export function getStringHash(str: string, seed = 0): number {
    if (typeof str !== 'string') {
        return 0;
    }

    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0, ch; i < str.length; i++) {
        ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }

    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * Sets a value in a nested object at the given dot-separated path.
 */
export function setValueByPath(obj: Record<string, any>, path: string, value: unknown): void {
    const keyParts = path.split('.');
    let currentObject: Record<string, any> = obj;

    for (let i = 0; i < keyParts.length - 1; i++) {
        const part = keyParts[i];

        if (!Object.hasOwn(currentObject, part)) {
            currentObject[part] = {};
        }

        currentObject = currentObject[part];
    }

    currentObject[keyParts[keyParts.length - 1]] = value;
}

/**
 * Deletes a value from a nested object at the given dot-separated path.
 */
export function deleteValueByPath(obj: Record<string, any>, path: string): void {
    const keyParts = path.split('.');
    let current: Record<string, any> | undefined = obj;
    for (let i = 0; i < keyParts.length - 1; i++) {
        if (!current || typeof current !== 'object') return;
        current = current[keyParts[i]];
    }
    if (current && typeof current === 'object') {
        delete current[keyParts[keyParts.length - 1]];
    }
}

/**
 * Generates a stable id for an option from its text/value.
 */
export function getOptionId(option: string | object): string {
    return String(getStringHash(option as string));
}

/**
 * Escapes a string for use in a regular expression.
 */
export function escapeRegex(str: string): string {
    return str.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
}

export function ensurePlainObject<T extends Record<string, any>>(obj: unknown): T {
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
        return {} as T;
    }
    return obj as T;
}

export function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

export function isOdd(num: number): boolean {
    return num % 2 !== 0;
}
