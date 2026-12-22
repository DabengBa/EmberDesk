import { describe, test, expect, vi, afterEach } from 'vitest';
import {
    createDateWrapper,
    formatDate,
    formatTime,
    humanizeDuration,
    sortMoments,
    timestampToMoment,
} from '../app/lib/utils/time.ts';
import { createPopper } from '../app/lib/dom/floating-position.ts';
import { extractMessageBias } from '../app/lib/macros/bias.ts';

describe('extractMessageBias (without Handlebars)', () => {
    test('extracts double-quoted, single-quoted, escaped, and multiple bias macros', () => {
        expect(extractMessageBias('')).toBe('');
        expect(extractMessageBias(null)).toBe('');
        expect(extractMessageBias('Plain message without bias')).toBe('');
        expect(extractMessageBias('Hello {{bias "Restrained voice"}} world')).toBe(' Restrained voice');
        expect(extractMessageBias("{{bias 'Calm tone'}} and {{bias \"Sharp \\\"wit\\\"\"}}")).toBe(' Calm tone Sharp "wit"');
        expect(extractMessageBias('{{bias}}')).toBe('');
    });
});

describe('time utilities (without moment)', () => {
    test('formatTime formats seconds as m:ss', () => {
        expect(formatTime(0)).toBe('0:00');
        expect(formatTime(65)).toBe('1:05');
        expect(formatTime(Number.NaN)).toBe('0:00');
    });

    test('timestampToMoment parses Date, unix ms, ISO-8601, meridiem, humanized, and invalid inputs', () => {
        const iso = timestampToMoment('2025-03-15T14:30:00.000Z');
        expect(iso.isValid()).toBe(true);
        expect(iso.toISOString()).toBe('2025-03-15T14:30:00.000Z');
        expect(iso.utc().format('YYYY/MM/DD HH:mm')).toBe('2025/03/15 14:30');

        const unix = timestampToMoment(1700000000000);
        expect(unix.isValid()).toBe(true);
        expect(unix.valueOf()).toBe(1700000000000);

        const digitString = timestampToMoment('1700000000000');
        expect(digitString.isValid()).toBe(true);
        expect(digitString.valueOf()).toBe(1700000000000);

        const meridiem = timestampToMoment('January 5, 2024 2:30pm');
        expect(meridiem.isValid()).toBe(true);
        expect(meridiem.format('YYYY-MM-DD HH:mm')).toBe('2024-01-05 14:30');

        const humanized = timestampToMoment('2024-05-06@14h30m15s123ms');
        expect(humanized.isValid()).toBe(true);
        expect(humanized.toISOString()).toBe('2024-05-06T14:30:15.123Z');

        const invalid = timestampToMoment('not-a-date');
        expect(invalid.isValid()).toBe(false);
        expect(invalid.toISOString()).toBeNull();
        expect(invalid.format('YYYY')).toBe('Invalid date');
    });

    test('sortMoments sorts newer timestamps first', () => {
        const older = timestampToMoment('2024-01-01T00:00:00.000Z');
        const newer = timestampToMoment('2025-01-01T00:00:00.000Z');
        expect(sortMoments(older, newer)).toBe(1);
        expect(sortMoments(newer, older)).toBe(-1);
        expect(sortMoments(newer, newer)).toBe(0);
    });

    test('createDateWrapper supports diff, utcOffset, and Moment format tokens', () => {
        const start = createDateWrapper('2025-01-07T12:34:56.000Z', { locale: 'en-US' });
        const finish = createDateWrapper('2025-01-07T12:34:57.500Z', { locale: 'en-US' });
        expect(finish.diff(start, 'seconds', true)).toBeCloseTo(1.5, 5);
        expect(start.utc().format('HH:mm:ss D MMM YYYY')).toBe('12:34:56 7 Jan 2025');
        expect(start.utc().utcOffset(2).format('HH:mm')).toBe('14:34');
        expect(formatDate(new Date('2025-01-07T12:34:56.000Z'), '[Date:] YYYY-MM-DD', { locale: 'en-US', utcOffsetMinutes: 0 })).toBe('Date: 2025-01-07');
    });

    test('humanizeDuration matches Moment relative-time thresholds', () => {
        expect(humanizeDuration(10_000)).toBe('a few seconds');
        expect(humanizeDuration(60_000)).toBe('a minute');
        expect(humanizeDuration(5 * 60_000)).toBe('5 minutes');
        expect(humanizeDuration(3 * 3_600_000, { withSuffix: true })).toBe('in 3 hours');
        expect(humanizeDuration(-3 * 3_600_000, { withSuffix: true })).toBe('3 hours ago');
        expect(humanizeDuration(2 * 86_400_000)).toBe('2 days');
    });
});

describe('createPopper (native floating-position helper)', () => {
    const originalWindow = globalThis.window;

    afterEach(() => {
        if (originalWindow === undefined) {
            delete globalThis.window;
        } else {
            globalThis.window = originalWindow;
        }
    });

    function createStubElement(rect) {
        const attrs = new Map();
        return {
            style: {},
            offsetWidth: rect.width,
            offsetHeight: rect.height,
            getBoundingClientRect: () => rect,
            setAttribute: (k, v) => attrs.set(k, v),
            getAttribute: k => attrs.get(k) ?? null,
            removeAttribute: k => attrs.delete(k),
        };
    }

    test('positions top-start with offset, flips when constrained, and cleans up listeners on destroy', async () => {
        const listeners = new Map();
        globalThis.window = {
            innerWidth: 1000,
            innerHeight: 800,
            addEventListener: vi.fn((type, fn) => listeners.set(type, fn)),
            removeEventListener: vi.fn((type) => listeners.delete(type)),
        };

        const ref = createStubElement({ left: 100, top: 500, right: 140, bottom: 530, width: 40, height: 30 });
        const floating = createStubElement({ left: 0, top: 0, right: 200, bottom: 120, width: 200, height: 120 });

        const instance = createPopper(ref, floating, {
            placement: 'top-start',
            modifiers: [{ name: 'offset', options: { offset: [0, 7] } }],
        });

        expect(floating.style.position).toBe('fixed');
        expect(floating.style.left).toBe('100px');
        expect(floating.style.top).toBe('373px');
        expect(floating.getAttribute('data-popper-placement')).toBe('top-start');

        // Move reference near top so top-start flips to bottom-start
        ref.getBoundingClientRect = () => ({ left: 100, top: 20, right: 140, bottom: 50, width: 40, height: 30 });
        await instance.update();
        expect(floating.getAttribute('data-popper-placement')).toBe('bottom-start');
        expect(floating.style.top).toBe('57px');

        instance.destroy();
        expect(floating.getAttribute('data-popper-placement')).toBeNull();
        expect(globalThis.window.removeEventListener).toHaveBeenCalledTimes(2);
    });

    test('positions left and flips to right when near left edge', () => {
        globalThis.window = {
            innerWidth: 1000,
            innerHeight: 800,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        };

        const ref = createStubElement({ left: 20, top: 200, right: 60, bottom: 230, width: 40, height: 30 });
        const floating = createStubElement({ left: 0, top: 0, right: 180, bottom: 100, width: 180, height: 100 });

        const instance = createPopper(ref, floating, { placement: 'left' });
        expect(floating.getAttribute('data-popper-placement')).toBe('right');
        expect(floating.style.left).toBe('60px');
        instance.destroy();
    });
});
