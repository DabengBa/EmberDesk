import { describe, expect, test, afterEach } from 'vitest';
import {
    translate,
    t,
    getCurrentLocale,
    resetI18nForTests,
} from '../app/lib/i18n/index.ts';

describe('app i18n runtime', () => {
    afterEach(() => {
        delete globalThis.SillyTavern;
        delete globalThis.localStorage;
        resetI18nForTests();
    });

    test('falls back to source text before locale data is loaded', () => {
        expect(translate('Hello')).toBe('Hello');
        expect(t`Count ${3} items`).toBe('Count 3 items');
        expect(getCurrentLocale()).toBe('zh-cn');
    });

    test('never reads legacy global SillyTavern context', () => {
        globalThis.SillyTavern = {
            getContext: () => { throw new Error('unexpected global context read'); },
        };
        expect(translate('Save')).toBe('Save');
        expect(getCurrentLocale()).toBe('zh-cn');
        expect(t`Delete ${'Seraphina'} now`).toBe('Delete Seraphina now');
    });

    test('standalone pages fall back to the source text before the locale loads', () => {
        expect(translate('Sign in')).toBe('Sign in');
        expect(t`Connected. The endpoint returned ${2} models.`).toBe('Connected. The endpoint returned 2 models.');
        expect(getCurrentLocale()).toBe('zh-cn');
    });

    test('interpolates indexed placeholders cleanly', () => {
        expect(t`Count ${3} items`).toBe('Count 3 items');
        expect(t`${'a'} and ${'b'}`).toBe('a and b');
    });
});
