import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import express from 'express';

const state = {
    needsSetup: false,
    shouldRedirect: false,
};

jest.unstable_mockModule('../src/user-storage.ts', () => ({
    getEnableAccounts: () => true,
    needsSetup: async () => state.needsSetup,
}));

jest.unstable_mockModule('../src/user-auth.ts', () => ({
    shouldRedirectToLogin: () => state.shouldRedirect,
    tryAutoLogin: async () => false,
}));

const {
    buildWorkspaceRoutePath,
    createWorkspaceSessionStore,
    installWorkspaceRouteNavigator,
    navigateWorkspaceRoute,
    parseWorkspaceRoutePath,
} = await import('../app/stores/workspace-session-store.ts');
const { createWorkspacePageMiddleware } = await import('../src/user-pages.ts');

const tmpRoots = [];
afterEach(() => {
    for (const root of tmpRoots.splice(0)) {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

describe('phase 4 workspace route path codec & session store', () => {
    test('encodes and decodes root, character, and character+chat routes safely', () => {
        expect(buildWorkspaceRoutePath({ characterAvatar: null, chatId: null })).toBe('/');
        expect(buildWorkspaceRoutePath({ characterAvatar: '', chatId: 'ignored' })).toBe('/');
        expect(buildWorkspaceRoutePath({ characterAvatar: 'alice.png', chatId: null })).toBe('/c/alice.png');
        expect(buildWorkspaceRoutePath({
            characterAvatar: 'Aria & Bob.png',
            chatId: '角色 对话 #1 / 测试',
        })).toBe('/c/Aria%20%26%20Bob.png/%E8%A7%92%E8%89%B2%20%E5%AF%B9%E8%AF%9D%20%231%20%2F%20%E6%B5%8B%E8%AF%95');

        expect(parseWorkspaceRoutePath('/')).toEqual({ characterAvatar: null, chatId: null });
        expect(parseWorkspaceRoutePath('/c/alice.png')).toEqual({ characterAvatar: 'alice.png', chatId: null });
        expect(parseWorkspaceRoutePath('/c/alice.png/')).toEqual({ characterAvatar: 'alice.png', chatId: null });
        expect(parseWorkspaceRoutePath('/c/Aria%20%26%20Bob.png/%E8%A7%92%E8%89%B2%20%E5%AF%B9%E8%AF%9D%20%231%20%2F%20%E6%B5%8B%E8%AF%95?foo=1#bar')).toEqual({
            characterAvatar: 'Aria & Bob.png',
            chatId: '角色 对话 #1 / 测试',
        });
        expect(parseWorkspaceRoutePath('/c/%E0%A4%A')).toEqual({ characterAvatar: null, chatId: null });
        expect(parseWorkspaceRoutePath('/settings')).toEqual({ characterAvatar: null, chatId: null });
        expect(parseWorkspaceRoutePath('/c/alice.png/chat/extra')).toEqual({ characterAvatar: null, chatId: null });
    });

    test('manages workspace session selection, online status, hydration flag, and navigator dedup', () => {
        const store = createWorkspaceSessionStore();
        expect(store.getState()).toMatchObject({
            characterAvatar: null,
            characterIndex: null,
            chatId: null,
            onlineStatus: 'no_connection',
            routeHydrated: false,
        });

        store.getState().setSelection({ characterAvatar: 'alice.png', characterIndex: '0', chatId: 'chat-1' });
        expect(store.getState()).toMatchObject({
            characterAvatar: 'alice.png',
            characterIndex: '0',
            chatId: 'chat-1',
        });

        // Clearing avatar clears chatId & index atomically.
        store.getState().setSelection({ characterAvatar: '', characterIndex: '0', chatId: 'chat-1' });
        expect(store.getState()).toMatchObject({
            characterAvatar: null,
            characterIndex: null,
            chatId: null,
        });

        store.getState().setOnlineStatus('OpenAI Ready');
        store.getState().setRouteHydrated(true);
        expect(store.getState().onlineStatus).toBe('OpenAI Ready');
        expect(store.getState().routeHydrated).toBe(true);

        const navCalls = [];
        const uninstall = installWorkspaceRouteNavigator((to, options) => {
            navCalls.push([to, options]);
        });
        const originalWindow = globalThis.window;
        try {
            globalThis.window = { location: { pathname: '/c/alice.png/chat-1' } };
            navigateWorkspaceRoute({ characterAvatar: 'alice.png', chatId: 'chat-1' });
            expect(navCalls).toHaveLength(0);

            navigateWorkspaceRoute({ characterAvatar: 'alice.png', chatId: 'chat-2' }, { replace: true });
            expect(navCalls).toEqual([['/c/alice.png/chat-2', { replace: true }]]);
        } finally {
            uninstall();
            globalThis.window = originalWindow;
        }
    });
});

describe('phase 4 Express 5 workspace SPA routes', () => {
    beforeEach(() => {
        state.needsSetup = false;
        state.shouldRedirect = false;
    });

    async function withServer(distRoot, run) {
        const app = express();
        const middleware = createWorkspacePageMiddleware({ reactLoginDistRoot: distRoot });
        app.get('/', middleware);
        app.get('/c/:characterId', middleware);
        app.get('/c/:characterId/:chatId', middleware);
        const server = await new Promise(resolve => {
            const instance = http.createServer(app);
            instance.listen(0, '127.0.0.1', () => resolve(instance));
        });
        try {
            const url = `http://127.0.0.1:${server.address().port}`;
            await run(url);
        } finally {
            await new Promise(resolve => server.close(resolve));
        }
    }

    test('gates setup, login, missing build 503, and authenticated SPA document delivery across workspace routes', async () => {
        const distRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-phase4-dist-'));
        tmpRoots.push(distRoot);
        fs.writeFileSync(path.join(distRoot, 'index.html'), '<!doctype html><html><body><div id="root">workspace-spa</div></body></html>', 'utf8');

        await withServer(distRoot, async url => {
            for (const routePath of ['/', '/c/alice.png', '/c/alice.png/chat%201']) {
                const okResponse = await fetch(`${url}${routePath}`, { redirect: 'manual' });
                expect(okResponse.status).toBe(200);
                expect(await okResponse.text()).toContain('workspace-spa');
            }

            state.shouldRedirect = true;
            const loginRedirect = await fetch(`${url}/c/alice.png/chat-1?foo=bar`, { redirect: 'manual' });
            expect(loginRedirect.status).toBe(302);
            expect(loginRedirect.headers.get('location')).toBe('/login?foo=bar');

            state.needsSetup = true;
            const setupRedirect = await fetch(`${url}/c/alice.png`, { redirect: 'manual' });
            expect(setupRedirect.status).toBe(302);
            expect(setupRedirect.headers.get('location')).toBe('/setup');
        });

        state.needsSetup = false;
        state.shouldRedirect = false;
        const missingDist = fs.mkdtempSync(path.join(os.tmpdir(), 'emberdesk-phase4-missing-'));
        tmpRoots.push(missingDist);
        await withServer(missingDist, async url => {
            const unavailable = await fetch(`${url}/c/alice.png/chat-1`, { redirect: 'manual' });
            expect(unavailable.status).toBe(503);
            expect(await unavailable.text()).toContain('pnpm run build:react');
        });
    });
});
