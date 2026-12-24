import { describe, expect, test, vi } from 'vitest';
import {
    detectMacroSource,
    isArgsValid,
    isIdentifierValid,
    validateArgTypes,
} from '../app/lib/macros/engine/MacroRegistry-helpers.ts';

describe('MacroRegistry-helpers', () => {
    test('isIdentifierValid validates macro identifiers and comment syntax', () => {
        expect(isIdentifierValid('char')).toBe(true);
        expect(isIdentifierValid('setvar')).toBe(true);
        expect(isIdentifierValid('//')).toBe(true);
        expect(isIdentifierValid('//', { allowComment: false })).toBe(false);
        expect(isIdentifierValid('')).toBe(false);
        expect(isIdentifierValid('   ')).toBe(false);
        expect(isIdentifierValid(null)).toBe(false);
        expect(isIdentifierValid('bad name')).toBe(false);
    });

    test('isArgsValid enforces positional bounds and list tails', () => {
        const fixed = { minArgs: 1, maxArgs: 2, list: null };
        expect(isArgsValid(fixed, [])).toBe(false);
        expect(isArgsValid(fixed, ['a'])).toBe(true);
        expect(isArgsValid(fixed, ['a', 'b'])).toBe(true);
        expect(isArgsValid(fixed, ['a', 'b', 'c'])).toBe(false);

        const withList = { minArgs: 1, maxArgs: 1, list: { min: 1, max: 2 } };
        expect(isArgsValid(withList, ['a'])).toBe(false);
        expect(isArgsValid(withList, ['a', 'b'])).toBe(true);
        expect(isArgsValid(withList, ['a', 'b', 'c'])).toBe(true);
        expect(isArgsValid(withList, ['a', 'b', 'c', 'd'])).toBe(false);
    });

    test('validateArgTypes accepts valid types and throws in strict mode on mismatch', () => {
        const call = { name: 'testMacro', raw: '{{testMacro::1::true::3.5}}' };
        const strictDef = {
            name: 'testMacro',
            strictArgs: true,
            unnamedArgDefs: [
                { name: 'count', type: 'integer' },
                { name: 'flag', type: 'boolean' },
                { name: 'ratio', type: 'number' },
            ],
        };

        expect(() => validateArgTypes(call, strictDef, ['42', 'true', '3.14'])).not.toThrow();
        expect(() => validateArgTypes(call, strictDef, ['not-an-int', 'true', '3.14'])).toThrow(/expected type integer/);

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const lenientDef = { ...strictDef, strictArgs: false };
            expect(() => validateArgTypes(call, lenientDef, ['nope', 'true', '3.14'])).not.toThrow();
            expect(warnSpy).toHaveBeenCalled();
        } finally {
            warnSpy.mockRestore();
        }
    });

    test('detectMacroSource returns a structured source descriptor', () => {
        const result = detectMacroSource();
        expect(result).toEqual(expect.objectContaining({
            isExtension: expect.any(Boolean),
            isThirdParty: expect.any(Boolean),
            source: expect.any(String),
        }));
    });
});
