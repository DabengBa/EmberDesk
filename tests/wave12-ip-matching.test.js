import { describe, test, expect } from 'vitest';
import ipMatching, { getMatch, matches, expandIpv6Groups } from '../src/ip-matching.ts';
import { filterValidIpPatterns } from '../src/express-common.ts';
import { isPrivateIpAddress } from '../src/private-request-filter.ts';

describe('Wave 12 native ip-matching', () => {
    test('matches exact IPv4 and IPv6 addresses', () => {
        expect(matches('127.0.0.1', '127.0.0.1')).toBe(true);
        expect(matches('127.0.0.2', '127.0.0.1')).toBe(false);
        expect(matches('::1', '::1')).toBe(true);
        expect(matches('0:0:0:0:0:0:0:1', '::1')).toBe(true);
        expect(matches('fe80::1%eth0', 'fe80::1')).toBe(true);
        expect(matches('not-an-ip', '127.0.0.1')).toBe(false);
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

    test('matches IPv4-mapped IPv6 against IPv4 rules and private ranges', () => {
        expect(matches('::ffff:127.0.0.1', '127.0.0.0/8')).toBe(true);
        expect(matches('0:0:0:0:0:ffff:7f00:0001', '127.0.0.1')).toBe(true);
        expect(matches('::ffff:192.168.1.5', '192.168.1.*')).toBe(true);
        expect(isPrivateIpAddress('::ffff:127.0.0.1')).toBe(true);
        expect(isPrivateIpAddress('::ffff:10.0.0.5')).toBe(true);
        expect(isPrivateIpAddress('::ffff:93.184.216.34')).toBe(false);
    });

    test('matches IPv4/IPv6 ranges and trailing IPv4 wildcards', () => {
        expect(matches('192.168.1.10', '192.168.1.1-192.168.1.20')).toBe(true);
        expect(matches('192.168.1.21', '192.168.1.1-192.168.1.20')).toBe(false);
        expect(matches('2001:db8::5', '2001:db8::1-2001:db8::ff')).toBe(true);
        expect(matches('2001:db8::100', '2001:db8::1-2001:db8::ff')).toBe(false);

        expect(matches('192.168.1.42', '192.168.1.*')).toBe(true);
        expect(matches('192.168.2.42', '192.168.1.*')).toBe(false);
        expect(matches('10.20.30.40', '10.*.*.*')).toBe(true);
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
            '192.168.1.20-192.168.1.10',
            '127.0.0.1-::1',
            '192.*.1.1',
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
    });

    test('expandIpv6Groups handles compressed and dotted-tail forms', () => {
        expect(expandIpv6Groups('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
        expect(expandIpv6Groups('::ffff:127.0.0.1')).toEqual([0, 0, 0, 0, 0, 0xffff, 0x7f00, 0x0001]);
        expect(expandIpv6Groups('127.0.0.1')).toBeNull();
    });
});
