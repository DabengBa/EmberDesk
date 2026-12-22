import { describe, test, expect } from 'vitest';
import { formatByteSize, parseByteSize } from '../src/byte-size.ts';
import { validateDiceFormula, rollDice } from '../app/lib/utils/dice.ts';

describe('src/byte-size', () => {
    test('parseByteSize parses units, decimals, spaces, bare numbers, and invalid inputs', () => {
        expect(parseByteSize('256kb')).toBe(256 * 1024);
        expect(parseByteSize('8mb')).toBe(8 * 1024 * 1024);
        expect(parseByteSize('1 GB')).toBe(1024 ** 3);
        expect(parseByteSize('1.5kb')).toBe(1536);
        expect(parseByteSize('2tb')).toBe(2 * (1024 ** 4));
        expect(parseByteSize('1pb')).toBe(1024 ** 5);
        expect(parseByteSize('1024')).toBe(1024);
        expect(parseByteSize(512)).toBe(512);
        expect(parseByteSize(-10)).toBe(-10);
        expect(parseByteSize('-1kb')).toBe(-1024);
        expect(parseByteSize('invalid')).toBeNull();
        expect(parseByteSize(Number.NaN)).toBeNull();
    });

    test('formatByteSize formats across byte scales and trims trailing decimal zeros', () => {
        expect(formatByteSize(0)).toBe('0B');
        expect(formatByteSize(512)).toBe('512B');
        expect(formatByteSize(1024)).toBe('1KB');
        expect(formatByteSize(1536)).toBe('1.5KB');
        expect(formatByteSize(1024 * 1024)).toBe('1MB');
        expect(formatByteSize(-2048)).toBe('-2KB');
        expect(formatByteSize(1024 ** 3)).toBe('1GB');
        expect(formatByteSize(1024 ** 4)).toBe('1TB');
        expect(formatByteSize(1024 ** 5)).toBe('1PB');
        expect(formatByteSize(Number.POSITIVE_INFINITY)).toBeNull();
        expect(formatByteSize(Number.NaN)).toBeNull();
    });
});

describe('app/lib/utils/dice', () => {
    test('validateDiceFormula matches droll syntax', () => {
        expect(validateDiceFormula('1d20')).toBe(true);
        expect(validateDiceFormula('d6')).toBe(true);
        expect(validateDiceFormula('3D6+4')).toBe(true);
        expect(validateDiceFormula('2d10-3')).toBe(true);
        expect(validateDiceFormula('0d6')).toBe(false);
        expect(validateDiceFormula('1d0')).toBe(false);
        expect(validateDiceFormula('abc')).toBe(false);
        expect(validateDiceFormula('')).toBe(false);
    });

    test('rollDice computes deterministic rolls and modifier totals', () => {
        const fixedMin = rollDice('3d6+4', () => 0);
        expect(fixedMin).toEqual({ rolls: [1, 1, 1], modifier: 4, total: 7 });

        const fixedMax = rollDice('2d10-3', () => 0.999999);
        expect(fixedMax).toEqual({ rolls: [10, 10], modifier: -3, total: 17 });

        const implicitOne = rollDice('d20', () => 0.5);
        expect(implicitOne).toEqual({ rolls: [11], modifier: 0, total: 11 });

        expect(rollDice('invalid')).toBe(false);
    });
});
