const baseUrl = () => process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8000';
const FALLBACK_USER = process.env.PLAYWRIGHT_USER ?? 'playwright-e2e';
const FALLBACK_PASSWORD = process.env.PLAYWRIGHT_PASSWORD ?? 'playwright';
const LEGACY_TEST_PASSWORD = 'test123';

async function pageFetchJson(page, url, init = {}) {
    return page.evaluate(async ({ targetUrl, requestInit }) => {
        const response = await fetch(targetUrl, requestInit);
        const text = await response.text();
        let json = null;

        if (text) {
            try {
                json = JSON.parse(text);
            } catch {
                json = null;
            }
        }

        return {
            ok: response.ok,
            status: response.status,
            json,
        };
    }, { targetUrl: url, requestInit: init });
}

function isAppShellPath(pathname) {
    return pathname !== '/login' && pathname !== '/setup';
}

async function isOnAppOrigin(page) {
    try {
        const currentUrl = page.url();
        if (!currentUrl || currentUrl === 'about:blank') {
            return false;
        }
        const current = new URL(currentUrl);
        const base = new URL(baseUrl());
        return current.origin === base.origin && isAppShellPath(current.pathname);
    } catch {
        return false;
    }
}

async function isAppReady(page) {
    try {
        return await page.evaluate(() => Number.isFinite(window.__emberDeskStartup?.appReadyAtMs));
    } catch {
        return false;
    }
}

async function waitForAppReady(page) {
    await page.waitForFunction(
        () => Number.isFinite(window.__emberDeskStartup?.appReadyAtMs),
        undefined,
        { timeout: 120_000 },
    );
}

async function tryFastApiLogin(page, origin) {
    try {
        const csrfResponse = await page.request.get(`${origin}/csrf-token`);
        if (!csrfResponse.ok()) {
            return false;
        }
        const csrfPayload = await csrfResponse.json().catch(() => null);
        const csrfToken = csrfPayload?.token ?? csrfPayload?.data?.token ?? null;
        const loginResponse = await page.request.post(`${origin}/api/users/login`, {
            headers: {
                'Content-Type': 'application/json',
                ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
            },
            data: { handle: FALLBACK_USER, password: FALLBACK_PASSWORD },
        });
        return loginResponse.ok();
    } catch {
        return false;
    }
}

async function ensureSession(page) {
    if (page.__emberDeskReady && isAppShellPath(new URL(page.url()).pathname)) {
        return;
    }
    // Prefer waiting out an in-flight same-origin boot (e.g. after page.reload)
    // instead of issuing another full document load. A second navigation aborts
    // the unbundled module waterfall and can trip Chromium
    // net::ERR_INSUFFICIENT_RESOURCES under React panel assets + authoring panels.
    if (await isOnAppOrigin(page)) {
        if (await isAppReady(page)) {
            return;
        }
        try {
            await waitForAppReady(page);
            return;
        } catch {
            // Fall through to full bootstrap when the in-flight page never becomes ready.
        }
    }

    const targetUrl = baseUrl();
    // Skip API login when the BrowserContext already carries a session cookie
    // from globalSetup storageState; otherwise authenticate before the first
    // navigation so page.goto('/') lands straight on the app shell.
    const existingCookies = await page.context().cookies(targetUrl).catch(() => []);
    if (!existingCookies.some(cookie => cookie.name.startsWith('session-'))) {
        await tryFastApiLogin(page, new URL(targetUrl).origin);
    }

    await page.goto(targetUrl);

    // Single-user mode (enableUserAccounts: false) serves the app shell
    // directly — no login or setup endpoints are active.
    const landedPath = new URL(page.url()).pathname;
    if (landedPath !== '/login' && landedPath !== '/setup') {
        await waitForAppReady(page);
        return;
    }

    const setupModeResponse = await pageFetchJson(page, '/api/users/setup-mode');
    const mode = setupModeResponse.json?.mode;

    const getJsonHeaders = async () => {
        const csrfTokenResponse = await pageFetchJson(page, '/csrf-token');
        const csrfPayload = csrfTokenResponse.json;
        const csrfToken = csrfPayload?.token ?? csrfPayload?.data?.token ?? null;

        return {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
        };
    };

    const listUsers = async () => {
        const usersResponse = await pageFetchJson(page, '/api/users/list', {
            method: 'POST',
            headers: await getJsonHeaders(),
        });

        if (!usersResponse.ok || usersResponse.status === 204) {
            return [];
        }
        return usersResponse.json ?? [];
    };

    const loginKnownUser = async (existingUsers) => {
        const usersByHandle = new Map(existingUsers.map(user => [user.handle, user]));
        const candidates = [
            ...existingUsers.filter(user => !user.password).map(user => ({ handle: user.handle, password: '' })),
            { handle: FALLBACK_USER, password: FALLBACK_PASSWORD },
            { handle: 'default-user', password: LEGACY_TEST_PASSWORD },
            { handle: 'admin', password: FALLBACK_PASSWORD },
            { handle: 'default-user', password: FALLBACK_PASSWORD },
        ].filter(({ handle }) => !usersByHandle.size || usersByHandle.has(handle));

        const attempted = new Set();
        for (const { handle, password } of candidates) {
            const attemptKey = `${handle}\0${password}`;
            if (attempted.has(attemptKey)) {
                continue;
            }
            attempted.add(attemptKey);

            const loginResponse = await pageFetchJson(page, '/api/users/login', {
                method: 'POST',
                headers: await getJsonHeaders(),
                body: JSON.stringify({ handle, password }),
            });
            if (loginResponse.ok) {
                return true;
            }
        }

        return false;
    };

    const setupFallbackUser = async (data = { handle: FALLBACK_USER, password: FALLBACK_PASSWORD }) => {
        const setupResponse = await pageFetchJson(page, '/api/users/setup', {
            method: 'POST',
            headers: await getJsonHeaders(),
            body: JSON.stringify(data),
        });
        return setupResponse;
    };

    let authenticated = false;

    if (mode === 'set-password') {
        const setupResponse = await setupFallbackUser({ password: FALLBACK_PASSWORD });
        if (setupResponse.ok) {
            authenticated = true;
        } else {
            authenticated = await loginKnownUser(await listUsers());
        }

        if (!authenticated) {
            throw new Error(`Failed to set password for existing user: HTTP ${setupResponse.status}`);
        }
    } else {
        const existingUsers = await listUsers();

        if (existingUsers.length === 0) {
            const setupResponse = await setupFallbackUser();
            if (setupResponse.ok) {
                authenticated = true;
            } else if ([403, 409].includes(setupResponse.status)) {
                authenticated = await loginKnownUser(await listUsers());
            }

            if (!authenticated) {
                throw new Error(`Unable to create or authenticate ${FALLBACK_USER}: HTTP ${setupResponse.status}`);
            }
        } else {
            authenticated = await loginKnownUser(existingUsers);

            if (!authenticated) {
                const setupResponse = await setupFallbackUser();
                if (!setupResponse.ok) {
                    throw new Error(`Unable to authenticate an E2E user or create ${FALLBACK_USER}: HTTP ${setupResponse.status}`);
                }
                authenticated = true;
            }
        }
    }

    await page.goto(baseUrl());
    const path = new URL(page.url()).pathname;
    if (path === '/login' || path === '/setup') {
        throw new Error(`E2E authentication did not reach the app shell; current path is ${path}`);
    }
    await waitForAppReady(page);
}

