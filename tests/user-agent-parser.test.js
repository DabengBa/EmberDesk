import { describe, expect, test } from 'vitest';
import { parseUserAgent } from '../app/lib/dom/user-agent.ts';

describe('parseUserAgent', () => {
    test('returns null for empty or non-string user agents', () => {
        expect(parseUserAgent('')).toBeNull();
        expect(parseUserAgent(null)).toBeNull();
        expect(parseUserAgent(undefined)).toBeNull();
    });

    test.each([
        [
            'desktop Safari on macOS',
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
            { browser: { name: 'Safari' }, os: { name: 'macOS' }, platform: { type: 'desktop' } },
        ],
        [
            'desktop Chrome on Windows',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            { browser: { name: 'Chrome' }, os: { name: 'Windows' }, platform: { type: 'desktop' } },
        ],
        [
            'desktop Firefox on Linux',
            'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
            { browser: { name: 'Firefox' }, os: { name: 'Linux' }, platform: { type: 'desktop' } },
        ],
        [
            'desktop Edge on Windows',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
            { browser: { name: 'Microsoft Edge' }, os: { name: 'Windows' }, platform: { type: 'desktop' } },
        ],
        [
            'iPhone Safari',
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
            { browser: { name: 'Safari' }, os: { name: 'iOS' }, platform: { type: 'mobile' } },
        ],
        [
            'iPad Safari',
            'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
            { browser: { name: 'Safari' }, os: { name: 'iOS' }, platform: { type: 'tablet' } },
        ],
        [
            'Android phone Chrome',
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
            { browser: { name: 'Chrome' }, os: { name: 'Android' }, platform: { type: 'mobile' } },
        ],
        [
            'Android tablet Chrome',
            'Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            { browser: { name: 'Chrome' }, os: { name: 'Android' }, platform: { type: 'tablet' } },
        ],
        [
            'Edge on Android',
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0',
            { browser: { name: 'Microsoft Edge' }, os: { name: 'Android' }, platform: { type: 'mobile' } },
        ],
        [
            'Edge on iOS',
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/131.0.0.0 Mobile/15E148 Safari/605.1.15',
            { browser: { name: 'Microsoft Edge' }, os: { name: 'iOS' }, platform: { type: 'mobile' } },
        ],
        [
            'Samsung Internet on Android',
            'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
            { browser: { name: 'Samsung Internet' }, os: { name: 'Android' }, platform: { type: 'mobile' } },
        ],
        [
            'Chrome on Chrome OS',
            'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            { browser: { name: 'Chrome' }, os: { name: 'Chrome OS' }, platform: { type: 'desktop' } },
        ],
    ])('classifies %s', (_label, ua, expected) => {
        expect(parseUserAgent(ua)).toEqual(expected);
    });
});
