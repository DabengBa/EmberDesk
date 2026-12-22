import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { color } from '../src/util-config.ts';
import { getAppDataDir } from '../src/command-line.ts';
import { createHostValidationMiddleware, isHostAllowed } from '../src/middleware/hostWhitelist.ts';
import { compressRequest, setRequestCompressionConfig } from '../app/lib/generation/request-compression.js';

describe('Wave 10 native replacements', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        setRequestCompressionConfig({ enabled: false, minPayloadSize: 0, maxPayloadSize: 0, timeout: 0 });
    });

    test('color helpers format text for all supported ANSI color names', () => {
        for (const fn of [color.red, color.green, color.yellow, color.blue, color.magenta, color.cyan]) {
            expect(fn('hello', 42)).toContain('hello 42');
            expect(fn()).toBe('');
            expect(fn(null, undefined)).toContain('null undefined');
        }
    });

    test('getAppDataDir resolves platform-specific data paths across darwin, win32, and linux', () => {
        const originalPlatform = process.platform;
        const originalLocalAppData = process.env.LOCALAPPDATA;
        const originalXdgDataHome = process.env.XDG_DATA_HOME;
        const home = os.homedir();

        try {
            Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true });
            expect(getAppDataDir('EmberDesk')).toBe(path.join(home, 'Library', 'Application Support', 'EmberDesk'));

            Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
            process.env.LOCALAPPDATA = '/mock/localappdata';
            expect(getAppDataDir('EmberDesk')).toBe(path.join('/mock/localappdata', 'EmberDesk', 'Data'));
            process.env.LOCALAPPDATA = '';
            expect(getAppDataDir('EmberDesk')).toBe(path.join(home, 'AppData', 'Local', 'EmberDesk', 'Data'));

            Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
            process.env.XDG_DATA_HOME = '/mock/xdg-data';
            expect(getAppDataDir('EmberDesk')).toBe(path.join('/mock/xdg-data', 'EmberDesk'));
            process.env.XDG_DATA_HOME = '';
            expect(getAppDataDir('EmberDesk')).toBe(path.join(home, '.local', 'share', 'EmberDesk'));
        } finally {
            Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
            if (originalLocalAppData === undefined) {
                delete process.env.LOCALAPPDATA;
            } else {
                process.env.LOCALAPPDATA = originalLocalAppData;
            }
            if (originalXdgDataHome === undefined) {
                delete process.env.XDG_DATA_HOME;
            } else {
                process.env.XDG_DATA_HOME = originalXdgDataHome;
            }
        }
    });

    test('isHostAllowed handles IPv4, IPv6, malformed suffixes, case-insensitivity, protocols, and subdomains', () => {
        const allowed = Object.freeze(['example.com', '.trusted.org']);
        expect(isHostAllowed(undefined, allowed)).toBe(true);
        expect(isHostAllowed('', allowed)).toBe(false);
        expect(isHostAllowed('   ', allowed)).toBe(false);
        expect(isHostAllowed('localhost:8000', allowed)).toBe(true);
        expect(isHostAllowed('LOCALHOST:8000', allowed)).toBe(true);
        expect(isHostAllowed('localhost.', allowed)).toBe(true);
        expect(isHostAllowed('sub.localhost:8000', allowed)).toBe(true);
        expect(isHostAllowed('127.0.0.1:8000', allowed)).toBe(true);
        expect(isHostAllowed('[::1]', allowed)).toBe(true);
        expect(isHostAllowed('[::1]:8000', allowed)).toBe(true);
        expect(isHostAllowed('[invalid', allowed)).toBe(false);
        expect(isHostAllowed('[::1]evil.com', allowed)).toBe(false);
        expect(isHostAllowed('[::1]:notaport', allowed)).toBe(false);
        expect(isHostAllowed('localhost:abc', allowed)).toBe(false);
        expect(isHostAllowed('example.com:8080:9090', allowed)).toBe(false);
        expect(isHostAllowed('chrome-extension://abcdef', allowed)).toBe(true);
        expect(isHostAllowed('file:///index.html', allowed)).toBe(true);
        expect(isHostAllowed('Example.COM:8080', allowed)).toBe(true);
        expect(isHostAllowed('trusted.org', allowed)).toBe(true);
        expect(isHostAllowed('API.TRUSTED.ORG:443', allowed)).toBe(true);
        expect(isHostAllowed('eviltrusted.org', allowed)).toBe(false);
        expect(isHostAllowed('evil.com', allowed)).toBe(false);
        // Second call exercises frozen WeakMap cache hit
        expect(isHostAllowed('Example.COM:8080', allowed)).toBe(true);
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

        mw({ headers: { host: 'GOOD.EXAMPLE:8000' } }, res, next);
        expect(next).toHaveBeenCalledTimes(1);
    });

    test('compressRequest compresses payloads with native CompressionStream gzip and falls back safely', async () => {
        const payload = JSON.stringify({ text: 'EmberDesk native gzip compression test '.repeat(20) });

        // Disabled mode returns plain request
        const disabledResult = await compressRequest({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
        });
        expect(disabledResult.body).toBe(payload);

        setRequestCompressionConfig({
            enabled: true,
            minPayloadSize: 32,
            maxPayloadSize: 1024 * 1024,
            timeout: 5000,
        });

        // Below minPayloadSize returns plain request
        const smallResult = await compressRequest({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: 'short',
        });
        expect(smallResult.body).toBe('short');

        // Compressible payload produces valid gzip output
        const result = await compressRequest({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
        });
        expect(result.headers).toBeInstanceOf(Headers);
        expect(result.headers.get('Content-Encoding')).toBe('gzip');
        expect(result.body).toBeInstanceOf(Uint8Array);
        expect(zlib.gunzipSync(result.body).toString('utf8')).toBe(payload);

        // Missing CompressionStream falls back cleanly to plain request
        const originalCompressionStream = globalThis.CompressionStream;
        try {
            globalThis.CompressionStream = undefined;
            const fallbackResult = await compressRequest({
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload,
            });
            expect(fallbackResult.body).toBe(payload);
        } finally {
            globalThis.CompressionStream = originalCompressionStream;
        }
    });
});