export const testSetup = {
    /**
     * Navigates to the home page without waiting for the workspace to load.
     * @param {Object} params
     * @param {import('@playwright/test').Page} params.page
     */
    goST: async ({ page }) => {
        await page.goto('/');
    },

    /**
     * Seeds a character chat through the canonical save route. Direct JSONL
     * writes are only import surfaces once chats serve canonical reads, so
     * mid-process fixtures must go through the real write path to become
     * authoritative for the current session.
     * @param {Object} params
     * @param {import('@playwright/test').Page} params.page
     * @param {string} params.characterName Character display name (ch_name)
     * @param {string} params.avatarUrl Character avatar filename (e.g. 'dev-character-001.png')
     * @param {string} params.fileName Chat file name without .jsonl
     * @param {object[]} params.chat Chat payload — [header, ...messages]
     */
    saveCharacterChat: async ({ page, characterName, avatarUrl, fileName, chat }) => {
        const result = await page.evaluate(async ({ body }) => {
            const csrfPayload = await fetch('/csrf-token')
                .then(response => response.json())
                .catch(() => null);
            const csrfToken = csrfPayload?.token ?? csrfPayload?.data?.token ?? null;
            const headers = {
                'Content-Type': 'application/json',
                ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
            };
            const current = await fetch('/api/chats/get', {
                method: 'POST', headers,
                body: JSON.stringify({ avatar_url: body.avatar_url, file_name: body.file_name }),
            });
            if (!current.ok) {
                return { ok: false, status: current.status, text: await current.text() };
            }
            const version = current.headers.get('X-Chat-Version');
            const payload = await current.json();
            if (!version && Array.isArray(payload)) {
                throw new Error('Chat exists but its version is unavailable');
            }
            const response = await fetch('/api/chats/save', {
                method: 'POST',
                headers,
                body: JSON.stringify({ ...body, ...(version ? { version } : { create: true }), operationId: crypto.randomUUID() }),
            });
            return { ok: response.ok, status: response.status, text: await response.text() };
        }, {
            body: {
                ch_name: characterName,
                file_name: fileName,
                avatar_url: avatarUrl,
                chat,

            },
        });
        if (!result.ok) {
            throw new Error(`Seeding chat "${fileName}" failed: HTTP ${result.status} ${result.text}`);
        }
    },

    /**
     * Ensures a usable local session exists and waits for the application to finish loading.
     * This removes the dependency on the local default-user/test123 account while preserving the existing test contract.
     * @param {Object} params
     * @param {import('@playwright/test').Page} params.page
     */
    awaitST: async ({ page }) => {
        await ensureSession(page);
    },
};
