import { Readable } from 'node:stream';
import { Buffer } from 'node:buffer';
import { promises as dnsPromise } from 'node:dns';
import os from 'node:os';

/**
 * Pipe a fetch() response to an Express.js Response, including status code.
 * @param {import('node-fetch').Response} from The Fetch API response to pipe from.
 * @param {import('express').Response} to The Express response to pipe to.
 * @param {{onChunk?: (chunk: Buffer|string) => void, onComplete?: () => void, onError?: (error: unknown) => void}} [options] Optional observers.
 *   `onChunk` sees every byte batch the pipe forwards; it never alters the
 *   stream. Omit it to keep the plain pipe behavior.
 * @returns {Promise<void>}
 */
export async function forwardFetchResponse(from: import('node-fetch').Response, to: import('express').Response, options: { onChunk?: (chunk: Buffer | string) => void; onComplete?: () => void; onError?: (error: unknown) => void; } = {}) {
    const observe = (name: keyof typeof options, value?: unknown) => {
        try { (options[name] as ((value?: unknown) => void) | undefined)?.(value); } catch { /* Diagnostics must not affect transport. */ }
    };
    let statusCode = from.status;
    let statusText = from.statusText;

    // Avoid sending 401 responses as they reset the client Basic auth.
    // This can produce an interesting artifact as "400 Unauthorized", but it's not out of spec.
    // https://www.rfc-editor.org/rfc/rfc9110.html#name-overview-of-status-codes
    // "The reason phrases listed here are only recommendations -- they can be replaced by local
    //  equivalents or left out altogether without affecting the protocol."
    if (statusCode === 401) {
        statusCode = 400;
    }

    to.statusCode = statusCode;
    to.statusMessage = statusText;

    if (!from.ok) {
        try {
            const rawErrorText = await from.text();
            observe('onChunk', rawErrorText);
            observe('onComplete');
            const detail = rawErrorText || 'Unknown error occurred';

            console.warn(`Streaming request failed with status ${from.status} ${statusText}: ${detail}`);
            to.end(rawErrorText, 'utf-8');
        } catch (error) {
            observe('onError', error);
            console.warn(`Streaming request failed with status ${from.status} ${statusText}: Unknown error occurred`, error);
            to.end();
        }

        return;
    }

    if (from.body && to.socket) {
        const body = from.body;
        let settled = false;
        const onData = (chunk: Buffer | string) => observe('onChunk', chunk);
        const cleanup = () => {
            body.off('data', onData);
            body.off('end', onEnd);
            body.off('error', finish);
            body.off('close', onBodyClose);
            to.off('close', onClientClose);
        };
        const finish = (error?: Error) => {
            if (settled) {
                return;
            }
            settled = true;
            // A terminal event owns cleanup, even when diagnostics throw.
            cleanup();
            observe(error ? 'onError' : 'onComplete', error);
            if (error) {
                if (body instanceof Readable) {
                    body.destroy();
                }
                // Do not disguise a truncated upstream reply as a normal EOF.
                to.destroy(error);
            } else {
                to.end();
            }
        };
        const onEnd = () => finish();
        const onBodyClose = () => {
            if (!(body as Readable).readableEnded) {
                finish(new Error('Upstream closed prematurely'));
            }
        };
        const onClientClose = () => finish(new Error('aborted'));
        // Observe passively: pipe still owns flow control and backpressure.
        body.on('data', onData);
        body.once('end', onEnd);
        body.once('error', error => finish(error));
        body.once('close', onBodyClose);
        to.once('close', onClientClose);
        body.pipe(to);
    } else {
        observe('onComplete');
        to.end();
    }
}

/**
 * Checks if the string is a valid URL.
 * @param {string} url String to check
 * @returns {boolean} If the URL is valid
 */
export function isValidUrl(url: string) {
    try {
        new URL(url);
        return true;
    } catch {
        return false;
    }
}

/**
 * removes starting `[` or ending `]` from hostname.
 * @param {string} hostname hostname to use
 * @returns {string} hostname plus the modifications
 */
export function urlHostnameToIPv6(hostname: string) {
    if (hostname.startsWith('[')) {
        hostname = hostname.slice(1);
    }
    if (hostname.endsWith(']')) {
        hostname = hostname.slice(0, -1);
    }
    return hostname;
}

/**
 * Test if can resolve a dns name.
 * @param {string} name Domain name to use
 * @param {boolean} useIPv6 If use IPv6
 * @param {boolean} useIPv4 If use IPv4
 * @returns Promise<boolean> If the URL is valid
 */
export async function canResolve(name: string, useIPv6: boolean = true, useIPv4: boolean = true) {
    try {
        let v6Resolved = false;
        let v4Resolved = false;

        if (useIPv6) {
            try {
                await dnsPromise.resolve6(name);
                v6Resolved = true;
            } catch {
                v6Resolved = false;
            }
        }

        if (useIPv4) {
            try {
                await dnsPromise.resolve(name);
                v4Resolved = true;
            } catch {
                v4Resolved = false;
            }
        }

        return v6Resolved || v4Resolved;
    } catch {
        return false;
    }
}

/**
 * Checks the network interfaces to determine the presence of IPv6 and IPv4 addresses.
 *
 * @typedef {object} IPQueryResult
 * @property {boolean} hasIPv6Any - Whether the computer has any IPv6 address, including (`::1`).
 * @property {boolean} hasIPv4Any - Whether the computer has any IPv4 address, including (`127.0.0.1`).
 * @property {boolean} hasIPv6Local - Whether the computer has local IPv6 address (`::1`).
 * @property {boolean} hasIPv4Local - Whether the computer has local IPv4 address (`127.0.0.1`).
 * @returns {Promise<IPQueryResult>} A promise that resolves to an array containing:
 */
export async function getHasIP() {
    let hasIPv6Any = false;
    let hasIPv6Local = false;

    let hasIPv4Any = false;
    let hasIPv4Local = false;

    const interfaces = os.networkInterfaces();

    for (const iface of Object.values(interfaces)) {
        if (iface === undefined) {
            continue;
        }

        for (const info of iface) {
            if (info.family === 'IPv6') {
                hasIPv6Any = true;
                if (info.address === '::1') {
                    hasIPv6Local = true;
                }
            }

            if (info.family === 'IPv4') {
                hasIPv4Any = true;
                if (info.address === '127.0.0.1') {
                    hasIPv4Local = true;
                }
            }
            if (hasIPv6Any && hasIPv4Any && hasIPv6Local && hasIPv4Local) break;
        }
        if (hasIPv6Any && hasIPv4Any && hasIPv6Local && hasIPv4Local) break;
    }

    return { hasIPv6Any, hasIPv4Any, hasIPv6Local, hasIPv4Local };
}
