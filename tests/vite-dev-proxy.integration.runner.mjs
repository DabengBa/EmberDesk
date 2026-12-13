import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { once } from 'node:events';

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, resolveConfig } from 'vite';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configFile = path.join(repoRoot, 'vite.config.ts');
const backend = createHttpServer((req, res) => {
    if (req.url === '/api/identity') return res.end(JSON.stringify(req.headers));
    if (['/?dev-workspace=1', '/c/Example.png', '/c/Example.png/Chat%201?dev=1'].includes(req.url)) {
        res.setHeader('content-type', 'text/html');
        res.setHeader('x-observed-url', req.url);
        return res.end('<html>production build</html>');
    }
    if (req.url === '/?workspace=denied') {
        res.writeHead(302, { location: '/login?workspace=denied' });
        return res.end();
    }
    if (req.url === '/index.html?workspace=denied') {
        res.writeHead(404);
        return res.end();
    }
    if (req.url === '/?workspace=missing' || req.url === '/?workspace=outage') {
        res.writeHead(503, { 'content-type': 'text/plain' });
        return res.end(req.url.endsWith('missing')
            ? 'React workspace build is missing. Run "pnpm run build:react" and restart the server.'
            : 'unavailable');
    }
    if (req.url === '/not-a-page') {
        res.writeHead(404);
        return res.end();
    }
    if (req.url.startsWith('/settings') && !req.headers.cookie) {
        res.writeHead(302, { location: '/login' });
        return res.end();
    }
    if (/^\/(login|setup|settings)\/?(\?|$)/.test(req.url)) {
        if (req.headers['x-test-missing-build']) {
            const page = req.url.split(/[/?]/)[1];
            res.writeHead(503, { 'content-type': 'text/plain' });
            return res.end(`React ${page} build is missing. Run "pnpm run build:react" and restart the server.`);
        }
        if (req.headers['x-test-unavailable']) {
            res.writeHead(503, { 'content-type': 'text/plain' });
            return res.end('unavailable');
        }
        res.setHeader('content-type', 'text/html');
        return res.end('<html>production build</html>');
    }
    if (req.url === '/csrf-token') {
        res.setHeader('Set-Cookie', 'session=fixture; Path=/; HttpOnly');
        return res.end(JSON.stringify({ token: 'fixture-token' }));
    }
    if (req.url === '/api/check') {
        res.statusCode = req.headers.cookie === 'session=fixture'
            && req.headers['x-csrf-token'] === 'fixture-token' ? 204 : 403;
        return res.end();
    }
    res.end(`backend:${req.url}`);
});

