import { isIP } from 'node:net';
import ipMatching from 'ip-matching';
import { RateLimiterRes } from 'rate-limiter-flexible';
import type { Request, Response } from 'express';
import { getConfigValue } from './util.ts';

/**
 * Expands a valid IPv6 address (including dotted IPv4-embedded tails) into 8 16-bit groups.
 */
function expandIpv6Groups(addr: string): number[] | null {
    if (isIP(addr) !== 6) {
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
                if (isIP(token) !== 4) return null;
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

/**
 * Normalizes a client IP string, unwrapping IPv4-mapped IPv6 addresses
 * (e.g. `::ffff:127.0.0.1` or `0:0:0:0:0:ffff:7f00:0001` -> `127.0.0.1`).
 */
export function normalizeClientIp(rawIp: string): string {
    const trimmed = rawIp.trim();
    const zoneIndex = trimmed.includes(':') ? trimmed.indexOf('%') : -1;
    const addr = zoneIndex === -1 ? trimmed : trimmed.slice(0, zoneIndex);
    const groups = expandIpv6Groups(addr);
    if (
        groups
        && groups[0] === 0 && groups[1] === 0 && groups[2] === 0
        && groups[3] === 0 && groups[4] === 0 && groups[5] === 0xffff
    ) {
        const hi = groups[6];
        const lo = groups[7];
        return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
    return addr.toLowerCase();
}

/**
 * Gets the IP address of the client from the request object.
 * @param {import('express').Request} req Request object
 * @returns {string} IP address of the client
 */
export function getIpFromRequest(req: Request): string {
    const clientIp = req.socket.remoteAddress;
    if (!clientIp) {
        return 'unknown';
    }
    return normalizeClientIp(clientIp);
}

/**
 * Get the client IP address from the request headers.
 * @param {import('express').Request} req Express request object
 * @returns {string|undefined} The client IP address
 */
export function getRealOrForwardedIp(req: Request): string | undefined {
    const xRealIpEnabled = !!getConfigValue('forwardedHeaders.xRealIp', true, 'boolean');
    const cfConnectingIpEnabled = !!getConfigValue('forwardedHeaders.cfConnectingIp', false, 'boolean');
    const xForwardedForEnabled = !!getConfigValue('forwardedHeaders.xForwardedFor', true, 'boolean');

    // Check if X-Real-IP is available
    if (req.headers['x-real-ip'] && xRealIpEnabled) {
        return req.headers['x-real-ip'].toString();
    }

    // Check for CF-Connecting-IP (Cloudflare) if available
    if (req.headers['cf-connecting-ip'] && cfConnectingIpEnabled) {
        return req.headers['cf-connecting-ip'].toString();
    }

    // Check for X-Forwarded-For and parse if available
    if (req.headers['x-forwarded-for'] && xForwardedForEnabled) {
        const ipList = req.headers['x-forwarded-for'].toString().split(',').map(ip => ip.trim());
        return ipList[0];
    }

    // If none of the headers are available, return undefined
    return undefined;
}

/**
 * Gets the IP address of the client, optionally including the real/forwarded IP from headers.
 * Most common use cases: key for rate limiter, logging, etc. where you want to have the real client IP if behind a reverse proxy.
 * @param {import('express').Request} request Request object
 * @param {boolean} includeHeaderIp Whether to include the real/forwarded IP from headers
 * @returns {string} IP address of the client (will include "forwarded" info if includeHeaderIp is true and headers are present)
 */
export function getIpAddress(request: Request, includeHeaderIp: boolean): string {
    const socketIp = getIpFromRequest(request);
    const forwardedIp = includeHeaderIp && getRealOrForwardedIp(request);
    return forwardedIp ? `${socketIp} (forwarded: ${forwardedIp})` : socketIp;
}

/**
 * Checks if the request is coming from a Firefox browser.
 * @param {import('express').Request} req Request object
 * @returns {boolean} True if the request is from Firefox, false otherwise.
 */
export function isFirefox(req: Request): boolean {
    const userAgent = req.headers['user-agent'] || '';
    return /firefox/i.test(userAgent);
}

/**
 * Filters and validates IP patterns.
 * @param {string[]} entries - The list of IP patterns to validate
 * @param {(entry: string, message: string) => string} formatLog - The function to format the warning message for invalid entries
 * @returns {string[]} The list of valid IP patterns
 */
export function filterValidIpPatterns(entries: string[], formatLog: (entry: string, message: string) => string): string[] {
    const validEntries: string[] = [];

    if (!Array.isArray(entries)) {
        return validEntries;
    }

    for (const entry of entries) {
        try {
            // This will throw if the entry is not a valid IP or CIDR
            ipMatching.getMatch(entry);
            validEntries.push(entry);
        } catch (e) {
            if (typeof formatLog === 'function') {
                console.warn(formatLog(entry, (e as Error)?.message || 'Unknown error'));
            }
        }
    }

    return validEntries;
}

/**
 * Sets the Retry-After header on the response based on the rate limit information.
 * @param {import('express').Response} response Express response object
 * @param {RateLimiterRes} rateLimit The rate limit information from rate-limiter-flexible
 * @returns {import('express').Response} The response object with the Retry-After header set if applicable
 */
export function retryAfter(response: Response, rateLimit: RateLimiterRes): Response {
    if (response.headersSent || !(rateLimit instanceof RateLimiterRes)) {
        return response;
    }
    const retryAfter = Math.ceil(rateLimit.msBeforeNext / 1000);
    response.set('Retry-After', retryAfter.toString());
    return response;
}
