import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
import { createServer } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import { testSetup } from './frontend/frontent-test-utils.js';

const chatName = 'Dev Character 001 Session 01';

async function openChat(page, name) {
    await page.evaluate(async next => (await window.__emberDeskTest.load('st-context')).getContext().openCharacterChat(next), name);
    await expect.poll(() => page.evaluate(async next => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { getComposerSnapshot } = await window.__emberDeskTest.load('foundation');
        const { getCurrentChatGenerationTarget } = await window.__emberDeskTest.load('chat-ops');
        const context = getContext();
        const avatar = context.characters[context.characterId]?.avatar;
        const target = getCurrentChatGenerationTarget();
        return target?.file_name === next && Boolean(target.version) && context.getCurrentChatId() === next
            && getComposerSnapshot().contextKey === JSON.stringify([avatar ?? null, next]);
    }, name)).toBe(true);
}

async function sendAndGetChatId(page) {
    const created = page.waitForResponse(response => response.url().endsWith('/api/chats/generation/create'), { timeout: 10_000 });
    await page.locator('#send_but').click();
    const response = await created;
    expect(response.status()).toBe(202);
    const { chatId } = await response.json();
    expect(chatId).toMatch(/^chat-session-/);
    return chatId;
}

async function snapshotFixture(page) {
    await testSetup.awaitST({ page });
    return page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { getRequestHeaders } = await window.__emberDeskTest.load('foundation');
        const context = getContext();
        const settings = context.chatCompletionSettings;
        const original = {
            source: settings.chat_completion_source, model: settings.openai_model, customUrl: settings.custom_url,
            stream: settings.stream_openai, n: settings.n, sendIfEmpty: settings.send_if_empty,
            fallback: settings.fallback_provider_model,
            memory: settings.chat_memory_enabled,
        };
        const configResponse = await fetch('/api/wire-logs/config', { headers: getRequestHeaders() });
        if (!configResponse.ok) throw new Error(`wire logs ${configResponse.status}: ${await configResponse.text()}`);
        const wireLog = await configResponse.json();
        return { original, wireLog };
    });
}

async function setup(page, upstream, { stream = false, captureBody = false } = {}) {
    await page.evaluate(async ({ upstream, stream, captureBody }) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { changeMainAPI, saveSettings, setOnlineStatus } = await window.__emberDeskTest.load('settings-runtime');
        const { getRequestHeaders } = await window.__emberDeskTest.load('foundation');
        const context = getContext();
        const id = context.characters.findIndex(character => character?.name === 'Dev Character 001');
        context.chatCompletionSettings.chat_memory_enabled = false;
        await context.selectCharacterById(id);

        Object.assign(context.chatCompletionSettings, {
            chat_completion_source: 'openai', openai_model: 'gpt-4o-mini',
            custom_url: upstream, stream_openai: stream, n: 1, send_if_empty: '',
            fallback_provider_model: '',
        });
        const script2 = await window.__emberDeskTest.load('generation-runtime');
        changeMainAPI('openai');
        setOnlineStatus('Valid');
        script2.activateSendButtons();
        await saveSettings(0, { strict: true });
        const capture = await fetch('/api/wire-logs/config', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ enabled: true, captureBody }),
        });
        if (!capture.ok) throw new Error(`wire logs ${capture.status}: ${await capture.text()}`);
    }, { upstream, stream, captureBody });
    await openChat(page, chatName);
}

async function restoreFixture(page, saved) {
    await page.evaluate(async saved => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
        const { getRequestHeaders } = await window.__emberDeskTest.load('foundation');
        const settings = getContext().chatCompletionSettings;
        Object.assign(settings, {
            chat_completion_source: saved.original.source, openai_model: saved.original.model,
            custom_url: saved.original.customUrl, stream_openai: saved.original.stream,
            n: saved.original.n, send_if_empty: saved.original.sendIfEmpty,
            fallback_provider_model: saved.original.fallback,
            chat_memory_enabled: saved.original.memory,
        });
        await saveSettings(0, { strict: true });
        const response = await fetch('/api/wire-logs/config', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(saved.wireLog),
        });
        if (!response.ok) throw new Error(`wire logs ${response.status}: ${await response.text()}`);
    }, saved);
}

