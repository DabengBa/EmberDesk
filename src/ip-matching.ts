import net from 'node:net';

export interface IPMatch {
    matches(ip: string): boolean;
    toString(): string;
}

type ParsedIp =
    | { version: 4; value: bigint }
    | { version: 6; value: bigint; mappedIpv4: bigint | null };

const IPV4_MAX = 0xffff_ffffn;
const IPV6_MAX = (1n << 128n) - 1n;
const IPV6_ZONE_RE = /^([^%]+)%([a-z0-9._-]+)$/i;

/**
 * Validates and strips an optional IPv6 `%zone` suffix.
 * Returns `null` if a `%` is present with an empty or malformed zone identifier.
 */
export function stripValidatedIpv6Zone(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed.includes('%')) {
        return trimmed;
    }
    if (!trimmed.includes(':')) {
        return null;
    }
    const match = IPV6_ZONE_RE.exec(trimmed);
    return match ? match[1] : null;
}

/**
 * Expands a valid zone-free IPv6 address (including dotted IPv4-embedded tails) into 8 16-bit groups.
 */
export function expandIpv6Groups(addr: string): number[] | null {
    if (net.isIP(addr) !== 6) {
        return null;
    }
    const lower = addr.toLowerCase();
    const parts = lower.split('::');
    if (parts.length > 2) {
        return null;
    }

    const parseSegment = (segment: string): number[] | null => {
        if (!segment) return [];
        const groups: number[] = [];
        for (const token of segment.split(':')) {
            if (token.includes('.')) {
                if (net.isIP(token) !== 4) return null;
                const octets = token.split('.').map(Number);
                groups.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
            } else {
                const value = Number.parseInt(token, 16);
                if (Number.isNaN(value) || value < 0 || value > 0xffff) return null;
                groups.push(value);
            }
        }
        return groups;
    };

    const left = parseSegment(parts[0]);
    const right = parts.length === 2 ? parseSegment(parts[1]) : [];
    if (!left || !right) return null;

    if (parts.length === 1) {
        return left.length === 8 ? left : null;
    }
    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;
    return [...left, ...Array.from<number>({ length: missing }).fill(0), ...right];
}

function parseIpv4Value(addr: string): bigint | null {
    if (net.isIP(addr) !== 4) {
        return null;
    }
    const parts = addr.split('.').map(Number);
    return (BigInt(parts[0]) << 24n) | (BigInt(parts[1]) << 16n) | (BigInt(parts[2]) << 8n) | BigInt(parts[3]);
}

function parseIp(raw: string, allowZone = true): ParsedIp | null {
    if (typeof raw !== 'string') {
        return null;
    }
    const addr = allowZone ? stripValidatedIpv6Zone(raw) : raw.trim();
    if (!addr || (!allowZone && addr.includes('%'))) {
        return null;
    }
    const v4 = parseIpv4Value(addr);
    if (v4 !== null) {
        return { version: 4, value: v4 };
    }
    const groups = expandIpv6Groups(addr);
    if (!groups) {
        return null;
    }
    let value = 0n;
    for (const group of groups) {
        value = (value << 16n) | BigInt(group);
    }
    const isMapped = groups[0] === 0 && groups[1] === 0 && groups[2] === 0
        && groups[3] === 0 && groups[4] === 0 && groups[5] === 0xffff;
    const mappedIpv4 = isMapped ? ((BigInt(groups[6]) << 16n) | BigInt(groups[7])) : null;
    return { version: 6, value, mappedIpv4 };
}

function createRangeMatch(rawPattern: string, version: 4 | 6, min: bigint, max: bigint): IPMatch {
    return {
        matches(ip: string): boolean {
            const parsed = parseIp(ip, true);
            if (!parsed) return false;
            if (version === 4) {
                const candidate = parsed.version === 4 ? parsed.value : parsed.mappedIpv4;
                return candidate !== null && candidate >= min && candidate <= max;
            }
            return parsed.version === 6 && parsed.value >= min && parsed.value <= max;
        },
        toString(): string {
            return rawPattern;
        },
    };
}

function createMaskMatch(rawPattern: string, version: 4 | 6, value: bigint, mask: bigint): IPMatch {
    return {
        matches(ip: string): boolean {
            const parsed = parseIp(ip, true);
            if (!parsed) return false;
            const candidate = version === 4
                ? (parsed.version === 4 ? parsed.value : parsed.mappedIpv4)
                : (parsed.version === 6 ? parsed.value : null);
            return candidate !== null && (candidate & mask) === (value & mask);
        },
        toString(): string { return rawPattern; },
    };
}

