import process from 'node:process';
import { color, getConfigValue } from './util.ts';
import type { Express, RequestHandler } from 'express';
import type { CommandLineArguments } from './command-line.ts';
import helmet from 'helmet';
import compression from 'compression';
import express from 'express';
import cors from 'cors';
import type { CorsOptions } from 'cors';
import { csrfSync } from 'csrf-sync';
import getWhitelistMiddleware from './middleware/whitelist.ts';
import accessLoggerMiddleware from './middleware/accessLogWriter.ts';
import hostWhitelistMiddleware from './middleware/hostWhitelist.ts';
import cookieSession from 'cookie-session';
import { getCookieSessionName, getCookieSecret, getSessionCookieAge } from './user-auth.ts';
import { setUserDataMiddleware } from './user-session.ts';

function registerCorsMiddleware(app: Express): void {
    const corsEnabled = getConfigValue('cors.enabled', true, 'boolean');
    if (!corsEnabled) {
        return;
    }

    const corsOrigin = getConfigValue('cors.origin', 'null');
    const corsMethods = getConfigValue('cors.methods', ['OPTIONS']);
    const corsAllowedHeaders = getConfigValue('cors.allowedHeaders', []);
    const corsExposedHeaders = getConfigValue('cors.exposedHeaders', []);
    const corsCredentials = getConfigValue('cors.credentials', false, 'boolean');
    const corsMaxAge = getConfigValue('cors.maxAge', null, 'number');

    const corsOptions: CorsOptions = {
        origin: corsOrigin,
        methods: corsMethods,
        credentials: corsCredentials,
    };
    if (Array.isArray(corsAllowedHeaders) && corsAllowedHeaders.length > 0) {
        corsOptions.allowedHeaders = corsAllowedHeaders;
    }
    if (Array.isArray(corsExposedHeaders) && corsExposedHeaders.length > 0) {
        corsOptions.exposedHeaders = corsExposedHeaders;
    }
    if (corsMaxAge !== null && Number.isInteger(corsMaxAge)) {
        corsOptions.maxAge = corsMaxAge;
    }
    app.use(cors(corsOptions));
}

async function registerAccessMiddleware(app: Express, cli: CommandLineArguments): Promise<void> {
    if (cli.whitelistMode) {
        const whitelistMiddleware = await getWhitelistMiddleware();
        app.use(whitelistMiddleware);
    }

    app.use(hostWhitelistMiddleware);

    if (cli.listen) {
        app.use(accessLoggerMiddleware());
    }

    app.use(cookieSession({
        name: getCookieSessionName(),
        sameSite: 'lax',
        httpOnly: true,
        maxAge: getSessionCookieAge(),
        secret: getCookieSecret(globalThis.DATA_ROOT),
    }));

    app.use(setUserDataMiddleware);
}

function registerCsrfMiddleware(app: Express, cli: CommandLineArguments): void {
    if (cli.disableCsrf) {
        console.warn('\nCSRF protection is disabled. This will make your server vulnerable to CSRF attacks.\n');
        app.get('/csrf-token', (_req, res) => {
            res.json({ 'token': 'disabled' });
        });
        return;
    }

    const csrfSyncProtection = csrfSync({
        getTokenFromState: (req) => {
            if (!req.session) {
                console.error('(CSRF error) getTokenFromState: Session object not initialized');
                return;
            }
            return req.session.csrfToken;
        },
        getTokenFromRequest: (req) => {
            return req.headers['x-csrf-token']?.toString();
        },
        storeTokenInState: (req, token) => {
            if (!req.session) {
                console.error('(CSRF error) storeTokenInState: Session object not initialized');
                return;
            }
            req.session.csrfToken = token;
        },
        skipCsrfProtection: (req) => {
            return cli.enableCorsProxy ? req.path.startsWith('/proxy/') : false;
        },
        size: 32,
    });

    app.get('/csrf-token', (req, res) => {
        res.json({ 'token': csrfSyncProtection.generateToken(req) });
    });

    csrfSyncProtection.invalidCsrfTokenError.message = color.red('Invalid CSRF token. Please refresh the page and try again.');
    csrfSyncProtection.invalidCsrfTokenError.stack = undefined;
    app.use(csrfSyncProtection.csrfSynchronisedProtection);
}

function hasHeaderInWriteHeadArgs(args: unknown[], headerName: string): boolean {
    const target = headerName.toLowerCase();
    const headersArg = typeof args[1] === 'string' ? args[2] : args[1];
    if (!headersArg || typeof headersArg !== 'object') {
        return false;
    }
    if (Array.isArray(headersArg)) {
        for (let i = 0; i < headersArg.length; i += 2) {
            if (typeof headersArg[i] === 'string' && headersArg[i].toLowerCase() === target) {
                return true;
            }
        }
        return false;
    }
    return Object.keys(headersArg).some(key => key.toLowerCase() === target);
}

export function responseTimeMiddleware(): RequestHandler {
    return (_req, res, next) => {
        const start = process.hrtime.bigint();
        const originalWriteHead = res.writeHead.bind(res) as typeof res.writeHead;
        let recorded = false;
        res.writeHead = function (...args: Parameters<typeof res.writeHead>) {
            if (!recorded) {
                recorded = true;
                if (!res.headersSent && !res.getHeader('X-Response-Time') && !hasHeaderInWriteHeadArgs(args, 'X-Response-Time')) {
                    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
                    res.setHeader('X-Response-Time', `${elapsedMs.toFixed(3)}ms`);
                }
            }
            return originalWriteHead(...args);
        } as typeof res.writeHead;
        next();
    };
}

export async function registerBaseMiddleware(app: Express, cli: CommandLineArguments): Promise<void> {
    app.use(helmet({
        contentSecurityPolicy: false,
    }));
    app.use(compression());
    app.use(responseTimeMiddleware());

    app.use(express.json({ limit: '500mb' }));
    app.use(express.urlencoded({ extended: true, limit: '500mb' }));
    app.use((request, _response, next) => {
        request.body ??= {};
        next();
    });

    registerCorsMiddleware(app);
    await registerAccessMiddleware(app, cli);
    registerCsrfMiddleware(app, cli);
}
