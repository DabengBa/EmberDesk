import { describe, test, expect, vi } from 'vitest';
import { formatByteSize, parseByteSize } from '../src/byte-size.ts';
import { rollDice } from '../app/lib/utils/dice.ts';
import { responseTimeMiddleware } from '../src/server-main-middleware.ts';

describe('src/byte-size', () => {
    test('parseByteSize parses units, decimals, spaces, bare numbers, and invalid inputs', () => {
        expect(parseByteSize('256kb')).toBe(256 * 1024);
        expect(parseByteSize('8mb')).toBe(8 * 1024 * 1024);
        expect(parseByteSize('1 GB')).toBe(1024 ** 3);
        expect(parseByteSize('1.5kb')).toBe(1536);
        expect(parseByteSize('+2Mb')).toBe(2 * 1024 * 1024);
        expect(parseByteSize('2tb')).toBe(2 * (1024 ** 4));
        expect(parseByteSize('1pb')).toBe(1024 ** 5);
        expect(parseByteSize('512b')).toBe(512);
        expect(parseByteSize('1024')).toBe(1024);
        expect(parseByteSize(512)).toBe(512);
        expect(parseByteSize(-10)).toBe(-10);
        expect(parseByteSize('-1kb')).toBe(-1024);
        expect(parseByteSize('invalid')).toBeNull();
        expect(parseByteSize(Number.NaN)).toBeNull();
        expect(parseByteSize(Number.POSITIVE_INFINITY)).toBeNull();
        expect(parseByteSize(Number.NEGATIVE_INFINITY)).toBeNull();
        expect(parseByteSize(/** @type {any} */ (null))).toBeNull();
    });

    test('formatByteSize formats across byte scales and trims trailing decimal zeros', () => {
        expect(formatByteSize(0)).toBe('0B');
        expect(formatByteSize(-0)).toBe('0B');
        expect(formatByteSize(512)).toBe('512B');
        expect(formatByteSize(-512)).toBe('-512B');
        expect(formatByteSize(1024)).toBe('1KB');
        expect(formatByteSize(1500)).toBe('1.46KB');
        expect(formatByteSize(1536)).toBe('1.5KB');
        expect(formatByteSize(1024 * 1024)).toBe('1MB');
        expect(formatByteSize(-2048)).toBe('-2KB');
        expect(formatByteSize(1024 ** 3)).toBe('1GB');
        expect(formatByteSize(1024 ** 4)).toBe('1TB');
        expect(formatByteSize(1024 ** 5)).toBe('1PB');
        expect(formatByteSize(1024 ** 6)).toBe('1024PB');
        expect(formatByteSize(Number.POSITIVE_INFINITY)).toBeNull();
        expect(formatByteSize(Number.NEGATIVE_INFINITY)).toBeNull();
        expect(formatByteSize(Number.NaN)).toBeNull();
    });
});

describe('app/lib/utils/dice', () => {
    test('rollDice computes deterministic rolls and modifier totals', () => {
        expect(rollDice('3d6+4', () => 0)).toEqual({ rolls: [1, 1, 1], modifier: 4, total: 7 });
        expect(rollDice('2D10-3', () => 0.999999)).toEqual({ rolls: [10, 10], modifier: -3, total: 17 });
        expect(rollDice('d20', () => 0.5)).toEqual({ rolls: [11], modifier: 0, total: 11 });
        expect(rollDice('d6+0', () => 0)).toEqual({ rolls: [1], modifier: 0, total: 1 });
        expect(rollDice('d6-0', () => 0)).toEqual({ rolls: [1], modifier: 0, total: 1 });
    });

    test('rollDice rejects invalid formulas, non-strings, and excessive dice counts', () => {
        expect(rollDice('0d6')).toBe(false);
        expect(rollDice('1d0')).toBe(false);
        expect(rollDice('01d6')).toBe(false);
        expect(rollDice('1d06')).toBe(false);
        expect(rollDice(' 1d6')).toBe(false);
        expect(rollDice('1d6 ')).toBe(false);
        expect(rollDice('1d6 + 2')).toBe(false);
        expect(rollDice('-1d6')).toBe(false);
        expect(rollDice('6')).toBe(false);
        expect(rollDice('abc')).toBe(false);
        expect(rollDice('')).toBe(false);
        expect(rollDice(/** @type {any} */ (null))).toBe(false);
        expect(rollDice('999999999d6')).toBe(false);
    });
});

describe('src/server-main-middleware responseTimeMiddleware', () => {
    function createMockRes(initialHeaders = {}) {
        const headers = new Map(Object.entries(initialHeaders).map(([k, v]) => [k.toLowerCase(), v]));
        const writeHeadSpy = vi.fn(() => 'writeHead-result');
        const res = {
            headersSent: false,
            getHeader: (name) => headers.get(name.toLowerCase()),
            setHeader: vi.fn((name, value) => {
                headers.set(name.toLowerCase(), value);
            }),
            writeHead: writeHeadSpy,
        };
        return { res, headers, writeHeadSpy };
    }

    test('sets X-Response-Time once on writeHead and forwards arguments/return value', () => {
        const mw = responseTimeMiddleware();
        const { res, headers, writeHeadSpy } = createMockRes();
        const next = vi.fn();

        mw(/** @type {any} */ ({}), /** @type {any} */ (res), next);
        expect(next).toHaveBeenCalledTimes(1);

        const ret = res.writeHead(200, { 'Content-Type': 'application/json' });
        expect(ret).toBe('writeHead-result');
        expect(writeHeadSpy).toHaveBeenCalledWith(200, { 'Content-Type': 'application/json' });
        expect(headers.get('x-response-time')).toMatch(/^\d+\.\d{3}ms$/);

        // Repeated writeHead does not re-record
        res.writeHead(200);
        expect(res.setHeader).toHaveBeenCalledTimes(1);
    });

    test('preserves pre-existing X-Response-Time from setHeader, writeHead args, or headersSent', () => {
        const mw = responseTimeMiddleware();

        const preSet = createMockRes({ 'X-Response-Time': 'custom-1' });
        mw(/** @type {any} */ ({}), /** @type {any} */ (preSet.res), vi.fn());
        preSet.res.writeHead(200);
        expect(preSet.res.setHeader).not.toHaveBeenCalled();

        const argObj = createMockRes();
        mw(/** @type {any} */ ({}), /** @type {any} */ (argObj.res), vi.fn());
        argObj.res.writeHead(200, 'OK', { 'x-response-time': 'custom-2' });
        expect(argObj.res.setHeader).not.toHaveBeenCalled();

        const argArr = createMockRes();
        mw(/** @type {any} */ ({}), /** @type {any} */ (argArr.res), vi.fn());
        argArr.res.writeHead(200, ['X-Response-Time', 'custom-3']);
        expect(argArr.res.setHeader).not.toHaveBeenCalled();

        const alreadySent = createMockRes();
        alreadySent.res.headersSent = true;
        mw(/** @type {any} */ ({}), /** @type {any} */ (alreadySent.res), vi.fn());
        alreadySent.res.writeHead(200);
        expect(alreadySent.res.setHeader).not.toHaveBeenCalled();
    });
});