async function api(page, path, body) {
    return page.evaluate(async ({ path, body }) => {
        const { getRequestHeaders } = await window.__emberDeskTest.load('foundation');
        const response = await fetch(`/api/wire-logs${path}`, {
            method: body ? 'POST' : 'GET', headers: getRequestHeaders(),
            ...(body ? { body: JSON.stringify(body) } : {}),
        });
        if (!response.ok) throw new Error(`wire logs ${response.status}: ${await response.text()}`);
        return response.json();
    }, { path, body });
}

async function openViewer(page) {
    await page.locator('#options_button').click();
    await page.locator('#option_wire_log').click();
    return page.getByRole('dialog', { name: '链路日志' });
}

async function waitForForegroundRecord(page, chatId, message, previousIds) {
    let found;
    await expect.poll(async () => {
        const entries = await api(page, '?limit=100');
        const records = await Promise.all(entries.map(entry => api(page, `/${encodeURIComponent(entry.id)}`)));
        found = records.find(record => !previousIds.has(record.id) && record.context?.type === 'normal'
            && JSON.stringify(record.request?.body).includes(message));
        return found?.id;
    }, { timeout: 20_000 }).toBeTruthy();
    return found;
}

test.describe('wire log real upstream boundary', () => {
    test.describe.configure({ mode: 'serial' });
    test.setTimeout(120_000);
    let server;
    let upstream;
    let requests;
    let streaming;
    let holdStream;

    test.beforeAll(async () => {
        requests = [];
        server = createServer(async (request, response) => {
            if (request.method === 'GET' && request.url === '/v1/models') {
                response.writeHead(200, { 'Content-Type': 'application/json' });
                response.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }] }));
                return;
            }
            if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
                response.writeHead(404).end();
                return;
            }
            const chunks = [];
            for await (const chunk of request) chunks.push(chunk);
            const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
            requests.push(body);
            if (body.stream) {
                response.writeHead(200, { 'Content-Type': 'text/event-stream' });
                response.write('data: {"choices":[{"delta":{"content":"partial wire reply"}}]}\n\n');
                streaming = true;
                if (holdStream) {
                    const timer = setInterval(() => response.write(': heartbeat\n\n'), 100);
                    response.on('close', () => clearInterval(timer));
                } else {
                    response.end('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
                }
            } else {
                response.writeHead(200, { 'Content-Type': 'application/json' });
                response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'wire upstream reply' }, finish_reason: 'stop' }] }));
            }
        });
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        upstream = `http://127.0.0.1:${server.address().port}/v1`;
    });
    test.afterAll(async () => {
        server?.closeAllConnections();
        await new Promise(resolve => server?.close(resolve));
    });

    test('real send → stored record → scoped/all viewer, copy/download/delete, persisted off, keyboard and mobile', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        const saved = await snapshotFixture(page);
        try {
            await setup(page, upstream, { captureBody: true });
            const beforeFirstSend = new Set((await api(page, '?limit=100')).map(entry => entry.id));
            await page.locator('#send_textarea').fill('Wire log browser proof');
            const canonicalId = await sendAndGetChatId(page);
            const record = await waitForForegroundRecord(page, chatName, 'Wire log browser proof', beforeFirstSend);
            expect(record.context.chatId).toBe(canonicalId);

            await expect.poll(() => requests.some(request => isDeepStrictEqual(request, record.request.body))).toBe(true);
            expect(record.request.body).not.toHaveProperty('_trace');
            await expect(page.locator('#mes_stop')).toBeHidden();
            await openChat(page, 'Dev Character 001 Session 02');
            const beforeSecondSend = new Set((await api(page, '?limit=100')).map(entry => entry.id));
            await page.locator('#send_textarea').fill('Another conversation wire proof');
            const otherCanonicalId = await sendAndGetChatId(page);
            const otherRecord = await waitForForegroundRecord(page, 'Dev Character 001 Session 02', 'Another conversation wire proof', beforeSecondSend);
            expect(otherRecord.context.chatId).toBe(otherCanonicalId);
            expect(otherCanonicalId).not.toBe(canonicalId);
            await expect.poll(() => requests.some(request => isDeepStrictEqual(request, otherRecord.request.body))).toBe(true);
            await expect(page.locator('#mes_stop')).toBeHidden();
            await openChat(page, chatName);

            const dialog = await openViewer(page);
            await expect(dialog).toBeVisible();
            await expect.poll(() => dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
            for (let i = 0; i < 25; i++) {
                await page.keyboard.press('Tab');
                expect(await dialog.evaluate(node => node.contains(document.activeElement))).toBe(true);
            }

            await expect(dialog.locator(`[data-wire-log-entry="${record.id}"]`)).toBeVisible();
            await expect(dialog.locator(`[data-wire-log-entry="${otherRecord.id}"]`)).toHaveCount(0);
            await dialog.getByRole('button', { name: '只看当前会话', exact: true }).click();
            await expect(dialog.getByText('全部会话', { exact: true })).toBeVisible();
            await expect(dialog.locator(`[data-wire-log-entry="${record.id}"]`)).toBeVisible();
            await expect(dialog.locator(`[data-wire-log-entry="${otherRecord.id}"]`)).toBeVisible();
            await dialog.locator(`[data-wire-log-entry="${record.id}"]`).click();
            await expect(dialog.locator('[data-wire-log-copy="record"]')).toBeVisible();
            await page.screenshot({ path: '/tmp/wire-log-desktop.png', fullPage: true });
            await dialog.locator('[data-wire-log-copy="record"]').click();
            expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).id).toBe(record.id);
            const downloadPromise = page.waitForEvent('download');
            await dialog.getByRole('button', { name: '下载 JSON', exact: true }).click();
            expect((await downloadPromise).suggestedFilename()).toContain('.json');
            await page.setViewportSize({ width: 390, height: 844 });
            await expect(dialog.locator('[data-wire-log-copy="reply"]')).toHaveCSS('white-space', 'nowrap');
            await page.screenshot({ path: '/tmp/wire-log-mobile-390.png', fullPage: true });
            expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
            await dialog.getByRole('button', { name: '删除', exact: true }).click();
            await expect.poll(async () => (await api(page, '?limit=100')).some(entry => entry.id === record.id)).toBe(false);
            await dialog.getByRole('button', { name: '关闭追踪', exact: true }).click();
            await expect(dialog.getByRole('button', { name: '开启追踪', exact: true })).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(page.locator('#options_button')).toBeFocused();
            await page.evaluate(async () => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                const context = getContext();
                context.saveSettingsDebounced();
                await new Promise(resolve => setTimeout(resolve, 1500));
            });
            await page.reload();
            await testSetup.awaitST({ page });
            expect((await api(page, '/config')).enabled).toBe(false);
        } finally {
            await restoreFixture(page, saved);
        }
    });

    test('stopping a real stream retains its partial trace in the original conversation', async ({ page }) => {
        const saved = await snapshotFixture(page);
        try {
            await setup(page, upstream, { stream: true, captureBody: true });
            const before = new Set((await api(page, '?limit=100')).map(record => record.id));
            streaming = false;
            holdStream = true;
            await page.locator('#send_textarea').fill('Wire log stop proof');
            const canonicalId = await sendAndGetChatId(page);
            await expect.poll(() => streaming).toBe(true);
            await expect(page.locator('#chat')).toContainText('partial wire reply');
            await page.locator('#mes_stop').click();
            await openChat(page, 'Dev Character 001 Session 02');
            let stopped;
            await expect.poll(async () => {
                stopped = (await api(page, '?limit=100')).find(record => !before.has(record.id)
                    && record.context?.type === 'normal' && record.context.chatId === canonicalId);
                return stopped?.status;
            }).toBe('error');
            const record = await api(page, `/${encodeURIComponent(stopped.id)}`);
            expect(record.context.chatId).toBe(canonicalId);
            expect(JSON.stringify(record.response)).toContain('partial wire reply');
        } finally {
            holdStream = false;
            await restoreFixture(page, saved);
        }
    });
});