const previousBackendOrigin = process.env.VITE_BACKEND_ORIGIN;
const previousDevPort = process.env.VITE_DEV_PORT;
let vite;
try {
    delete process.env.VITE_BACKEND_ORIGIN;
    delete process.env.VITE_DEV_PORT;
    const defaultConfig = await resolveConfig({ configFile, configLoader: 'runner' }, 'serve');
    assert.equal(defaultConfig.appType, 'mpa');
    assert.equal(defaultConfig.server.proxy['/api'].target, 'http://127.0.0.1:8000');

    for (const host of [true, '0.0.0.0', '::']) {
        await assert.rejects(
            () => createServer({ configFile, configLoader: 'runner', server: { host, port: 0 }, logLevel: 'silent' }),
            /must listen on a loopback address/,
        );
    }

    backend.listen(0, '127.0.0.1');
    await once(backend, 'listening');
    process.env.VITE_BACKEND_ORIGIN = `http://127.0.0.1:${backend.address().port}`;

    vite = await createServer({
        configFile,
        configLoader: 'runner',
        server: { port: 0, host: '127.0.0.1' },
        logLevel: 'silent',
    });
    await vite.listen();
    const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;

    async function fetchWorkspaceEntry(name, source, { hasDefault = false } = {}) {
        const entry = await fetch(`${origin}/react/login/workspace/${name}.js`);
        assert.match(entry.headers.get('content-type'), /javascript/);
        const defaultExport = hasDefault ? `export { default } from ${JSON.stringify(source)};\n` : '';
        assert.equal(await entry.text(), `export * from ${JSON.stringify(source)};\n${defaultExport}`);
        const canonical = await fetch(`${origin}${source}`);
        assert.equal(canonical.status, 200);
        assert.match(canonical.headers.get('content-type'), /javascript/);
        return canonical.text();
    }

    assert.match(await fetchWorkspaceEntry('drawer-domain', '/app/lib/workspace-drawer-domain.ts'), /createWorkspaceDrawerService/);
    assert.match(await fetchWorkspaceEntry('generation-compat', '/app/compat/workspace-generation-compat.js'), /\/app\/lib\/generation\/shared-state\.ts/);
    const generationSource = await fetchWorkspaceEntry('generation-service', '/app/lib/generation/service.ts');
    assert.match(generationSource, /\/app\/lib\/generation\/service-shell\.ts/);
    const generationShell = await fetch(`${origin}/app/lib/generation/service-shell.ts`);
    assert.equal(generationShell.status, 200);
    assert.match(await generationShell.text(), /from ["']\/scripts\/generation-shell-context\.js["']/);
    assert.match(generationSource, /\/app\/lib\/generation\/shared-state\.ts/);
    assert.match(await fetchWorkspaceEntry('generation-attempt', '/app/lib/generation/attempt-executor.ts'), /createGenerationLifecycleService/);
    const actionLoaderSource = await fetchWorkspaceEntry('action-loader', '/app/compat/workspace-action-loader.js');
    assert.match(actionLoaderSource, /from ["']\/scripts\/notifications\.js["']/);
    assert.match(actionLoaderSource, /export function showActionLoader/);
    assert.match(await fetchWorkspaceEntry('settings-runtime', '/app/lib/settings/runtime.js'), /saveSettingsDebounced/);
    assert.match(await fetchWorkspaceEntry('notifications', '/app/compat/workspace-notifications.js', { hasDefault: true }), /export default notifications/);

    const settingsRuntime = '/app/lib/settings/runtime.js';
    const settingsModule = await vite.environments.client.moduleGraph.getModuleByUrl(settingsRuntime);
    // Simulate Vite cache-busting this module after an edit in the dev server.
    settingsModule.lastHMRTimestamp = Date.now();
    const currentSettingsUrl = `${settingsRuntime}?t=${settingsModule.lastHMRTimestamp}`;
    const lifecycle = await (await fetch(`${origin}/app/lib/characters/lifecycle-ports.js`)).text();
    assert.ok(lifecycle.includes(`"${currentSettingsUrl}"`), 'Vite imports the current settings module');
    const settingsEntry = await (await fetch(`${origin}/react/login/workspace/settings-runtime.js`)).text();
    assert.equal(settingsEntry, `export * from ${JSON.stringify(currentSettingsUrl)};\n`);

    const csrf = await fetch(`${origin}/csrf-token`);
    assert.deepEqual(await csrf.json(), { token: 'fixture-token' });
    const cookie = csrf.headers.get('set-cookie').split(';')[0];
    const identity = await (await fetch(`${origin}/api/identity`, { headers: { 'remote-user': 'admin', 'x-authentik-username': 'admin', 'x-forwarded-for': '127.0.0.1', 'x-real-ip': '127.0.0.1' } })).json();
    assert.equal(identity['remote-user'], undefined);
    assert.equal(identity['x-authentik-username'], undefined);
    assert.equal(identity['x-forwarded-for'], undefined);
    assert.equal(identity['x-real-ip'], undefined);
    const protectedResponse = await fetch(`${origin}/api/check`, {
        method: 'POST',
        headers: { cookie, 'x-csrf-token': 'fixture-token' },
    });
    assert.equal(protectedResponse.status, 204);

    for (const requestPath of [
        '/lib.js',
        '/highlight-chunks/example-Abc_123.js',
        '/style.css',
        '/css/user.css',
        '/scripts/example.js',
        '/img/icon.png',
        '/webfonts/font.woff2',
        '/react/login/assets/app.js',
        '/User%20Avatars/avatar.png',
        '/thumbnail?type=avatar',
        '/oauth/callback?code=abc',
    ]) {
        assert.equal(await (await fetch(origin + requestPath)).text(), `backend:${requestPath}`);
    }
    for (const page of ['/login', '/setup', '/settings', '/settings/']) {
        const response = await fetch(`${origin}${page}?x=1`, { headers: { cookie: 'session=fixture' } });
        const html = await response.text();
        assert.equal(response.status, 200);
        assert.match(html, /\/app\/client\.tsx/);
        assert.match(html, /\/@vite\/client/);
    }
    for (const page of ['/login', '/setup', '/settings']) {
        const response = await fetch(`${origin}${page}/?x=1`, { headers: { cookie: 'session=fixture', 'x-test-missing-build': '1' } });
        assert.equal(response.status, 200);
        assert.match(response.headers.get('content-type'), /^text\/html/);
        assert.match(await response.text(), /\/app\/client\.tsx/);
    }
    const unavailable = await fetch(`${origin}/login`, { headers: { 'x-test-unavailable': '1' } });
    assert.equal(unavailable.status, 503);
    assert.equal(await unavailable.text(), 'unavailable');
    const denied = await fetch(`${origin}/settings`, { redirect: 'manual' });
    assert.equal(denied.status, 302);
    assert.equal(denied.headers.get('location'), '/login');
    assert.equal(await (await fetch(`${origin}/?test=1`)).text(), 'backend:/?test=1');
    const workspaceResponse = await fetch(`${origin}/?dev-workspace=1`);
    assert.equal(workspaceResponse.status, 200);
    assert.equal(workspaceResponse.headers.get('x-observed-url'), '/?dev-workspace=1');
    const workspace = await workspaceResponse.text();
    assert.match(workspace, /<div id="root"><\/div>/);
    assert.match(workspace, /\/app\/client\.tsx/);
    assert.match(workspace, /\/@vite\/client/);
    for (const chatPath of ['/c/Example.png', '/c/Example.png/Chat%201?dev=1']) {
        const response = await fetch(origin + chatPath);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('x-observed-url'), chatPath);
        assert.match(await response.text(), /\/app\/client\.tsx/);
    }
    assert.match(workspace, /\/@react-refresh/);
    const missingWorkspace = await fetch(`${origin}/?workspace=missing`);
    assert.equal(missingWorkspace.status, 200);
    assert.match(await missingWorkspace.text(), /\/app\/client\.tsx/);
    const workspaceOutage = await fetch(`${origin}/?workspace=outage`);
    assert.equal(workspaceOutage.status, 503);
    assert.equal(await workspaceOutage.text(), 'unavailable');
    const deniedWorkspace = await fetch(`${origin}/?workspace=denied`, { redirect: 'manual' });
    assert.equal(deniedWorkspace.status, 302);
    assert.equal(deniedWorkspace.headers.get('location'), '/login?workspace=denied');
    const retiredEntry = await fetch(`${origin}/index.html?workspace=denied`, { redirect: 'manual' });
    assert.equal(retiredEntry.status, 404);
    assert.equal(retiredEntry.headers.get('location'), null);
    for (const [panel, expectedExport] of [
        ['workspace-panels', /export function mount/],
        ['components/workspace/WorkspaceCharacterExternalImportDialog', /export function WorkspaceCharacterExternalImportDialog/],
    ]) {
        const module = await fetch(`${origin}/app/${panel}.tsx`);
        assert.equal(module.status, 200);
        assert.match(await module.text(), expectedExport);
    }
    const stylex = await fetch(`${origin}/virtual:stylex.css`);
    assert.equal(stylex.status, 200);
    assert.match(stylex.headers.get('content-type'), /^text\/css/);
    const sourceModule = await fetch(`${origin}/public/scripts/ui-locale.js`);
    assert.equal(sourceModule.status, 200);
    assert.notEqual(await sourceModule.text(), 'backend:/public/scripts/ui-locale.js');
    assert.equal((await fetch(`${origin}/not-a-page`, { headers: { accept: 'text/html' } })).status, 404);
    console.log('vite-dev-proxy: ok');
} finally {
    await vite?.close();
    if (backend.listening) await new Promise(resolve => backend.close(resolve));
    if (previousBackendOrigin === undefined) delete process.env.VITE_BACKEND_ORIGIN;
    else process.env.VITE_BACKEND_ORIGIN = previousBackendOrigin;
    if (previousDevPort === undefined) delete process.env.VITE_DEV_PORT;
    else process.env.VITE_DEV_PORT = previousDevPort;
}
