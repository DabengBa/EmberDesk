import { describe, it, expect, vi } from 'vitest';
import sanitizeFilenameDefault, { sanitizeFilename } from '../src/util-filename.ts';
import { normalizeClientIp, getIpFromRequest } from '../src/express-common.ts';
import { parseArgv } from '../src/command-line.ts';

describe('Wave 11A native utilities', () => {
    describe('sanitizeFilename (replaces sanitize-filename)', () => {
        it('exports default and named function identically', () => {
            expect(sanitizeFilenameDefault).toBe(sanitizeFilename);
        });

        it('strips illegal path and control characters', () => {
            expect(sanitizeFilename('hello/world:test*file?"<>|')).toBe('helloworldtestfile');
            expect(sanitizeFilename('abc\x00def\x1fghi\x80jkl\x9f')).toBe('abcdefghijkl');
        });

        it('strips dot-only names, Windows reserved device names, and trailing dots/spaces (including bypass forms)', () => {
            expect(sanitizeFilename('.')).toBe('');
            expect(sanitizeFilename('..')).toBe('');
            expect(sanitizeFilename('. ')).toBe('');
            expect(sanitizeFilename('.. ')).toBe('');
            expect(sanitizeFilename('../ ')).toBe('');
            expect(sanitizeFilename('CON')).toBe('');
            expect(sanitizeFilename('CON ')).toBe('');
            expect(sanitizeFilename('nul')).toBe('');
            expect(sanitizeFilename('NUL   ')).toBe('');
            expect(sanitizeFilename('com0')).toBe('');
            expect(sanitizeFilename('com1.txt')).toBe('');
            expect(sanitizeFilename('LPT0')).toBe('');
            expect(sanitizeFilename('LPT9.log')).toBe('');
            expect(sanitizeFilename('COM¹')).toBe('');
            expect(sanitizeFilename('com².txt')).toBe('');
            expect(sanitizeFilename('LPT¹')).toBe('');
            expect(sanitizeFilename('lpt³.log')).toBe('');
            expect(sanitizeFilename('normal.txt...  ')).toBe('normal.txt');
        });

        it('supports string and function replacements literally and re-sanitizes unsafe replacements', () => {
            expect(sanitizeFilename('a/b:c', { replacement: '_' })).toBe('a_b_c');
            expect(sanitizeFilename('a/b:c', { replacement: () => '-' })).toBe('a-b-c');
            expect(sanitizeFilename('a/b', { replacement: '?' })).toBe('ab');
            expect(sanitizeFilename('a/b', { replacement: '$$' })).toBe('a$$b');
            expect(sanitizeFilename('a/b', { replacement: '$\'' })).toBe('a$\'b');
            expect(sanitizeFilename('...', { replacement: '.' })).toBe('');
            expect(sanitizeFilename('a/', { replacement: '.' })).toBe('a');
        });

        it('truncates to 255 UTF-8 bytes without splitting code points or leaving trailing dots/spaces', () => {
            const cjk = '汉'.repeat(100); // 300 UTF-8 bytes
            const truncated = sanitizeFilename(cjk);
            expect(Buffer.byteLength(truncated, 'utf8')).toBeLessThanOrEqual(255);
            expect(truncated.length).toBe(85); // 85 * 3 = 255

            const emoji = '🔥'.repeat(80); // 320 UTF-8 bytes (4 bytes each)
            const truncatedEmoji = sanitizeFilename(emoji);
            expect(Buffer.byteLength(truncatedEmoji, 'utf8')).toBeLessThanOrEqual(255);
            expect([...truncatedEmoji].length).toBe(63); // 63 * 4 = 252

            expect(sanitizeFilename(`${'a'.repeat(254)} b`)).toBe('a'.repeat(254));
            expect(sanitizeFilename(`${'a'.repeat(254)}.b`)).toBe('a'.repeat(254));
        });

        it('throws on non-string input', () => {
            // @ts-expect-error testing runtime guard
            expect(() => sanitizeFilename(123)).toThrow('Input must be string');
        });
    });

    describe('normalizeClientIp & getIpFromRequest (replaces ipaddr.js)', () => {
        it('unwraps IPv4-mapped IPv6 in compressed, expanded, dotted, and hex forms', () => {
            expect(normalizeClientIp('::ffff:127.0.0.1')).toBe('127.0.0.1');
            expect(normalizeClientIp('::FFFF:192.168.1.42')).toBe('192.168.1.42');
            expect(normalizeClientIp('::ffff:7f00:1')).toBe('127.0.0.1');
            expect(normalizeClientIp('::ffff:c0a8:0105')).toBe('192.168.1.5');
            expect(normalizeClientIp('0:0:0:0:0:ffff:127.0.0.1')).toBe('127.0.0.1');
            expect(normalizeClientIp('0000:0000:0000:0000:0000:ffff:7f00:0001')).toBe('127.0.0.1');
            expect(normalizeClientIp('0::ffff:127.0.0.1')).toBe('127.0.0.1');
        });

        it('does not unwrap IPv4-translated or invalid mapped addresses', () => {
            expect(normalizeClientIp('::ffff:0:127.0.0.1')).toBe('::ffff:0:127.0.0.1');
            expect(normalizeClientIp('::ffff:999.0.0.1')).toBe('::ffff:999.0.0.1');
        });

        it('preserves plain IPv4, strips IPv6 zone IDs only on IPv6, and lowercases IPv6', () => {
            expect(normalizeClientIp('10.0.0.8')).toBe('10.0.0.8');
            expect(normalizeClientIp('127.0.0.1%eth0')).toBe('127.0.0.1%eth0');
            expect(normalizeClientIp('FE80::1%eth0')).toBe('fe80::1');
            expect(normalizeClientIp(' ::1 ')).toBe('::1');
        });

        it('returns unknown when req.socket.remoteAddress is missing', () => {
            expect(getIpFromRequest({ socket: {} })).toBe('unknown');
            expect(getIpFromRequest({ socket: { remoteAddress: '::ffff:127.0.0.1' } })).toBe('127.0.0.1');
        });
    });

    describe('parseArgv (replaces yargs)', () => {
        it('parses boolean, negated, camelCase, kebab-case, number, string, and array options', () => {
            const parsed = parseArgv([
                'node',
                'server.js',
                '--port', '8123',
                '--browserLaunchPort', '-1',
                '--listen',
                '--no-whitelist',
                '--cors-proxy=false',
                '--config-path', './custom-config.yaml',
                '--keyPassphrase=a=b==',
                '--requestProxyBypass', 'localhost', '127.0.0.1',
                '--requestProxyBypass=*.internal',
            ]);

            expect(parsed.port).toBe(8123);
            expect(parsed.browserLaunchPort).toBe(-1);
            expect(parsed.listen).toBe(true);
            expect(parsed.whitelistMode).toBe(false);
            expect(parsed.enableCorsProxy).toBe(false);
            expect(parsed.configPath).toBe('./custom-config.yaml');
            expect(parsed.keyPassphrase).toBe('a=b==');
            expect(parsed.requestProxyBypass).toEqual(['localhost', '127.0.0.1', '*.internal']);
            expect(parsed.isGlobal).toBe(false);
        });

        it('handles empty/invalid numbers, missing values before next flag, non-boolean --no-*, and -- terminator', () => {
            const parsedEmpty = parseArgv([
                'node',
                'server.js',
                '--port=',
                '--browserLaunchPort', '',
                '--heartbeatInterval', 'abc',
                '--keyPassphrase=',
                '--no-port', '9000',
            ]);
            expect(parsedEmpty.port).toBeNull();
            expect(parsedEmpty.browserLaunchPort).toBeNull();
            expect(parsedEmpty.heartbeatInterval).toBeNull();
            expect(parsedEmpty.keyPassphrase).toBe('');

            const parsedFlagGuard = parseArgv([
                'node',
                'server.js',
                '--port', '--listen',
                '--keyPassphrase', '--whitelist',
                '--', '--ssl',
            ]);
            expect(parsedFlagGuard.port).toBeNull();
            expect(parsedFlagGuard.listen).toBe(true);
            expect(parsedFlagGuard.keyPassphrase).toBeNull();
            expect(parsedFlagGuard.whitelistMode).toBe(true);
            expect(parsedFlagGuard.ssl).toBeNull();
        });

        it('warns and ignores --configPath and --dataRoot in --global mode', () => {
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            try {
                const parsed = parseArgv([
                    'node',
                    'server.js',
                    '--global',
                    '--configPath', './ignored.yaml',
                    '--dataRoot', './ignored-data',
                ]);
                expect(parsed.isGlobal).toBe(true);
                expect(parsed.configPath).not.toBe('./ignored.yaml');
                expect(warnSpy).toHaveBeenCalledTimes(2);
            } finally {
                warnSpy.mockRestore();
            }
        });

        it('keeps legacy false boolean values and the --listen-address-i-pv4 alias', () => {
            const parsed = parseArgv([
                'node',
                'server.js',
                '--global=no',
                '--ssl=off',
                '--no-dataRoot',
                '--listen-address-i-pv6', '::1',
                '--listen-address-i-pv4', '1.2.3.4',
            ]);
            expect(parsed.isGlobal).toBe(false);
            expect(parsed.ssl).toBe(false);
            expect(parsed.dataRoot).toBeNull();
            expect(parsed.listenAddressIPv6).toBe('::1');
            expect(parsed.listenAddressIPv4).toBe('1.2.3.4');
        });

        it('supports --no-enableIPv4/6 negation and multi-value --requestProxyBypass', () => {
            const parsed = parseArgv([
                'node',
                'server.js',
                '--no-enableIPv4',
                '--no-enableIPv6',
                '--requestProxyBypass=alpha.example', 'beta.example',
            ]);
            expect(parsed.enableIPv4).toBe(false);
            expect(parsed.enableIPv6).toBe(false);
            expect(parsed.requestProxyBypass).toEqual(['alpha.example', 'beta.example']);
        });

        it('prints the actual package version and exits on --version', async () => {
            const { spawnSync } = await import('node:child_process');
            const { version } = await import('../package.json', { with: { type: 'json' } });
            const result = spawnSync(process.execPath, ['--experimental-strip-types', 'server.js', '--version'], {
                cwd: new URL('..', import.meta.url),
                timeout: 5000,
                encoding: 'utf8',
            });
            expect(result.status).toBe(0);
            expect(result.stdout.trim().split('\n').at(-1)).toBe(version);
        });
    });
});
