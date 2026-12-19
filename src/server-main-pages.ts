import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import express from 'express';
import type { Express } from 'express';
import type { CommandLineArguments } from './command-line.ts';
import { getUserUploadsPath } from './user-directories.ts';
import { requireLoginMiddleware } from './user-session.ts';
import { setupPublicEndpoints } from './server-startup.ts';
import { loginPageMiddleware, setupPageMiddleware, settingsPageMiddleware, workspacePageMiddleware } from './user-pages.ts';
import { getReactLoginServeMiddleware } from './middleware/react-login-serve.ts';
import cacheBuster from './middleware/cacheBuster.ts';
import userCssMiddleware from './middleware/userCss.ts';
import multerMonkeyPatch from './middleware/multerMonkeyPatch.ts';
import corsProxyMiddleware from './middleware/corsProxy.ts';
import { CORS_PROXY_ROUTE, OAUTH_CALLBACK_ROUTE, disabledCorsProxyMiddleware, oauthCallbackMiddleware } from './express-route-compat.ts';
import { getVersion } from './util.ts';
import { REACT_LOGIN_BASE_PATH } from './react-login-feature.ts';
import { router as usersPublicRouter } from './endpoints/users-public-routes.ts';

export function registerPageMiddleware(app: Express, cli: CommandLineArguments, publicRoot: string): void {
    // Retired public paths may have stale files on disk. Do not serve them or redirect to login.
    app.use((request, response, next) => {
        let pathname: string;
        try {
            pathname = decodeURIComponent(request.path);
        } catch {
            return next();
        }
        const normalized = path.posix.normalize(pathname.replaceAll('\\', '/')).toLowerCase();
        if (/^\/(?:index|login|setup)\.html\/?$/.test(normalized)
            || /^\/lib\.js\/?$/.test(normalized)
            || /^\/highlight-chunks(?:\/|$)/.test(normalized)
            || /^\/scripts\/(?:action-loader|character-lifecycle-service|chat-domain|chat-generation-auto-recovery|chat-generation-command-service|chat-generation-lifecycle|chat-message-commands|chat-message-reasoning-commands|chat-ops-service|chat-regenerate|notifications)\.js\/?$/.test(normalized)
            || /^\/scripts\/extensions\/third-party(?:\/|$)/.test(normalized)) {
            return response.sendStatus(404);
        }
        return next();
    });

    // Host the workspace SPA entry across root and semantic character/chat routes.
    app.get('/', cacheBuster.middleware, workspacePageMiddleware);
    app.get('/c/:characterId', cacheBuster.middleware, workspacePageMiddleware);
    app.get('/c/:characterId/:chatId', cacheBuster.middleware, workspacePageMiddleware);

    // Callback endpoint for OAuth PKCE flows (e.g. OpenRouter)
    app.get(OAUTH_CALLBACK_ROUTE, oauthCallbackMiddleware);

    // Host setup page (first-time admin account creation)
    app.get('/setup', setupPageMiddleware);

    // Host login page
    app.get('/login', loginPageMiddleware);

    // Host settings route
    app.get('/settings', settingsPageMiddleware);

    // Host frontend assets
    app.use(REACT_LOGIN_BASE_PATH, getReactLoginServeMiddleware());
    app.use(userCssMiddleware);
    app.use(express.static(publicRoot, {}));

    // Public API
    app.use('/api/users', usersPublicRouter);
    setupPublicEndpoints(app);
}

export function registerAuthenticatedMiddleware(app: Express, cli: CommandLineArguments): void {
    // Everything below this line requires authentication
    app.use(requireLoginMiddleware);
    app.post('/api/ping', (request, response) => {
        if (request.query.extend && request.session) {
            request.session.touch = Date.now();
        }

        response.sendStatus(204);
    });

    if (cli.enableCorsProxy) {
        app.use(CORS_PROXY_ROUTE, corsProxyMiddleware);
    } else {
        app.use(CORS_PROXY_ROUTE, disabledCorsProxyMiddleware);
    }

    // File uploads
    const storage = multer.diskStorage({
        destination(request, _file, callback) {
            const directories = request.user?.directories;
            if (!directories) return callback(new Error('Upload requires a user directory'), '');
            const uploadsPath = getUserUploadsPath(directories);
            fs.mkdir(uploadsPath, { recursive: true }, error => callback(error, uploadsPath));
        },
    });
    app.use(multer({ storage, limits: { fieldSize: 500 * 1024 * 1024 } }).single('avatar'));
    app.use(multerMonkeyPatch);

    app.get('/version', async function (_, response) {
        const data = await getVersion();
        response.send(data);
    });
}
