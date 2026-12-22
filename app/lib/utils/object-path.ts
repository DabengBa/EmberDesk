export type ObjectPathInput = string | readonly (string | number)[];

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ARRAY_INDEX_PATTERN = /^(?:0|[1-9]\d*)$/;

function isObjectLike(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function toPathSegments(path: ObjectPathInput): string[] {
    if (Array.isArray(path)) {
        return path.map(segment => String(segment));
    }
    if (typeof path !== 'string' || path.length === 0) {
        return [];
    }

    const segments: string[] = [];
    if (path.charCodeAt(0) === 46) {
        segments.push('');
    }
    const pattern = /[^.[\]]+|\[(?:([^"'[\]]+)|(["'])((?:\\.|(?!\2)[^\\])*)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(path)) !== null) {
        if (match.index === pattern.lastIndex) {
            pattern.lastIndex++;
        }
        if (match[3] !== undefined) {
            segments.push(match[3].replace(/\\(\\)?/g, '$1'));
        } else if (match[1] !== undefined) {
            segments.push(match[1]);
        } else {
            segments.push(match[0]);
        }
    }
    return segments;
}

export function getPath(object: unknown, path: ObjectPathInput, defaultValue?: unknown): unknown {
    if (object == null) {
        return defaultValue;
    }
    const segments = toPathSegments(path);
    if (segments.length === 0) {
        return defaultValue;
    }

    let current: unknown = object;
    for (const segment of segments) {
        if (UNSAFE_KEYS.has(segment) || current == null || (typeof current !== 'object' && typeof current !== 'function')) {
            return defaultValue;
        }
        current = (current as Record<string, unknown>)[segment];
    }
    return current === undefined ? defaultValue : current;
}

export function setPath<T>(object: T, path: ObjectPathInput, value: unknown): T {
    if (!isObjectLike(object)) {
        return object;
    }
    const segments = toPathSegments(path);
    if (segments.length === 0) {
        return object;
    }
    if (segments.some(segment => UNSAFE_KEYS.has(segment))) {
        return object;
    }

    let current: Record<string, unknown> = object;
    for (let i = 0; i < segments.length - 1; i++) {
        const segment = segments[i];
        const next = current[segment];
        if (!isObjectLike(next)) {
            current[segment] = ARRAY_INDEX_PATTERN.test(segments[i + 1]) ? [] : {};
        }
        current = current[segment] as Record<string, unknown>;
    }
    current[segments[segments.length - 1]] = value;
    return object;
}
