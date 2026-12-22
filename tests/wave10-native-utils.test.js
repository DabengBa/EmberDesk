import zlib from 'node:zlib';
import { describe, expect, test, vi } from 'vitest';
import { color } from '../src/util-config.ts';
import { getAppDataDir } from '../src/command-line.ts';
import { createHostValidationMiddleware, isHostAllowed } from '../src/middleware/hostWhitelist.ts';
import { compressRequest, setRequestCompressionConfig } from '../app/lib/generation/request-compression.js';

describe('Wave 10 native replacements', () => {
    test('color helpers format text for all supported ANSI color names', () => {
        for (const fn of [color.red, color.green, color.yellow, color.blue, color.magenta, color.cyan]) {
            const output = fn('hello', 42);
            expect(output).toContain('hello 42');
        }
    });

    test('getAppDataDir returns platform-appropriate data directory containing app name', () => {
        const dir = getAppDataDir('EmberDesk');
        expect(dir.endsWith('EmberDesk') || dir.endsWith('Data')).toBe(true);
        expect(dir).toContain('EmberDesk');
    });

    test('isHostAllowed handles IPv4, IPv6, localhost, protocols, exact hosts, and leading-dot subdomains', () => {
        const allowed = Object.freeze(['example.com', '.trusted.org']);
        expect(isHostAllowed(undefined, allowed)).toBe(true);
        expect(isHostAllowed('localhost:8000', allowed)).toBe(true);
        expect(isHostAllowed('sub.localhost:8000', allowed)).toBe(true);
        expect(isHostAllowed('127.0.0.1:8000', allowed)).toBe(true);
        expect(isHostAllowed('[::1]:8000', allowed)).toBe(true);
        expect(isHostAllowed('[invalid', allowed)).toBe(false);
        expect(isHostAllowed('chrome-extension://abcdef', allowed)).toBe(true);
        expect(isHostAllowed('example.com:8080', allowed)).toBe(true);
        expect(isHostAllowed('trusted.org', allowed)).toBe(true);
        expect(isHostAllowed('api.trusted.org:443', allowed)).toBe(true);
        expect(isHostAllowed('eviltrusted.org', allowed)).toBe(false);
        expect(isHostAllowed('evil.com', allowed)).toBe(false);
    });

    test('createHostValidationMiddleware rejects disallowed hosts with 403 and allows matching hosts', () => {
        const mw = createHostValidationMiddleware({
            allowedHosts: ['good.example'],
            generateErrorMessage: host => `Denied: ${host}`,
            errorResponseContentType: 'text/html',
        });

        const next = vi.fn();
        const res = { writeHead: vi.fn(), end: vi.fn() };
        mw({ headers: { host: 'bad.example:8000' } }, res, next);
        expect(res.writeHead).toHaveBeenCalledWith(403, { 'Content-Type': 'text/html' });
        expect(res.end).toHaveBeenCalledWith('Denied: bad.example');
        expect(next).not.toHaveBeenCalled();

        mw({ headers: { host: 'good.example:8000' } }, res, next);
        expect(next).toHaveBeenCalledTimes(1);
    });

    test('compressRequest compresses payloads with native CompressionStream gzip', async () => {
        setRequestCompressionConfig({
            enabled: true,
            minPayloadSize: 32,
            maxPayloadSize: 1024 * 1024,
            timeout: 5000,
        });
        const payload = JSON.stringify({ text: 'EmberDesk native gzip compression test '.repeat(20) });
        const result = await compressRequest({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
        });

        expect(result.headers).toBeInstanceOf(Headers);
        expect(result.headers.get('Content-Encoding')).toBe('gzip');
        expect(result.body).toBeInstanceOf(Uint8Array);
        expect(zlib.gunzipSync(result.body).toString('utf8')).toBe(payload);

        setRequestCompressionConfig({ enabled: false, minPayloadSize: 0, maxPayloadSize: 0, timeout: 0 });
    });
});
