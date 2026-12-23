import { isIP } from 'node:net';
import ipMatching from 'ip-matching';
import { RateLimiterRes } from 'rate-limiter-flexible';
import type { Request, Response } from 'express';
import { getConfigValue } from './util.ts';

const ipv4MappedDottedRE = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const ipv4MappedHexRE = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;

/**
 * Normalizes a client IP string, unwrapping IPv4-mapped IPv6 addresses (e.g. `::ffff:127.0.0.1` -> `127.0.0.1`).
 */
export function normalizeClientIp(rawIp: string): string {
    const trimmed = rawIp.trim();
    const zoneIndex = trimmed.indexOf('%');
    const addr = zoneIndex === -1 ? trimmed : trimmed.slice(0, zoneIndex);
    const mappedDotted = ipv4MappedDottedRE.exec(addr);
    if (mappedDotted && isIP(mappedDotted[1]) === 4) {
        return mappedDotted[1];
    }
    const mappedHex = ipv4MappedHexRE.exec(addr);
    if (mappedHex) {
        const hi = Number.parseInt(mappedHex[1], 16);
        const lo = Number.parseInt(mappedHex[2], 16);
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
