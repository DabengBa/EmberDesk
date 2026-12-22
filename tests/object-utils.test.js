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
        expect(unsetPath(obj, 'preset_allowed_regex["openai.v1"]')).toBe(true);
        expect(hasPath(obj, ['preset_allowed_regex', 'openai.v1'])).toBe(false);
        expect(unsetPath(obj, 'nonexistent.path')).toBe(true);
        expect(unsetPath(null, 'a.b')).toBe(true);

        // Numeric segments create arrays
        const withArray = {};
        setPath(withArray, 'items[0].name', 'first');
        setPath(withArray, ['items', 1, 'name'], 'second');
        expect(Array.isArray(withArray.items)).toBe(true);
        expect(withArray.items).toEqual([{ name: 'first' }, { name: 'second' }]);
        expect(unsetPath(withArray, 'items[0]')).toBe(true);
        expect(0 in withArray.items).toBe(false);

        // Trailing/repeated/leading dots and empty brackets terminate cleanly
        expect(getPath({ a: 1 }, 'a.', 'fallback')).toBe('fallback');
        expect(getPath({ a: 1 }, 'a..b', 'fallback')).toBe('fallback');
        expect(getPath({ a: 1 }, 'a[]', 'fallback')).toBe('fallback');
        expect(getPath({ a: 1 }, '.', 'fallback')).toBe('fallback');
        expect(getPath({ '': { a: 7 } }, '.a')).toBe(7);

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

        const target = {
            port: null,
            enabled: false,
            retries: 0,
            label: '',
            nested: { b: 99 },
            list: ['custom'],
        };
        defaultsDeep(target, defaults);
        expect(target).toEqual({
            port: null,
            enabled: false,
            retries: 0,
            label: '',
            nested: { a: 1, b: 99 },
            list: ['custom', 'b', 'c'],
        });

        const arrayObjTarget = { items: [{ a: 1 }] };
        defaultsDeep(arrayObjTarget, { items: [{ a: 99, b: 2 }, { c: 3 }] });
        expect(arrayObjTarget).toEqual({ items: [{ a: 1, b: 2 }, { c: 3 }] });

        defaultsDeep({}, JSON.parse('{"__proto__":{"polluted":true}}'));
        expect(({}).polluted).toBeUndefined();
    });

    test('deburr strips diacritics and normalizes Latin ligatures', () => {
        expect(deburr('déjà vu')).toBe('deja vu');
        expect(deburr('Straße & Æther & Łódź & Øresund')).toBe('Strasse & AEther & Lodz & Oresund');
        expect(deburr('Œuvre œuf Ðð Þþ Đđ ı Ĳĳ Ŋŋ Ŧŧ Ħħ ſ')).toBe('OEuvre oeuf Dd THth Dd i IJij Nn Tt Hh s');
        expect(deburr('')).toBe('');
        expect(deburr(null)).toBe('');
        expect(deburr(undefined)).toBe('');
    });

    test('throttle supports leading, trailing, flush, cancel, options, and this binding', () => {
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
            // flush when idle returns lastResult without re-invoking
            expect(fn.flush()).toBe(6);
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

            // leading: false, trailing: true (including wait = 0)
            const deferredCalls = [];
            const deferred = throttle((x) => { deferredCalls.push(x); }, 0, { leading: false, trailing: true });
            deferred('a');
            expect(deferredCalls).toEqual([]);
            vi.advanceTimersByTime(0);
            expect(deferredCalls).toEqual(['a']);

            // leading: true, trailing: false
            const leadingOnlyCalls = [];
            const leadingOnly = throttle((x) => { leadingOnlyCalls.push(x); }, 100, { leading: true, trailing: false });
            leadingOnly(1);
            leadingOnly(2);
            vi.advanceTimersByTime(150);
            expect(leadingOnlyCalls).toEqual([1]);

            // preserves `this` binding
            const holder = {
                factor: 10,
                run: throttle(function (v) { return this.factor * v; }, 100),
            };
            expect(holder.run(3)).toBe(30);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('app/lib/utils/object-path', () => {
    test('supports nested getPath/setPath, array indices, edge paths, and blocks prototype pollution', () => {
        const root = {};
        appSetPath(root, 'ext.nested.flag', true);
        expect(appGetPath(root, 'ext.nested.flag')).toBe(true);
        expect(appGetPath(root, 'ext.missing', null)).toBeNull();

        appSetPath(root, ['preset_allowed_regex', 'openai.v1'], ['a']);
        expect(appGetPath(root, ['preset_allowed_regex', 'openai.v1'])).toEqual(['a']);
        expect(appGetPath(root, 'preset_allowed_regex["openai.v1"]')).toEqual(['a']);

        appSetPath(root, 'items[0].name', 'x');
        expect(Array.isArray(root.items)).toBe(true);
        expect(root.items).toEqual([{ name: 'x' }]);

        // Trailing/repeated dots and empty brackets do not hang
        expect(appGetPath(root, 'ext.', 'fallback')).toBe('fallback');
        expect(appGetPath(root, 'ext..flag', 'fallback')).toBe('fallback');
        expect(appGetPath(root, 'ext[]', 'fallback')).toBe('fallback');
        expect(appGetPath(root, '.', 'fallback')).toBe('fallback');

        appSetPath(root, '__proto__.polluted', true);
        appSetPath(root, 'constructor.prototype.polluted', true);
        expect(({}).polluted).toBeUndefined();
        expect(appGetPath(root, '__proto__')).toBeUndefined();
    });
});
