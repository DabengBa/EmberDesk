import { record } from '../runtime-log.ts';
import path from 'node:path';
import fs from 'node:fs';
import process from 'node:process';
import dns from 'node:dns';
import ipMatching from '../ip-matching.ts';
import { filterValidIpPatterns, getIpFromRequest, getRealOrForwardedIp } from '../express-common.ts';
import type { RequestHandler } from 'express';
import { color, getConfigValue, safeReadFileSync } from '../util.ts';

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#x27;');
}

let isDockerCached: boolean | undefined;

function isDocker(): boolean {
    if (isDockerCached !== undefined) {
        return isDockerCached;
    }
    const hasDockerEnv = () => {
        try {
            fs.statSync('/.dockerenv');
            return true;
        } catch {
            return false;
        }
    };
    const hasDockerCGroup = () => {
        try {
            return fs.readFileSync('/proc/self/cgroup', 'utf8').includes('docker');
        } catch {
            return false;
        }
    };
    const hasDockerMountInfo = () => {
        try {
            return fs.readFileSync('/proc/self/mountinfo', 'utf8').includes('/docker/containers/');
        } catch {
            return false;
        }
    };
    isDockerCached = hasDockerEnv() || hasDockerCGroup() || hasDockerMountInfo();
    return isDockerCached;
}

const enableForwardedWhitelist = !!getConfigValue('enableForwardedWhitelist', false, 'boolean');
const whitelistDockerHosts = !!getConfigValue('whitelistDockerHosts', true, 'boolean');

function hasEffectiveLegacyWhitelist(): boolean {
    try {
        // A successful read formerly replaced the config list, even for a zero-byte file.
        fs.readFileSync(path.join(process.cwd(), 'whitelist.txt'));
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            console.warn(color.yellow(`Failed to read whitelist.txt: ${(error as Error).message}`));
        }
        return false;
    }
}

/**
 * Resolves the IP addresses of Docker hostnames and adds them to the whitelist.
 * @returns {Promise<void>} Promise that resolves when the Docker hostnames are resolved
 */
async function addDockerHostsToWhitelist(whitelist: string[]): Promise<void> {
    if (!whitelistDockerHosts || !isDocker()) {
        return;
    }

    const whitelistHosts = ['host.docker.internal', 'gateway.docker.internal'];

    for (const entry of whitelistHosts) {
        try {
            const result = await dns.promises.lookup(entry);
            record('whitelist', `Resolved whitelist hostname ${color.green(entry)} to IPv${result.family} address ${color.green(result.address)}`);
            whitelist.push(result.address);
        } catch (e) {
            console.warn(`Failed to resolve whitelist hostname ${color.red(entry)}: ${(e as Error).message}`);
        }
    }
}

/**
 * Returns a middleware function that checks if the client IP is in the whitelist.
 * @returns {Promise<import('express').RequestHandler>} Promise that resolves to the middleware function
 */
export default async function getWhitelistMiddleware(): Promise<RequestHandler> {
    if (hasEffectiveLegacyWhitelist()) {
        throw new Error('whitelist.txt has been retired. Move its effective entries into the whitelist array in config.jsonc (replacing, not merging, the old array), then archive whitelist.txt outside the server directory.');
    }
    const whitelist = filterValidIpPatterns(getConfigValue('whitelist', []), (entry, message) => `${color.red('Warning')}: Ignoring invalid whitelist entry ${color.yellow(entry)} - ${message}`);
    const forbiddenTemplate = String(safeReadFileSync(path.join(globalThis.DATA_ROOT, '_errors', 'forbidden-by-whitelist.html')) ?? '');
    const renderForbiddenWebpage = (ipDetails: string): string =>
        forbiddenTemplate.replaceAll('{{ipDetails}}', () => escapeHtml(ipDetails));

    const noLogPaths = [
        '/favicon.ico',
    ];

    await addDockerHostsToWhitelist(whitelist);

    return function (req, res, next) {
        const clientIp = getIpFromRequest(req);
        const forwardedIp = enableForwardedWhitelist && getRealOrForwardedIp(req);
        const userAgent = req.headers['user-agent'];

        /**
         * Checks if an IP address matches any entry in the whitelist.
         * @param {string[]} whitelist - The list of whitelisted IPs/CIDRs
         * @param {string} ip - The IP address to check
         * @returns {boolean} True if the IP matches any whitelist entry
         */
        function isIPInWhitelist(whitelist: string[], ip: string): boolean {
            return whitelist.some(x => ipMatching.matches(ip, ipMatching.getMatch(x)));
        }

        //clientIp = req.connection.remoteAddress.split(':').pop();
        if (!isIPInWhitelist(whitelist, clientIp)
            || (forwardedIp && !isIPInWhitelist(whitelist, forwardedIp))
        ) {
            // Log the connection attempt with real IP address
            const ipDetails = forwardedIp
                ? `${clientIp} (forwarded from ${forwardedIp})`
                : clientIp;

            if (!noLogPaths.includes(req.path)) {
                console.warn(
                    color.red(
                        `Blocked connection from ${ipDetails}; User Agent: ${userAgent}\n\tTo allow this connection, add its IP address to the whitelist or disable whitelist mode by editing config.jsonc in the root directory of your EmberDesk installation.\n`,
                    ),
                );
            }

            return res.status(403).send(renderForbiddenWebpage(ipDetails));
        }
        next();
    };
}
