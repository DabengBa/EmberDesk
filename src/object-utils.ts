import { isDeepStrictEqual } from 'node:util';

export type PathInput = string | readonly (string | number)[];

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ARRAY_INDEX_PATTERN = /^(?:0|[1-9]\d*)$/;

const DEBURRED_SPECIAL_LETTERS: Record<string, string> = {
    '\u00df': 'ss',
    '\u00e6': 'ae',
    '\u00c6': 'AE',
    '\u0153': 'oe',
    '\u0152': 'OE',
    '\u00f8': 'o',
    '\u00d8': 'O',
    '\u0111': 'd',
    '\u0110': 'D',
    '\u0142': 'l',
    '\u0141': 'L',
    '\u00f0': 'd',
    '\u00d0': 'D',
    '\u00fe': 'th',
    '\u00de': 'TH',
    '\u0131': 'i',
    '\u0126': 'H',
    '\u0127': 'h',
    '\u0132': 'IJ',
    '\u0133': 'ij',
    '\u0138': 'k',
    '\u013f': 'L',
    '\u0140': 'l',
    '\u0149': 'n',
    '\u014a': 'N',
    '\u014b': 'n',
    '\u0166': 'T',
    '\u0167': 't',
    '\u017f': 's',
};

const SPECIAL_LETTER_REGEX = /[\u00df\u00e6\u00c6\u0153\u0152\u00f8\u00d8\u0111\u0110\u0142\u0141\u00f0\u00d0\u00fe\u00de\u0131\u0126\u0127\u0132\u0133\u0138\u013f\u0140\u0149\u014a\u014b\u0166\u0167\u017f]/g;
const COMBINING_DIACRITICAL_MARKS = /[\u0300-\u036f\ufe20-\ufe2f\u20d0-\u20ff]/g;

export function noop(): void {}

export function isObjectLike(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === null || proto === Object.prototype;
}