function parseWildcard(pattern: string): IPMatch | null {
    if (pattern.includes(':')) {
        if (pattern.split(':').some(part => part.includes('*') && part !== '*')) return null;
        const base = parseIp(pattern.replaceAll('*', '0'), false);
        const high = parseIp(pattern.replaceAll('*', 'ffff'), false);
        if (!base || !high || base.version !== 6 || high.version !== 6) return null;
        return createMaskMatch(pattern, 6, base.value, IPV6_MAX ^ (base.value ^ high.value));
    }
    const octets = pattern.split('.');
    if (octets.length !== 4) return null;
    let value = 0n;
    let mask = 0n;
    for (const octet of octets) {
        value <<= 8n;
        mask <<= 8n;
        if (octet === '*') continue;
        if (!/^(?:0|[1-9]\d{0,2})$/.test(octet) || Number(octet) > 255) return null;
        value |= BigInt(octet);
        mask |= 0xffn;
    }
    return createMaskMatch(pattern, 4, value, mask);
}

/**
 * Parses an IP address, CIDR subnet, IP range (`start-end`), or IPv4/IPv6 wildcard.
 * Throws an Error when the pattern is invalid.
 */
export function getMatch(pattern: string): IPMatch {
    if (typeof pattern !== 'string' || pattern.trim().length === 0) {
        throw new Error('Invalid IP pattern: must be a non-empty string');
    }
    const trimmed = pattern.trim();

    if (trimmed.includes('/')) {
        const slashParts = trimmed.split('/');
        if (slashParts.length !== 2) {
            throw new Error(`Invalid CIDR notation: ${pattern}`);
        }
        const [ipPart, prefixPart] = slashParts;
        const parsed = parseIp(ipPart, false);
        if (!parsed) {
            throw new Error(`Invalid IP address in CIDR: ${pattern}`);
        }
        if (!/^\d+$/.test(prefixPart)) {
            const mask = parseIp(prefixPart, false);
            if (!mask || mask.version !== parsed.version) {
                throw new Error(`Invalid IP mask: ${pattern}`);
            }
            return createMaskMatch(trimmed, parsed.version, parsed.value, mask.value);
        }
        const prefix = Number(prefixPart);
        const bits = parsed.version === 4 ? 32 : 128;
        if (prefix < 0 || prefix > bits) {
            throw new Error(`CIDR prefix length out of range (0-${bits}): ${pattern}`);
        }
        const allOnes = parsed.version === 4 ? IPV4_MAX : IPV6_MAX;
        const hostBits = BigInt(bits - prefix);
        const mask = prefix === 0 ? 0n : (allOnes << hostBits) & allOnes;
        const min = parsed.value & mask;
        const max = min | ((1n << hostBits) - 1n);
        return createRangeMatch(trimmed, parsed.version, min, max);
    }

    if (trimmed.includes('-')) {
        const rangeParts = trimmed.split('-');
        if (rangeParts.length !== 2) {
            throw new Error(`Invalid IP range: ${pattern}`);
        }
        const start = parseIp(rangeParts[0], false);
        const end = parseIp(rangeParts[1], false);
        if (!start || !end || start.version !== end.version) {
            throw new Error(`Invalid IP range: ${pattern}`);
        }
        if (start.value > end.value) {
            throw new Error(`IP range start must be <= end: ${pattern}`);
        }
        return createRangeMatch(trimmed, start.version, start.value, end.value);
    }

    if (trimmed.includes('*')) {
        const wildcard = parseWildcard(trimmed);
        if (!wildcard) {
            throw new Error(`Invalid IP wildcard pattern: ${pattern}`);
        }
        return wildcard;
    }

    const exact = parseIp(trimmed, true);
    if (!exact) {
        throw new Error(`Invalid IP address: ${pattern}`);
    }
    return createRangeMatch(trimmed, exact.version, exact.value, exact.value);
}

/**
 * Checks whether an IP address matches a compiled `IPMatch` or raw pattern string.
 */
export function matches(ip: string, pattern: string | IPMatch): boolean {
    const compiled = typeof pattern === 'string' ? getMatch(pattern) : pattern;
    return compiled.matches(ip);
}

export default {
    getMatch,
    matches,
};
