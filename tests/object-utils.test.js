import { describe, test, expect, vi, afterEach } from 'vitest';
import {
    deburr,
    deepEqual,
    defaultsDeep,
    getPath,
    hasPath,
    isObjectLike,
    isPlainObject,
    mergeReplaceArrays,
    noop,
    setPath,
    throttle,
    unsetPath,
} from '../src/object-utils.ts';
import { getPath as appGetPath, setPath as appSetPath } from '../app/lib/utils/object-path.ts';

describe('src/object-utils (lodash replacement)', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    test('getPath, hasPath, setPath, unsetPath handle dot, array, bracket paths and block prototype pollution', () => {
        const obj = {};
        setPath(obj, 'a.b.c', 42);
        expect(getPath(obj, 'a.b.c')).toBe(42);
        expect(getPath(obj, ['a', 'b', 'c'])).toBe(42);
        expect(getPath(obj, 'a.b.missing', 'fallback')).toBe('fallback');
        expect(hasPath(obj, 'a.b.c')).toBe(true);
        expect(hasPath(obj, 'a.b.missing')).toBe(false);

        setPath(obj, ['preset_allowed_regex', 'openai.v1'], ['rule1']);
        expect(getPath(obj, ['preset_allowed_regex', 'openai.v1'])).toEqual(['rule1']);
        expect(getPath(obj, 'preset_allowed_regex["openai.v1"]')).toEqual(['rule1']);

        expect(unsetPath(obj, 'a.b.c')).toBe(true);
        expect(hasPath(obj, 'a.b.c')).toBe(false);
        expect(unsetPath(obj, 'nonexistent.path')).toBe(true);

        // Prototype pollution guards
        setPath(obj, '__proto__.polluted', true);
        setPath(obj, 'constructor.prototype.polluted', true);
        expect(({}).polluted).toBeUndefined();
        expect(getPath(obj, '__proto__')).toBeUndefined();
        expect(hasPath(obj, 'toString')).toBe(false);
        expect(unsetPath(obj, '__proto__.polluted')).toBe(false);
    });

    test('isPlainObject, isObjectLike, and noop behave consistently', () => {
        expect(isPlainObject({})).toBe(true);
        expect(isPlainObject(Object.create(null))).toBe(true);
        expect(isPlainObject([])).toBe(false);
        expect(isPlainObject(null)).toBe(false);
        expect(isPlainObject(new Date())).toBe(false);

        expect(isObjectLike({})).toBe(true);
        expect(isObjectLike([])).toBe(true);
        expect(isObjectLike(null)).toBe(false);
        expect(isObjectLike('str')).toBe(false);

        expect(noop()).toBeUndefined();
    });

    test('deepEqual, mergeReplaceArrays, and defaultsDeep match config-init semantics', () => {
        expect(deepEqual({ a: 1, b: [2, 3] }, { a: 1, b: [2, 3] })).toBe(true);
        expect(deepEqual({ a: 1, b: [2, 3] }, { a: 1, b: [2, 4] })).toBe(false);

        const defaults = { port: 8000, nested: { a: 1, b: 2 }, list: ['a', 'b', 'c'] };
        const user = { port: 9000, nested: { b: 99 }, list: ['only'] };
        const merged = mergeReplaceArrays({}, defaults, user);
        expect(merged).toEqual({ port: 9000, nested: { a: 1, b: 99 }, list: ['only'] });

        const target = { port: 9000, nested: { b: 99 } };
        defaultsDeep(target, defaults);
        expect(target).toEqual({ port: 9000, nested: { a: 1, b: 99 }, list: ['a', 'b', 'c'] });
    });

    test('deburr strips diacritics and normalizes Latin ligatures', () => {
        expect(deburr('déjà vu')).toBe('deja vu');
        expect(deburr('Straße & Æther & Łódź & Øresund')).toBe('Strasse & Aether & Lodz & Oresund');
        expect(deburr('')).toBe('');
    });

    test('throttle supports leading, trailing, flush, and cancel', () => {
        vi.useFakeTimers();
        try {
            const calls = [];
            const fn = throttle((x) => { calls.push(x); return x * 2; }, 100, { leading: true, trailing: true });

            expect(fn(1)).toBe(2);
            expect(calls).toEqual([1]);

            fn(2);
            fn(3);
            expect(calls).toEqual([1]);

            vi.advanceTimersByTime(100);
            expect(calls).toEqual([1, 3]);

            vi.advanceTimersByTime(100);
            fn(4);
            fn(5);
            expect(calls).toEqual([1, 3, 4]);
            expect(fn.flush()).toBe(10);
            expect(calls).toEqual([1, 3, 4, 5]);

            fn(6);
            fn.cancel();
            vi.advanceTimersByTime(200);
            expect(calls).toEqual([1, 3, 4, 5]);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('app/lib/utils/object-path', () => {
    test('supports nested getPath/setPath and blocks prototype pollution', () => {
        const root = {};
        appSetPath(root, 'ext.nested.flag', true);
        expect(appGetPath(root, 'ext.nested.flag')).toBe(true);
        expect(appGetPath(root, 'ext.missing', null)).toBeNull();

        appSetPath(root, ['preset_allowed_regex', 'openai'], ['a']);
        expect(appGetPath(root, ['preset_allowed_regex', 'openai'])).toEqual(['a']);

        appSetPath(root, '__proto__.polluted', true);
        expect(({}).polluted).toBeUndefined();
    });
});