function toPathSegments(path: PathInput): string[] {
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

export function getPath(object: unknown, path: PathInput, defaultValue?: unknown): unknown {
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

export function hasPath(object: unknown, path: PathInput): boolean {
    if (object == null) {
        return false;
    }
    const segments = toPathSegments(path);
    if (segments.length === 0) {
        return false;
    }

    let current: unknown = object;
    for (const segment of segments) {
        if (UNSAFE_KEYS.has(segment) || current == null || (typeof current !== 'object' && typeof current !== 'function')) {
            return false;
        }
        if (!Object.hasOwn(current, segment)) {
            return false;
        }
        current = (current as Record<string, unknown>)[segment];
    }
    return true;
}

export function setPath<T>(object: T, path: PathInput, value: unknown): T {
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

export function unsetPath(object: unknown, path: PathInput): boolean {
    if (!isObjectLike(object)) {
        return true;
    }
    const segments = toPathSegments(path);
    if (segments.length === 0) {
        return true;
    }
    if (segments.some(segment => UNSAFE_KEYS.has(segment))) {
        return false;
    }

    let current: Record<string, unknown> = object;
    for (let i = 0; i < segments.length - 1; i++) {
        const next = current[segments[i]];
        if (!isObjectLike(next)) {
            return true;
        }
        current = next;
    }

    const lastKey = segments[segments.length - 1];
    if (!Object.hasOwn(current, lastKey)) {
        return true;
    }
    return delete current[lastKey];
}

export function deepEqual(a: unknown, b: unknown): boolean {
    return isDeepStrictEqual(a, b);
}

function mergeReplaceArraysInto(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
    for (const key of Object.keys(source)) {
        if (UNSAFE_KEYS.has(key)) {
            continue;
        }
        const sourceValue = source[key];
        if (sourceValue === undefined) {
            continue;
        }
        if (Array.isArray(sourceValue)) {
            target[key] = structuredClone(sourceValue);
        } else if (isPlainObject(sourceValue)) {
            const targetValue = target[key];
            const nextTarget = isPlainObject(targetValue) ? targetValue : {};
            target[key] = mergeReplaceArraysInto(nextTarget, sourceValue);
        } else {
            target[key] = sourceValue;
        }
    }
    return target;
}

export function mergeReplaceArrays(
    target: Record<string, unknown>,
    ...sources: Array<Record<string, unknown> | null | undefined>
): Record<string, unknown> {
    for (const source of sources) {
        if (isPlainObject(source)) {
            mergeReplaceArraysInto(target, source);
        }
    }
    return target;
}

function defaultsDeepValue(target: unknown, source: unknown): void {
    if (Array.isArray(target) && Array.isArray(source)) {
        for (let i = 0; i < source.length; i++) {
            const sourceItem = source[i];
            if (target[i] === undefined) {
                target[i] = structuredClone(sourceItem);
            } else if ((isPlainObject(target[i]) && isPlainObject(sourceItem)) || (Array.isArray(target[i]) && Array.isArray(sourceItem))) {
                defaultsDeepValue(target[i], sourceItem);
            }
        }
        return;
    }
    if (!isPlainObject(target) || !isPlainObject(source)) {
        return;
    }
    for (const key of Object.keys(source)) {
        if (UNSAFE_KEYS.has(key)) {
            continue;
        }
        const sourceValue = source[key];
        const targetValue = target[key];
        if (targetValue === undefined) {
            target[key] = structuredClone(sourceValue);
        } else if ((isPlainObject(targetValue) && isPlainObject(sourceValue)) || (Array.isArray(targetValue) && Array.isArray(sourceValue))) {
            defaultsDeepValue(targetValue, sourceValue);
        }
    }
}

export function defaultsDeep(
    target: Record<string, unknown>,
    ...sources: Array<Record<string, unknown> | null | undefined>
): Record<string, unknown> {
    for (const source of sources) {
        if (isPlainObject(source)) {
            defaultsDeepValue(target, source);
        }
    }
    return target;
}

export function toSafeString(value: unknown, fallback = ''): string {
    if (value == null) return fallback;
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint' || typeof value === 'symbol') {
        return String(value);
    }
    if (value instanceof Error) return value.message || fallback || value.name;
    if (value instanceof Date || value instanceof RegExp || value instanceof URL) return value.toString();
    if (Array.isArray(value)) return value.map(item => toSafeString(item)).join(',');
    return fallback;
}

export function deburr(value: unknown): string {
    const str = toSafeString(value);
    if (!str) {
        return '';
    }
    return str
        .replace(SPECIAL_LETTER_REGEX, ch => DEBURRED_SPECIAL_LETTERS[ch] ?? ch)
        .normalize('NFD')
        .replace(COMBINING_DIACRITICAL_MARKS, '');
}

export interface ThrottledFunction<T extends (...args: any[]) => any> {
    (...args: Parameters<T>): ReturnType<T> | undefined;
    cancel: () => void;
    flush: () => ReturnType<T> | undefined;
}

export function throttle<T extends (...args: any[]) => any>(
    func: T,
    wait: number,
    options: { leading?: boolean; trailing?: boolean } = {},
): ThrottledFunction<T> {
    const leading = options.leading ?? true;
    const trailing = options.trailing ?? true;
    const delay = Math.max(0, Number(wait) || 0);

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let lastArgs: Parameters<T> | null = null;
    let lastContext: unknown;
    let lastInvokeTime = 0;
    let lastResult: ReturnType<T> | undefined;

    const recordPending = (ctx: unknown, args: Parameters<T>) => {
        lastContext = ctx;
        lastArgs = args;
    };

    const invoke = (time: number) => {
        const args = lastArgs;
        const ctx = lastContext;
        lastArgs = null;
        lastContext = undefined;
        lastInvokeTime = time;
        if (args) {
            lastResult = func.apply(ctx, args);
        }
        return lastResult;
    };

    const startTimer = (remaining: number) => {
        timerId = setTimeout(() => {
            timerId = null;
            if (trailing && lastArgs) {
                invoke(Date.now());
            } else {
                lastArgs = null;
                lastContext = undefined;
            }
        }, remaining);
    };

    const throttled = function (this: unknown, ...args: Parameters<T>): ReturnType<T> | undefined {
        const now = Date.now();
        const isFirstCall = lastInvokeTime === 0;
        if (isFirstCall && !leading) {
            lastInvokeTime = now;
            if (trailing) {
                recordPending(this, args);
                if (timerId === null) {
                    startTimer(delay);
                }
            }
            return lastResult;
        }

        const remaining = delay - (now - lastInvokeTime);

        if (remaining <= 0 || remaining > delay) {
            if (timerId !== null) {
                clearTimeout(timerId);
                timerId = null;
            }
            recordPending(this, args);
            return invoke(now);
        }

        if (trailing) {
            recordPending(this, args);
            if (timerId === null) {
                startTimer(remaining);
            }
        }

        return lastResult;
    } as ThrottledFunction<T>;

    throttled.cancel = () => {
        if (timerId !== null) {
            clearTimeout(timerId);
            timerId = null;
        }
        lastInvokeTime = 0;
        lastArgs = null;
        lastContext = undefined;
    };

    throttled.flush = () => {
        if (timerId === null) {
            return lastResult;
        }
        clearTimeout(timerId);
        timerId = null;
        if (trailing && lastArgs) {
            return invoke(Date.now());
        }
        lastArgs = null;
        lastContext = undefined;
        return lastResult;
    };

    return throttled;
}
