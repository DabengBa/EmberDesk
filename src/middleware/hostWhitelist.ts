import net from 'node:net';
import path from 'node:path';
import { color, getConfigValue, safeReadFileSync } from '../util.ts';
import type { Request, Response, NextFunction } from 'express';

const knownHosts = new Set<string | undefined>();
const maxKnownHosts = 1000;

const isFileOrExtensionProtocolRE = /^(?:file|.+-extension):/i;
const allowedHostCache = new WeakMap<readonly string[], Set<string>>();

type ExtractedHost =
    | { type: 'invalid' }
    | { type: 'ipv4' }
    | { type: 'ipv6' }
    | { type: 'hostname'; value: string };

const validPortSuffixRE = /^:\d+$/;

function extractHostNameFromHostHeader(hostHeader: string): ExtractedHost {
    const trimmedHost = hostHeader.trim();
    if (!trimmedHost) return { type: 'invalid' };
    if (trimmedHost[0] === '[') {
        const endIpv6 = trimmedHost.indexOf(']');
        if (endIpv6 < 0) return { type: 'invalid' };
        const suffix = trimmedHost.slice(endIpv6 + 1);
        if (suffix !== '' && !validPortSuffixRE.test(suffix)) return { type: 'invalid' };
        return net.isIP(trimmedHost.slice(1, endIpv6)) === 6 ? { type: 'ipv6' } : { type: 'invalid' };
    }
    const colonPos = trimmedHost.indexOf(':');
    if (colonPos !== -1 && !validPortSuffixRE.test(trimmedHost.slice(colonPos))) {
        return { type: 'invalid' };
    }
    const hostname = colonPos === -1 ? trimmedHost : trimmedHost.slice(0, colonPos);
    if (!hostname) return { type: 'invalid' };
    if (net.isIP(hostname) === 4) return { type: 'ipv4' };
    return {
        type: 'hostname',
        value: hostname.toLowerCase().replace(/\.$/, ''),
    };
}

function isHostAllowedInternal(hostHeader: string, allowedHosts: readonly string[]): boolean {
    if (isFileOrExtensionProtocolRE.test(hostHeader)) return true;
    const extracted = extractHostNameFromHostHeader(hostHeader);
    if (extracted.type === 'invalid') return false;
    if (extracted.type === 'ipv4' || extracted.type === 'ipv6') return true;
    const hostname = extracted.value;
    if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
    for (const rawAllowedHost of allowedHosts) {
        const allowedHost = rawAllowedHost.toLowerCase().replace(/\.$/, '');
        if (allowedHost === hostname) return true;
        if (allowedHost[0] === '.' && (allowedHost.slice(1) === hostname || hostname.endsWith(allowedHost))) return true;
    }
    return false;
}

/**
 * Checks whether the Host header value is permitted against the configured allowed hosts list.
 */
export function isHostAllowed(hostHeader: string | undefined, allowedHosts: readonly string[]): boolean {
    if (hostHeader === undefined) return true;
    let cachedAllowedHosts: Set<string> | undefined;
    if (Object.isFrozen(allowedHosts)) {
        cachedAllowedHosts = allowedHostCache.get(allowedHosts);
        if (!cachedAllowedHosts) {
            cachedAllowedHosts = new Set<string>();
            allowedHostCache.set(allowedHosts, cachedAllowedHosts);
        }
        if (cachedAllowedHosts.has(hostHeader)) return true;
    }
    const result = isHostAllowedInternal(hostHeader, allowedHosts);
    if (cachedAllowedHosts && result && cachedAllowedHosts.size < maxKnownHosts) {
        cachedAllowedHosts.add(hostHeader);
    }
    return result;
}

type HostValidationOptions = {
    allowedHosts: readonly string[];
    generateErrorMessage?: (hostname: string) => string;
    errorResponseContentType?: string;
};

/**
 * Creates Express middleware that blocks requests whose Host header is not in `allowedHosts`.
 */
export function createHostValidationMiddleware(options: HostValidationOptions) {
    return function hostValidation(req: Request, res: Response, next: NextFunction) {
        const hostHeader = req.headers.host;
        if (!isHostAllowed(hostHeader, options.allowedHosts)) {
            const hostname = hostHeader?.replace(/:\d+$/, '') ?? '';
            const errorMessage = options.generateErrorMessage?.(hostname)
                ?? `Blocked request. This host (${JSON.stringify(hostname)}) is not allowed.`;
            res.writeHead(403, { 'Content-Type': options.errorResponseContentType ?? 'text/plain' });
            res.end(errorMessage);
            return;
        }
        next();
    };
}

const hostWhitelistEnabled = !!getConfigValue('hostWhitelist.enabled', false);
const hostWhitelist: readonly string[] = Object.freeze(getConfigValue('hostWhitelist.hosts', []));
const hostWhitelistScan = !!getConfigValue('hostWhitelist.scan', false, 'boolean');

const validationMiddleware = createHostValidationMiddleware({
    allowedHosts: hostWhitelist,
    generateErrorMessage: () => safeReadFileSync(path.join(globalThis.DATA_ROOT, '_errors', 'host-not-allowed.html'))?.toString() ?? '',
    errorResponseContentType: 'text/html',
});

/**
 * Middleware to validate remote hosts.
 * Useful to protect against DNS rebinding attacks.
 * @param {import('express').Request} req Request
 * @param {import('express').Response} res Response
 * @param {import('express').NextFunction} next Next middleware
 */
export default function hostWhitelistMiddleware(req: Request, res: Response, next: NextFunction) {
    const hostValue = req.headers.host;
    if (hostWhitelistScan && !isHostAllowed(hostValue, hostWhitelist) && !knownHosts.has(hostValue) && knownHosts.size < maxKnownHosts) {
        const isFirstWarning = knownHosts.size === 0;
        console.warn(color.red('Request from untrusted host:'), hostValue);
        console.warn(`If you trust this host, you can add it to ${color.yellow('hostWhitelist.hosts')} in config.jsonc`);
        if (!hostWhitelistEnabled && isFirstWarning) {
            console.warn(`To protect against host spoofing, consider setting ${color.yellow('hostWhitelist.enabled')} to true`);
        }
        if (isFirstWarning) {
            console.warn(`To disable this warning, set ${color.yellow('hostWhitelist.scan')} to false`);
        }
        knownHosts.add(hostValue);
    }

    if (!hostWhitelistEnabled) {
        return next();
    }

    return validationMiddleware(req, res, next);
}
