import { describe, test, expect } from 'vitest';
import ipMatching, { getMatch, matches, expandIpv6Groups, stripValidatedIpv6Zone } from '../src/ip-matching.ts';
import { filterValidIpPatterns, normalizeClientIp } from '../src/express-common.ts';
import { isPrivateIpAddress } from '../src/private-request-filter.ts';

describe('Wave 12 native ip-matching', () => {
    test('matches exact IPv4 and IPv6 addresses', () => {
        expect(matches('127.0.0.1', '127.0.0.1')).toBe(true);
        expect(matches('127.0.0.2', '127.0.0.1')).toBe(false);
        expect(matches('::1', '::1')).toBe(true);
        expect(matches('0:0:0:0:0:0:0:1', '::1')).toBe(true);
        expect(matches('fe80::1%eth0', 'fe80::1')).toBe(true);
        expect(matches('not-an-ip', '127.0.0.1')).toBe(false);
        expect(matches(/** @type {any} */ (null), '127.0.0.1')).toBe(false);
    });

    test('matches IPv4 and IPv6 CIDR ranges', () => {
        const loopbackV4 = getMatch('127.0.0.0/8');
        expect(loopbackV4.toString()).toBe('127.0.0.0/8');
        expect(loopbackV4.matches('127.0.0.1')).toBe(true);
        expect(loopbackV4.matches('127.255.255.254')).toBe(true);
        expect(loopbackV4.matches('128.0.0.1')).toBe(false);

        expect(matches('172.16.0.1', '172.16.0.0/12')).toBe(true);
        expect(matches('172.31.255.255', '172.16.0.0/12')).toBe(true);
        expect(matches('172.32.0.1', '172.16.0.0/12')).toBe(false);

        expect(matches('1.2.3.4', '0.0.0.0/0')).toBe(true);
        expect(matches('192.168.1.5', '192.168.1.5/32')).toBe(true);
        expect(matches('192.168.1.6', '192.168.1.5/32')).toBe(false);

        expect(matches('fd12:3456:789a::1', 'fc00::/7')).toBe(true);
        expect(matches('fe80::abcd', 'fe80::/10')).toBe(true);
        expect(matches('2001:db8::1', 'fe80::/10')).toBe(false);
        expect(matches('2001:db8::1', '::/0')).toBe(true);
    });

    test('matches IPv4-mapped IPv6 and unspecified ranges for SSRF hardening', () => {
        expect(matches('::ffff:127.0.0.1', '127.0.0.0/8')).toBe(true);
        expect(matches('0:0:0:0:0:ffff:7f00:0001', '127.0.0.1')).toBe(true);
        expect(matches('::ffff:192.168.1.5', '192.168.1.*')).toBe(true);
        expect(matches('::ffff:192.168.1.5', '192.168.1.1-192.168.1.10')).toBe(true);
        expect(isPrivateIpAddress('::ffff:127.0.0.1')).toBe(true);
        expect(isPrivateIpAddress('::ffff:10.0.0.5')).toBe(true);
        expect(isPrivateIpAddress('0.0.0.0')).toBe(true);
        expect(isPrivateIpAddress('::')).toBe(true);
        expect(isPrivateIpAddress('fe80::1%eth0')).toBe(true);
        expect(isPrivateIpAddress('::ffff:93.184.216.34')).toBe(false);
    });

    test('validates IPv6 %zone strictly and rejects malformed zones', () => {
        expect(stripValidatedIpv6Zone('fe80::1%eth0')).toBe('fe80::1');
        expect(stripValidatedIpv6Zone('fe80::1%')).toBeNull();
        expect(stripValidatedIpv6Zone('::1%eth0%eth1')).toBeNull();
        expect(stripValidatedIpv6Zone('::1%bad zone!')).toBeNull();
        expect(stripValidatedIpv6Zone('127.0.0.1%eth0')).toBeNull();

        expect(matches('fe80::1%', 'fe80::1')).toBe(false);
        expect(matches('::1%eth0%eth1', '::1')).toBe(false);
        expect(matches('::1%bad zone!', '::1')).toBe(false);
        expect(() => getMatch('fe80::1%eth0/10')).toThrow();
        expect(() => getMatch('fe80::1%')).toThrow();
    });

    test('matches IPv4/IPv6 ranges and trailing IPv4 wildcards', () => {
        expect(matches('192.168.1.10', '192.168.1.1-192.168.1.20')).toBe(true);
        expect(matches('192.168.1.21', '192.168.1.1-192.168.1.20')).toBe(false);
        expect(matches('10.0.0.1', '10.0.0.1-10.0.0.1')).toBe(true);
        expect(matches('2001:db8::5', '2001:db8::1-2001:db8::ff')).toBe(true);
        expect(matches('2001:db8::100', '2001:db8::1-2001:db8::ff')).toBe(false);

        expect(matches('192.168.1.42', '192.168.1.*')).toBe(true);
        expect(matches('192.168.2.42', '192.168.1.*')).toBe(false);
        expect(matches('10.20.30.40', '10.*.*.*')).toBe(true);
    });

    test('matches nontrailing IPv4 wildcard without including intervening addresses', () => {
        expect(matches('192.168.5.12', '192.168.*.12')).toBe(true);
        expect(matches('::ffff:192.168.255.12', '192.168.*.12')).toBe(true);
        expect(matches('192.168.5.13', '192.168.*.12')).toBe(false);
        expect(matches('192.169.5.12', '192.168.*.12')).toBe(false);
    });

    test('matches compressed IPv6 wildcard without broadening fixed groups', () => {
        expect(matches('fd00::1234', 'fd00::*')).toBe(true);
        expect(matches('fd00::', 'fd00::*')).toBe(true);
        expect(matches('fd00::1:1234', 'fd00::*')).toBe(false);
        expect(matches('fd01::1234', 'fd00::*')).toBe(false);
        expect(matches('fd00:1234::1', 'fd00:*::1')).toBe(true);
        expect(matches('fd00:1234::2', 'fd00:*::1')).toBe(false);
    });

    test('matches explicit IPv4 masks and rejects malformed masks', () => {
        expect(matches('10.0.0.255', '10.0.0.0/255.255.255.0')).toBe(true);
        expect(matches('10.0.1.0', '10.0.0.0/255.255.255.0')).toBe(false);
        expect(matches('10.42.0.7', '10.0.0.7/255.0.255.255')).toBe(true);
        expect(matches('10.42.1.7', '10.0.0.7/255.0.255.255')).toBe(false);
        expect(matches('fd00:1234::1', 'fd00::1/ffff:0:ffff:ffff:ffff:ffff:ffff:ffff')).toBe(true);
        expect(() => getMatch('10.0.0.0/255.255.256.0')).toThrow();
        expect(() => getMatch('10.0.0.0/255.255.255')).toThrow();
        expect(() => getMatch('fd00::/255.255.255.0')).toThrow();
        expect(() => getMatch('fd00:::*')).toThrow();
    });

    test('rejects malformed patterns and filters via filterValidIpPatterns', () => {
        const invalid = [
            '',
            '   ',
            'example.com',
            '999.0.0.1',
            '127.0.0.1/33',
            '::1/129',
            '127.0.0.1/-1',
            '127.0.0.1/+8',
            '192.168.1.20-192.168.1.10',
            '1.1.1.1-2.2.2.2-3.3.3.3',
            '127.0.0.1-::1',
            '192.168.01.*',
            '256.0.0.*',
            '*',
            '192.168.1',
        ];
        for (const bad of invalid) {
            expect(() => ipMatching.getMatch(bad)).toThrow();
        }

        const warnings = [];
        const valid = filterValidIpPatterns(
            ['127.0.0.1', 'bad-entry', '10.0.0.0/8', '::1', '999.1.1.1'],
            (entry, message) => {
                warnings.push(`${entry}:${message}`);
                return `${entry}:${message}`;
            },
        );
        expect(valid).toEqual(['127.0.0.1', '10.0.0.0/8', '::1']);
        expect(warnings).toHaveLength(2);
        expect(filterValidIpPatterns(/** @type {any} */ (null), () => '')).toEqual([]);
    });

    test('normalizeClientIp and expandIpv6Groups handle mapped, zoned, and invalid inputs', () => {
        expect(expandIpv6Groups('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
        expect(expandIpv6Groups('::ffff:127.0.0.1')).toEqual([0, 0, 0, 0, 0, 0xffff, 0x7f00, 0x0001]);
        expect(expandIpv6Groups('127.0.0.1')).toBeNull();
        expect(normalizeClientIp('::ffff:127.0.0.1')).toBe('127.0.0.1');
        expect(normalizeClientIp('0:0:0:0:0:ffff:7f00:0001')).toBe('127.0.0.1');
        expect(normalizeClientIp('fe80::1%eth0')).toBe('fe80::1');
        expect(normalizeClientIp(/** @type {any} */ (null))).toBe('');
    });
});
