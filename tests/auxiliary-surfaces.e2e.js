import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
import { createServer } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import { testSetup } from './frontend/frontent-test-utils.js';
import { openWorkspacePanelFixture } from './helpers/workspace-panel-fixture.js';

const wireLogChatName = 'Dev Character 001 Session 01';

function createWireLogServer({ requests, reply = 'wire proof reply', streamedReply = reply, models = true }) {
    return createServer(async (request, response) => {
        if (models && request.method === 'GET' && request.url === '/v1/models') {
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
        const body = JSON.parse(Buffer.concat(chunks).toString());
        requests.push(body);
        if (body.stream) {
            response.writeHead(200, { 'Content-Type': 'text/event-stream' });
            response.end(`data: ${JSON.stringify({ choices: [{ delta: { content: streamedReply } }] })}\n\n`
                + `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
            return;
        }
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply }, finish_reason: 'stop' }] }));
    });
}

async function wireApi(page, path, body) {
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

async function wireDetails(page, query = '?limit=100') {
    const entries = await wireApi(page, query);
    return Promise.all(entries.map(entry => wireApi(page, `/${encodeURIComponent(entry.id)}`)));
}

async function loadWireFixture(page, upstream, { memory = false, stream = false, captureBody = false } = {}) {
    return page.evaluate(async ({ upstream, chat, memory, stream, captureBody }) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
        const { getRequestHeaders } = await window.__emberDeskTest.load('foundation');
        const context = getContext();
        const settings = context.chatCompletionSettings;
        const original = {
            source: settings.chat_completion_source, model: settings.openai_model, customUrl: settings.custom_url,
            stream: settings.stream_openai, n: settings.n, sendIfEmpty: settings.send_if_empty,
            memory: settings.chat_memory_enabled, pipeline: settings.reply_pipeline,
            fallback: settings.fallback_provider_model,
        };
        const configResponse = await fetch('/api/wire-logs/config', { headers: getRequestHeaders() });
        if (!configResponse.ok) throw new Error(`wire logs ${configResponse.status}: ${await configResponse.text()}`);
        const wireLog = await configResponse.json();
        Object.assign(settings, {
            chat_completion_source: 'openai', openai_model: 'gpt-4o-mini', custom_url: upstream,
            stream_openai: stream, n: 1, send_if_empty: '', chat_memory_enabled: memory,
            reply_pipeline: { enabled: false }, fallback_provider_model: '',
        });
        const settingsRuntime = await window.__emberDeskTest.load('settings-runtime');
        const generationRuntime = await window.__emberDeskTest.load('generation-runtime');
        settingsRuntime.changeMainAPI('openai');
        settingsRuntime.setOnlineStatus('Valid');
        generationRuntime.activateSendButtons();
        await saveSettings(0);
        const capture = await fetch('/api/wire-logs/config', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ enabled: true, captureBody }),
        });
        if (!capture.ok) throw new Error(`wire logs ${capture.status}: ${await capture.text()}`);
        await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
        await context.openCharacterChat(chat);
        return { original, wireLog };
    }, { upstream, chat: wireLogChatName, memory, stream, captureBody });
}

async function restoreWireFixture(page, saved) {
    await page.evaluate(async saved => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
        const { getRequestHeaders } = await window.__emberDeskTest.load('foundation');
        const context = getContext();
        Object.assign(context.chatCompletionSettings, {
            chat_completion_source: saved.original.source, openai_model: saved.original.model,
            custom_url: saved.original.customUrl, stream_openai: saved.original.stream,
            n: saved.original.n, send_if_empty: saved.original.sendIfEmpty,
            chat_memory_enabled: saved.original.memory, reply_pipeline: saved.original.pipeline,
            fallback_provider_model: saved.original.fallback,
        });
        await saveSettings(0);
        const response = await fetch('/api/wire-logs/config', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(saved.wireLog),
        });
        if (!response.ok) throw new Error(`wire logs ${response.status}: ${await response.text()}`);
    }, saved);
}

test('wire records retain their matching upstream bodies when foreground and memory requests coexist', async ({ page }) => {
    test.setTimeout(120_000);
    const requests = [];
    const server = createWireLogServer({ requests });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const upstream = `http://127.0.0.1:${server.address().port}/v1`;
    let saved;
    try {
        await testSetup.awaitST({ page });
        saved = await loadWireFixture(page, upstream);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
            getContext().chatCompletionSettings.chat_memory_enabled = true;
            await saveSettings(0);
        });
        await wireApi(page, '/config', { enabled: true, captureBody: true });
        await page.locator('#send_textarea').fill('Wire log browser proof');
        await page.locator('#send_but').click();
        let records = [];
        await expect.poll(async () => {
            records = await wireDetails(page);
            return records.some(record => record.context?.type === 'chat_memory') && records.some(record => JSON.stringify(record.request?.body).includes('Wire log browser proof'));
        }, { timeout: 30_000 }).toBe(true);
        const memory = records.find(record => record.context?.type === 'chat_memory' && !JSON.stringify(record.request?.body).includes('Wire log browser proof'));
        const main = records.find(record => record.context?.type === 'normal' && JSON.stringify(record.request?.body).includes('Wire log browser proof'));
        expect(memory).toBeTruthy();
        expect(main).toBeTruthy();
        expect(memory.context.chatId).toBe(wireLogChatName);
        expect(main.context.chatId).toMatch(/^chat-session-/);
        expect(memory.context.type).toBe('chat_memory');
        expect(main.context.type).toBe('normal');
        expect(memory.context).not.toHaveProperty('pipelineRun');
        expect(memory.context).not.toHaveProperty('pipelineStep');
        expect(main.context).not.toHaveProperty('pipelineRun');
        expect(main.context).not.toHaveProperty('pipelineStep');
        expect(requests).toContainEqual(memory.request.body);
        expect(requests).toContainEqual(main.request.body);
        expect(memory.request.body).not.toEqual(main.request.body);
        expect(requests.every(request => !('_trace' in request))).toBe(true);
        expect(requests.filter(request => isDeepStrictEqual(request, memory.request.body))).toHaveLength(1);
        expect(requests.filter(request => isDeepStrictEqual(request, main.request.body))).toHaveLength(1);
        await expect(page.locator('#mes_stop')).toBeHidden();
        console.log('WIRE-PAIRING', JSON.stringify({ memoryType: memory.context.type, mainType: main.context.type, memoryMax: memory.request.body.max_tokens, mainMax: main.request.body.max_tokens, upstreamCount: requests.length, recordCount: records.length }));
    } finally {
        if (saved) await restoreWireFixture(page, saved);
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    }
});

test('wire logs default to metadata-only records and restore saved settings', async ({ page }) => {
    test.setTimeout(120_000);
    const requests = [];
    const server = createWireLogServer({ requests, models: false });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const upstream = `http://127.0.0.1:${server.address().port}/v1`;
    let saved;
    let finalConfig;
    try {
        await testSetup.awaitST({ page });
        saved = await loadWireFixture(page, upstream);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            await getContext().openCharacterChat('Dev Character 001 Session 01');
        });
        const defaults = await wireApi(page, '/config');
        expect(defaults.enabled).toBe(true);
        expect(defaults.captureBody).toBe(false);
        const before = new Set((await wireApi(page, '?limit=100')).map(entry => entry.id));
        await page.locator('#send_textarea').fill('Wire log default no capture');
        await page.locator('#send_but').click();
        let record;
        await expect.poll(async () => {
            const records = await wireDetails(page);
            record = records.find(item => !before.has(item.id) && item.context?.type === 'normal');
            return Boolean(record);
        }, { timeout: 30_000 }).toBe(true);
        expect(record.context.chatId).toMatch(/^chat-session-/);
        expect(typeof record.request?.url).toBe('string');
        expect(record.request.body).toBeNull();
        expect(record.response?.body).toBeNull();
        expect(JSON.stringify(record.response ?? {})).not.toContain('wire proof reply');
        await expect(page.locator('#mes_stop')).toBeHidden();
    } finally {
        if (saved) await restoreWireFixture(page, saved);
        finalConfig = await wireApi(page, '/config');
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    }
    expect(finalConfig.enabled).toBe(saved.wireLog.enabled ?? true);
    expect(finalConfig.captureBody).toBe(saved.wireLog.captureBody ?? false);
});

test('memory numeric wheel creates an applicable React draft', async ({ page }) => {
    test.setTimeout(60_000);
    await testSetup.awaitST({ page });

    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        context.chatCompletionSettings.chat_memory_enabled = false;
        await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
    });
    await page.locator('#options_button').click();
    await page.locator('#option_chat_memory').click();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    const input = page.getByLabel('最近保留完整轮数');
    const row = page.getByTestId('setting-keepTurns');
    const inherited = await row.getByText('继承全局设置').isVisible();
    const before = Number(await input.inputValue());
    await input.focus();
    await input.hover();
    await page.mouse.wheel(0, -100);
    await expect(input).toHaveValue(String(before + 1));
    await expect(page.getByRole('button', { name: '应用设置' })).toBeEnabled();
    await expect(page.getByText('尚未应用').first()).toBeVisible();
    await page.getByRole('button', { name: '应用设置' }).click();
    await expect(row.getByText('当前会话覆盖')).toBeVisible();
    await expect(page.getByRole('button', { name: '应用设置' })).toBeDisabled();
    await page.getByRole('button', { name: '关闭对话记忆' }).click();
    await expect(page.getByRole('dialog', { name: '对话记忆' })).toHaveCount(0);
    await page.locator('#options_button').click();
    await page.locator('#option_chat_memory').click();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await expect(input).toHaveValue(String(before + 1));
    if (inherited) await row.getByRole('button', { name: '恢复默认' }).click();
    else {
        await input.fill(String(before));
        await page.getByRole('button', { name: '应用设置' }).click();
    }
    await expect(input).toHaveValue(String(before));
});

test('real memory and wire overlays restore focus and discard a forced-close draft', async ({ page }) => {
    test.setTimeout(120_000);

    await testSetup.awaitST({ page });

    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        context.chatCompletionSettings.chat_memory_enabled = false;
        await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
    });
    const options = page.locator('#options_button');
    const open = async id => { await options.click(); await page.locator(id).click(); };
    await open('#option_chat_memory');
    await expect(page.getByRole('dialog', { name: '对话记忆' })).toBeVisible();
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await page.getByLabel('最近保留完整轮数').fill('8');
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name: '关闭对话记忆' }).click();
    await expect(page.getByLabel('最近保留完整轮数')).toHaveValue('8');
    await page.evaluate(async () => {
        const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
        await eventSource.emit(event_types.CHAT_CHANGED, 'forced-test-change');
    });
    await expect(page.getByRole('dialog', { name: '对话记忆' })).toHaveCount(0);
    await expect(page.getByText('会话已切换或面板已关闭，未应用的设置草稿已丢弃，未写入其他会话。')).toBeVisible();

    await expect(options).toBeFocused();
    await open('#option_chat_memory');
    await page.getByRole('button', { name: '设置', exact: true }).click();
    await expect(page.getByLabel('最近保留完整轮数')).not.toHaveValue('8');
    await page.getByRole('button', { name: '关闭对话记忆' }).click();
    await expect(options).toBeFocused();
    await open('#option_wire_log');
    const wireDialog = page.getByRole('dialog', { name: '链路日志' });
    await expect(wireDialog).toBeVisible();
    await expect(wireDialog.getByRole('button').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(wireDialog).toHaveCount(0);
    await expect(options).toBeFocused();
    await open('#option_wire_log');
    await expect(wireDialog).toBeVisible();
});

test('prompt panel fills its container and aligns token columns at different widths', async ({ page }) => {
    await openWorkspacePanelFixture(page, '<nav id="left-nav-panel" class="drawer-content fillLeft openDrawer"><div id="prompt-layout-host"></div></nav>');
    await page.evaluate(async () => {
        const { mountPromptPanel } = await (await window.__emberDeskTest.load('workspace-panels-react-bridge')).loadWorkspacePanelsModule();
        const prompt = {
            identifier: 'layout-prompt', name: 'A long prompt name for width regression', role: 'system',
            content: '内容', marker: false, system_prompt: false, forbid_overrides: false,
            injection_position: 0, injection_depth: 4, injection_order: 100, injection_trigger: [],
        };
        const state = { promptsById: { [prompt.identifier]: prompt }, order: [{ identifier: prompt.identifier, enabled: true }], tokenCounts: { [prompt.identifier]: 1234 }, presetDirty: false };
        const presetSnapshot = { names: ['Fixture'], selected: 'Fixture', settings: {} };
        mountPromptPanel(document.getElementById('prompt-layout-host'), {
            subscribe: () => () => {}, getState: () => state,
            setPromptEnabled() {}, movePrompt() {}, updatePrompt() {}, addPrompt() { return null; }, deletePrompt() {},
        }, { subscribe: () => () => {}, getSnapshot: () => presetSnapshot });
    });
    await page.locator('.prompt-panel-item-name').click();
    for (const width of [340, 420, 560]) {
        await page.locator('#left-nav-panel').evaluate((panel, width) => panel.style.width = `${width}px`, width);
        await expect.poll(async () => page.evaluate(() => {
            const rect = selector => document.querySelector(selector).getBoundingClientRect();
            const host = document.querySelector('#completion_prompt_manager');
            const row = rect('.prompt-panel-item');
            return {
                hostGap: Math.abs(rect('#openai_settings').width - host.getBoundingClientRect().width),
                rowGap: Math.abs(row.width - host.getBoundingClientRect().width),
                tokensGap: Math.abs(rect('.prompt-panel-head-tokens').right - rect('.prompt-panel-tokens').right),
                fieldGap: Math.abs(rect('.prompt-panel-item-editor').width - rect('.prompt-panel-content').width),
                overflow: Math.max(0, host.scrollWidth - host.clientWidth),
            };
        })).toEqual({ hostGap: 0, rowGap: 0, tokensGap: 0, fieldGap: 0, overflow: 0 });
    }
});

test('prompt handles reorder across rows without changing enablement or editor state', async ({ page }) => {
    await openWorkspacePanelFixture(page, '<nav id="left-nav-panel" class="drawer-content fillLeft openDrawer"><div id="prompt-drag-host"></div></nav>');
    await page.evaluate(async () => {
        const { mountPromptPanel } = await (await window.__emberDeskTest.load('workspace-panels-react-bridge')).loadWorkspacePanelsModule();
        const prompts = ['first', 'second', 'third', 'fourth'].map(identifier => ({
            identifier, name: identifier, role: 'system', content: `${identifier} content`,
            marker: identifier === 'fourth', system_prompt: false, forbid_overrides: false,
            injection_position: 0, injection_depth: 4, injection_order: 100, injection_trigger: [],
        }));
        let state = {
            promptsById: Object.fromEntries(prompts.map(prompt => [prompt.identifier, prompt])),
            order: prompts.map(prompt => ({ identifier: prompt.identifier, enabled: prompt.identifier !== 'second' })),
            tokenCounts: {},
            presetDirty: false,
        };
        const listeners = new Set();
        window.promptDragMoves = [];
        const presetSnapshot = { names: ['Fixture'], selected: 'Fixture', settings: {} };
        mountPromptPanel(document.getElementById('prompt-drag-host'), {
            subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
            getState: () => state,
            movePrompt(identifier, targetIndex) {
                const order = [...state.order];
                const index = order.findIndex(entry => entry.identifier === identifier);
                order.splice(targetIndex, 0, ...order.splice(index, 1));
                state = { ...state, order };
                window.promptDragMoves.push({ identifier, targetIndex });
                listeners.forEach(listener => listener());
            },
            setPromptEnabled() {}, updatePrompt() {}, addPrompt() { return null; }, deletePrompt() {},
        }, { subscribe: () => () => {}, getSnapshot: () => presetSnapshot });
    });
    const host = page.locator('#prompt-drag-host');
    const rows = host.locator('.prompt-panel-item');
    const order = () => rows.evaluateAll(items => items.map(item => item.dataset.promptIdentifier));
    const row = identifier => host.locator(`.prompt-panel-item[data-prompt-identifier="${identifier}"]`);
    const drag = async (source, target, bottom) => {
        const handle = await row(source).locator('.prompt-panel-drag-handle').boundingBox();
        const destination = await row(target).locator('.prompt-panel-item-row').boundingBox();

        await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
        await page.mouse.down();
        await page.mouse.move(destination.x + destination.width / 2, destination.y + (bottom ? destination.height - 2 : 2), { steps: 8 });
        await page.mouse.up();
    };
    await expect(host.locator('.prompt-panel-drag-handle')).toHaveCount(4);
    await expect(host.locator('.prompt-panel-move')).toHaveCount(0);
    await row('first').locator('.prompt-panel-item-name').click();
    await drag('first', 'third', true);
    await expect.poll(order).toEqual(['second', 'third', 'first', 'fourth']);
    await expect(row('first').locator('.prompt-panel-content')).toHaveValue('first content');
    await expect(row('second').locator('.prompt-panel-enabled')).not.toBeChecked();
    await row('first').locator('.prompt-panel-item-name').click();
    await drag('fourth', 'second', false);
    await expect.poll(order).toEqual(['fourth', 'second', 'third', 'first']);
    await expect.poll(() => page.evaluate(() => window.promptDragMoves)).toEqual([
        { identifier: 'first', targetIndex: 2 }, { identifier: 'fourth', targetIndex: 0 },
    ]);
    const handle = row('third').locator('.prompt-panel-drag-handle');
    await expect(handle).toHaveAttribute('aria-label', /third/);
    await handle.press('ArrowUp');
    await expect.poll(order).toEqual(['fourth', 'third', 'second', 'first']);
    await expect(handle).toBeFocused();
    const origin = await handle.boundingBox();
    const target = await row('first').boundingBox();
    await page.mouse.move(origin.x + origin.width / 2, origin.y + origin.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height - 2, { steps: 8 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect.poll(order).toEqual(['fourth', 'third', 'second', 'first']);
    await expect(page.locator('.prompt-panel-item-dragging')).toHaveCount(0);
    await page.mouse.move(origin.x + origin.width / 2, origin.y + origin.height / 2);
    await page.mouse.down();
    await page.mouse.move(900, 100, { steps: 8 });
    await page.mouse.up();
    await expect.poll(order).toEqual(['fourth', 'third', 'second', 'first']);
    const touchHandle = await row('first').locator('.prompt-panel-drag-handle').boundingBox();
    const touchTarget = await row('fourth').boundingBox();
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchHandle.x + touchHandle.width / 2, y: touchHandle.y + touchHandle.height / 2 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchTarget.x + touchTarget.width / 2, y: touchTarget.y + 2 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(order).toEqual(['first', 'fourth', 'third', 'second']);
    await session.detach();
});

test('prompt drag order persists in the real workspace after reload', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
    });
    const rows = page.locator('#completion_prompt_manager .prompt-panel-item');
    await expect(rows.first()).toBeVisible();
    const original = await rows.evaluateAll(items => items.map(item => item.dataset.promptIdentifier));
    expect(original.length).toBeGreaterThan(2);
    const expected = [...original.slice(1, 3), original[0], ...original.slice(3)];
    const handle = await rows.first().locator('.prompt-panel-drag-handle').boundingBox();
    const target = await rows.nth(2).locator('.prompt-panel-item-row').boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height - 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => rows.evaluateAll(items => items.map(item => item.dataset.promptIdentifier))).toEqual(expected);
    // Waiting for any /api/settings/save response is racy: the character-select
    // save can still be in flight and satisfy it while the reorder POST has
    // not landed. Poll the persisted document instead — and re-nudge a save
    // each cycle, because parallel workers share this user's settings document and
    // a revision conflict can drop the drag's own write entirely.
    const persistedOrder = async () => {
        const csrfToken = await page.evaluate(async () => {
            const response = await fetch('/csrf-token');
            const data = await response.json().catch(() => ({}));
            return data?.token ?? data?.data?.token ?? null;
        });
        const result = await page.evaluate(async (token) => {
            const response = await fetch('/api/settings/get', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { 'X-CSRF-Token': token } : {}),
                },
                body: '{}',
            });
            const data = await response.json();
            const settings = typeof data.settings === 'string' ? JSON.parse(data.settings) : data.settings;
            const buckets = settings?.oai_settings?.prompt_order ?? [];
            return buckets.map(bucket => (bucket.order ?? []).map(entry => entry.identifier));
        }, csrfToken);
        return result;
    };
    await expect(async () => {
        await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext()?.saveSettingsDebounced?.());
        const matches = (await persistedOrder()).some(order => order.join(',') === expected.join(','));
        expect(matches).toBe(true);
    }).toPass({ timeout: 20_000 });
    await page.reload();
    await testSetup.awaitST({ page });
    await expect.poll(() => rows.evaluateAll(items => items.map(item => item.dataset.promptIdentifier))).toEqual(expected);
});

test('preset row actions show dirty state and guard preset switching', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
    });
    const saveButton = page.locator('#update_oai_preset');
    const select = page.locator('#settings_preset_openai');
    const selectedPreset = () => select.locator('option:checked').innerText();
    // Earlier tests may leave settings ahead of the preset body; saving restores a clean baseline.
    const baselineSave = page.waitForResponse(response => response.url().includes('/api/presets/save') && response.request().method() === 'POST');
    await saveButton.click();
    expect((await baselineSave).ok()).toBe(true);
    await expect(saveButton).not.toHaveClass(/is-dirty/, { timeout: 15_000 });
    await page.locator('#new_oai_preset').click();
    const nameDialog = page.getByRole('dialog', { name: '预设名：' });
    const nameInput = nameDialog.getByRole('textbox', { name: '预设名：' });
    await expect(nameInput).toBeVisible();
    await nameInput.fill('Aux Preset');
    await nameDialog.getByRole('button', { name: '保存', exact: true }).click();
    await expect.poll(selectedPreset).toBe('Aux Preset');
    await expect(saveButton).not.toHaveClass(/is-dirty/, { timeout: 15_000 });
    const otherPreset = await select.locator('option').evaluateAll(options => options.find(option => option.textContent !== 'Aux Preset')?.textContent);
    expect(otherPreset).toBeTruthy();
    await page.locator('#completion_prompt_manager .prompt-panel-item .prompt-panel-enabled').first().click();
    await expect(saveButton).toHaveClass(/is-dirty/, { timeout: 15_000 });
    await select.selectOption({ label: otherPreset });
    const dialog = page.locator('dialog[open]');
    await expect(dialog.getByRole('button', { name: '保存并切换', exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: '不保存并切换', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect.poll(selectedPreset).toBe('Aux Preset');
    await select.selectOption({ label: otherPreset });
    await dialog.getByRole('button', { name: '不保存并切换', exact: true }).click();
    await expect.poll(selectedPreset).toBe(otherPreset);
    await expect(saveButton).not.toHaveClass(/is-dirty/, { timeout: 15_000 });
});

async function openMacroBrowser(page) {
    await page.evaluate(() => {
        for (const id of ['left-nav-panel', 'right-nav-panel']) document.getElementById(id)?.classList.remove('pinnedOpen');
    });
    for (const label of ['提示词', '角色库']) {
        const button = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: label });
        if (await button.getAttribute('aria-pressed') === 'true') await button.click();
    }
    await page.evaluate(() => {
        for (const id of ['left-nav-panel', 'right-nav-panel']) {
            const panel = document.getElementById(id);
            panel?.classList.replace('openDrawer', 'closedDrawer');
        }
    });
    const oldCount = await page.locator('#chat .mes[type="macros"]').count();
    await page.evaluate(async () => {
        const { sendSystemMessage, system_message_types } = await window.__emberDeskTest.load('system-messages');
        sendSystemMessage(system_message_types.MACROS);
    });
    await expect(page.locator('#chat .mes[type="macros"]')).toHaveCount(oldCount + 1);
    await expect(page.locator('#chat .mes[type="macros"][data-main-chat-message-row-owner="react"]').last().locator('.macroBrowser')).toBeVisible();
}

test('crop controls adjust the selection without pointer dragging', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await window.__emberDeskTest.load('popup');
        window.auxiliaryCrop = new Popup('<h3>Crop avatar</h3>', POPUP_TYPE.CROP, '', { cropImage: '/img/ai4.png' });
        window.auxiliaryCrop.show();
    });
    const right = page.getByRole('button', { name: '向右移动裁剪框', exact: true });
    await expect(right).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(window.auxiliaryCrop.cropData))).toBe(true);
    await page.getByRole('button', { name: '缩小裁剪框', exact: true }).click();
    const before = await page.evaluate(() => ({ ...window.auxiliaryCrop.cropData }));
    await right.focus();
    await right.press('Enter');
    await expect.poll(() => page.evaluate(() => window.auxiliaryCrop.cropData.x)).toBeGreaterThan(before.x);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test.describe('auxiliary workspace surfaces', () => {
    test.beforeEach(async ({ page }) => {
        await testSetup.awaitST({ page });
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const { Popup } = await window.__emberDeskTest.load('popup');
            for (const popup of Popup.util.popups.slice()) await popup.completeCancelled();
            const context = getContext();
            await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
        });
        await expect(page.locator('#chat .mes').first()).toBeVisible();
    });

    test('macro search announces no results and can recover without losing its label', async ({ page }) => {
        await openMacroBrowser(page);
        const search = page.getByRole('searchbox', { name: '搜索宏', exact: true }).last();
        await search.fill('auxiliary-no-matching-macro-123456');
        await expect(page.locator('.macro-empty-state')).toContainText('没有匹配的宏。');
        await page.getByRole('button', { name: '清除搜索', exact: true }).click();
        await expect(search).toHaveValue('');
        await expect(page.locator('.macro-item:visible').first()).toBeVisible();
        await expect(search).toBeFocused();
    });

    test('macro selection remains readable, exposes state, and stacks on narrow containers', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openMacroBrowser(page);
        const item = page.locator('.macroBrowser').last().locator('.macro-item:visible').first();
        await item.click();
        await page.mouse.move(0, 0);
        await expect(item).toHaveAttribute('aria-pressed', 'true');
        const layout = await page.evaluate(() => {
            const browser = [...document.querySelectorAll('.macroBrowser')].at(-1);
            const list = browser.querySelector('.macro-list-panel').getBoundingClientRect();
            const details = browser.querySelector('.macro-details-panel').getBoundingClientRect();
            const row = browser.querySelector('.macro-item.selected');
            const foreground = getComputedStyle(row.querySelector('.macro-desc-preview'));
            const background = getComputedStyle(row);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const context = canvas.getContext('2d');
            const luminance = color => {
                context.clearRect(0, 0, 1, 1);
                context.fillStyle = color;
                context.fillRect(0, 0, 1, 1);
                return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
                    .map(value => value / 255)
                    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
                    .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
            };
            const textLuminance = luminance(foreground.color);
            const backgroundLuminance = luminance(background.backgroundColor);
            const contrast = (Math.max(textLuminance, backgroundLuminance) + 0.05) / (Math.min(textLuminance, backgroundLuminance) + 0.05);
            return { listBottom: list.bottom, detailsTop: details.top, opacity: foreground.opacity, background: background.backgroundColor, contrast, rowDisplay: background.display };
        });
        expect(layout.detailsTop).toBeGreaterThanOrEqual(layout.listBottom);
        expect(layout.opacity).toBe('1');
        expect(layout.background).not.toBe('rgb(225, 138, 36)');
        expect(layout.contrast).toBeGreaterThanOrEqual(4.5);
        expect(layout.rowDisplay).toBe('grid');
    });

    test('Chinese macro labels and empty states remain translated after selection', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openMacroBrowser(page);
        const search = page.getByRole('searchbox', { name: '搜索宏', exact: true }).last();
        await expect(search).toBeVisible();
        await page.locator('.macroBrowser').last().locator('.macro-item:visible').first().click();
        await expect(page.getByRole('region', { name: '宏详情', exact: true }).last()).toContainText('说明');
        await search.fill('auxiliary-no-matching-macro-123456');
        await expect(page.locator('.macro-empty-state')).toContainText('没有匹配的宏。');
        await page.getByRole('button', { name: '清除搜索', exact: true }).click();
        await expect(search).toBeFocused();
    });

    test('expanded editors retain their field name, focus, and immediate-write explanation', async ({ page }) => {
        await page.evaluate(() => {
            const field = document.createElement('textarea');
            field.id = 'auxiliary-editor-source';
            field.setAttribute('aria-label', 'Character Description');
            field.value = 'Original text';
            const button = document.createElement('button');
            button.className = 'editor_maximize';
            button.dataset.for = field.id;
            button.textContent = 'Expand test editor';
            document.body.append(field, button);
            button.click();
        });
        const expanded = page.locator('dialog[open] .maximized_textarea');
        await expect(expanded).toHaveAccessibleName('Character Description');
        await expect(expanded).toBeFocused();
        await expect(page.locator('dialog[open]')).toContainText('修改会随输入即时应用。');
        await expanded.fill('Edited text');
        await expect(page.locator('#auxiliary-editor-source')).toHaveValue('Edited text');
        await page.getByRole('button', { name: '完成', exact: true }).click();
        await expect(expanded).toHaveCount(0);
    });

    test('avatar previews have a keyboard-reachable named close control', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const mesid = await page.evaluate(() => {
            window.avatarJqueryCalls = [];
            const record = args => {
                if (args[0] instanceof Element && args[0].matches('#chat .mes, #chat .mes .avatar')) window.avatarJqueryCalls.push(args[0].className);
            };
            if (typeof window.$ === 'function') {
                const original = window.$;
                window.$ = new Proxy(original, {
                    apply(target, receiver, args) {
                        record(args);
                        return Reflect.apply(target, receiver, args);
                    },
                });
            } else {
                window.$ = selectorOrElement => {
                    record([selectorOrElement]);
                    return typeof selectorOrElement === 'string' ? document.querySelector(selectorOrElement) : selectorOrElement;
                };
            }
            const rows = Array.from(document.querySelectorAll('#chat .mes[mesid]'));
            const row = rows.at(-1);
            if (!row) throw new Error('Expected a rendered message row for avatar preview');
            row.querySelector('.avatar').tabIndex = -1;
            return row.getAttribute('mesid');
        });
        const avatar = page.locator(`#chat .mes[mesid="${mesid}"] .avatar`);
        await avatar.locator('img').click();
        const close = page.getByRole('button', { name: '关闭头像预览', exact: true });
        await expect(close).toBeVisible();
        await expect(close).toBeFocused();
        await expect(page.locator('.zoomed_avatar:not(.template_element) img').last()).toHaveAttribute('alt', /.+/);
        await close.press('Enter');
        await expect(page.locator('.zoomed_avatar[forChar]')).toHaveCount(0);
        await expect(avatar).toBeFocused();
        await avatar.locator('img').click();
        await expect(close).toBeFocused();
        await close.press('Escape');
        await expect(page.locator('.zoomed_avatar[forChar]')).toHaveCount(0);
        await expect(avatar).toBeFocused();
        await avatar.locator('img').click();
        await expect(close).toBeVisible();
        await avatar.locator('img').click();
        await expect(page.locator('.zoomed_avatar[forChar]')).toHaveCount(0);
        expect(await page.evaluate(() => window.avatarJqueryCalls)).toEqual([]);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await avatar.locator('img').click();
        await expect(close).toBeFocused();
        await close.press('Escape');
        await expect(page.locator('.zoomed_avatar[forChar]')).toHaveCount(0);
        await expect(avatar).toBeFocused();
    });

    test('avatar preview mobile layout is owned by the React shell StyleX seam', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator('#chat .mes .avatar img').first()).toBeVisible();
        await page.locator('#chat .mes .avatar img').first().dispatchEvent('click');
        const preview = page.locator('.zoomed_avatar[forChar]').last();
        await expect(preview).toBeVisible();

        const geometry = await preview.evaluate(element => {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            const closeStyle = getComputedStyle(element.querySelector('.dragClose'));
            return {
                classes: element.className,
                position: style.position,
                minWidth: style.minWidth,
                minHeight: style.minHeight,
                maxWidth: style.maxWidth,
                maxHeight: style.maxHeight,
                zIndex: style.zIndex,
                transform: style.transform,
                width: rect.width,
                height: rect.height,
                centerX: rect.left + rect.width / 2,
                centerY: rect.top + rect.height / 2,
                closeDisplay: closeStyle.display,
            };
        });
        expect(geometry.classes).toMatch(/zoomed_avatar/);
        expect(geometry.classes).not.toMatch(/template_element/);
        expect(geometry.position).toBe('absolute');
        expect(geometry.minWidth).toBe('100px');
        expect(geometry.minHeight).toBe('100px');
        expect(geometry.maxWidth).toBe('351px');
        expect(parseFloat(geometry.maxHeight)).toBeCloseTo(446.4, 1);
        expect(geometry.zIndex).toBe('30');
        const matrix = geometry.transform.match(/^matrix\(([^)]+)\)$/)?.[1].split(', ').map(Number);
        expect(matrix?.slice(0, 4)).toEqual([1, 0, 0, 1]);
        expect(matrix?.[4]).toBeCloseTo(-geometry.width / 2, 1);
        expect(matrix?.[5]).toBeCloseTo(-geometry.height / 2, 1);
        expect(geometry.centerX).toBeCloseTo(195, 1);
        expect(geometry.centerY).toBeCloseTo(422, 1);
        expect(geometry.closeDisplay).not.toBe('none');

        await page.keyboard.press('Escape');
        await expect(page.locator('.zoomed_avatar[forChar]')).toHaveCount(0);
    });

    test('avatar preview desktop layout is owned by the React shell StyleX seam', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(page.locator('#chat .mes .avatar img').first()).toBeVisible();
        await page.locator('#chat .mes .avatar img').first().dispatchEvent('click');
        const preview = page.locator('.zoomed_avatar[forChar]').last();
        await expect(preview).toBeVisible();

        const geometry = await preview.evaluate(element => {
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            const closeStyle = getComputedStyle(element.querySelector('.dragClose'));
            return {
                classes: element.className,
                position: style.position,
                minWidth: style.minWidth,
                minHeight: style.minHeight,
                maxWidth: style.maxWidth,
                maxHeight: style.maxHeight,
                zIndex: style.zIndex,
                transform: style.transform,
                width: rect.width,
                height: rect.height,
                centerX: rect.left + rect.width / 2,
                centerY: rect.top + rect.height / 2,
                closeDisplay: closeStyle.display,
            };
        });
        expect(geometry.classes).toMatch(/zoomed_avatar/);
        expect(geometry.classes).not.toMatch(/template_element/);
        expect(geometry.position).toBe('absolute');
        expect(geometry.minWidth).toBe('100px');
        expect(geometry.minHeight).toBe('100px');
        expect(geometry.maxWidth).toBe('1152px');
        expect(parseFloat(geometry.maxHeight)).toBeCloseTo(420, 1);
        expect(geometry.zIndex).toBe('30');
        const matrix = geometry.transform.match(/^matrix\(([^)]+)\)$/)?.[1].split(', ').map(Number);
        expect(matrix?.slice(0, 4)).toEqual([1, 0, 0, 1]);
        expect(matrix?.[4]).toBeCloseTo(-geometry.width / 2, 1);
        expect(matrix?.[5]).toBeCloseTo(-geometry.height / 2, 1);
        expect(geometry.centerX).toBeCloseTo(640, 1);
        expect(geometry.centerY).toBeCloseTo(400, 1);
        expect(geometry.closeDisplay).not.toBe('none');

        await page.keyboard.press('Escape');
        await expect(page.locator('.zoomed_avatar[forChar]')).toHaveCount(0);
    });

    test('long text dialogs scroll their body while keeping actions reachable', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(async () => {
            const { Popup } = await window.__emberDeskTest.load('popup');
            Popup.show.text('Error details', Array.from({ length: 60 }, (_, i) => `<p>Diagnostic line ${i}</p>`).join(''));
        });
        const content = page.locator('dialog[open] .popup-content');
        await expect(content).toHaveCSS('overflow-y', 'auto');
        await content.evaluate(element => { element.scrollTop = element.scrollHeight; });
        await expect(content.getByText('Diagnostic line 59', { exact: true })).toBeInViewport();
        await expect(page.locator('dialog[open] .popup-button-ok')).toBeInViewport();
    });

    test('media preview keeps named zoom and close actions available after zooming', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(async () => {
            // At ≤1000px an open drawer is a full-screen overlay; a mobile user
            // would close it before interacting with the chat underneath.
            const { closeWorkspaceChildSlotHost } = await window.__emberDeskTest.load('main-chat-runtime');
            closeWorkspaceChildSlotHost('right-nav-panel', { force: true });
            closeWorkspaceChildSlotHost('left-nav-panel', { force: true });
        });
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const ctx = getContext();
            const message = ctx.chat.findLast(message => !message.is_system);
            message.extra ||= {};
            message.extra.media = [{ type: 'image', url: '/img/ai4.png', title: 'Avatar preview fixture' }];
            const { printMessages } = await window.__emberDeskTest.load('chat-ops');
            await printMessages();
        });
        await page.locator('#chat .mes_img').first().click();
        const dialog = page.getByRole('dialog', { name: '媒体预览', exact: true });
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('img.img_enlarged')).toHaveAttribute('alt', 'Avatar preview fixture');
        await dialog.getByRole('button', { name: '放大', exact: true }).click();
        await expect(dialog.getByRole('button', { name: '缩小', exact: true })).toBeVisible();
        await expect(dialog.getByRole('button', { name: '关闭弹出窗口', exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: '关闭弹出窗口', exact: true }).click();
        await expect(dialog).toHaveCount(0);
    });

    test('instant style preferences explain their save behavior', async ({ page }) => {
        await page.locator('#creators_note_styles_button').evaluate(element => element.click());
        await expect(page.locator('dialog[open]')).toContainText('更改会立即生效。');
        await expect(page.getByRole('button', { name: '完成', exact: true })).toBeVisible();
    });

    test('first-time style authorization uses explicit scope actions rather than cancel', async ({ page }) => {
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            const character = context.characters[context.characterId];
            character.data.creator_notes = '<style>.auxiliary-style-fixture { color: inherit; }</style>';
            const { accountStorage } = await window.__emberDeskTest.load('settings');
            accountStorage.removeItem(`AllowGlobalStyles-${character.avatar}`);
            const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
            setTimeout(() => { window.auxiliaryStyleCheck = eventSource.emit(event_types.CHAT_CHANGED); }, 0);
            return true;
        });
        const dialog = page.locator('dialog[open]').filter({ has: page.getByRole('textbox', { name: 'CSS 预览', exact: true }) });
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('.popup-button-cancel')).toBeHidden();
        await expect(dialog.getByRole('button', { name: '仅应用到创作者注释', exact: true })).toBeVisible();
        await dialog.getByRole('button', { name: '应用到整个页面', exact: true }).click();
        await expect(dialog).toHaveCount(0);
        expect(await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            const { accountStorage } = await window.__emberDeskTest.load('settings');
            return accountStorage.getItem(`AllowGlobalStyles-${context.characters[context.characterId].avatar}`);
        })).toBe('true');
    });

    test('loading overlays announce the task and expose a native cancel control', async ({ page }) => {
        await page.evaluate(async () => {
            const { showActionLoader } = await window.__emberDeskTest.load('action-loader');
            window.auxiliaryLoader = showActionLoader({ message: 'Loading auxiliary fixture', onStop: () => {} });
        });
        const dialog = page.getByRole('dialog', { name: 'Loading auxiliary fixture', exact: true });
        await expect(dialog).toHaveAttribute('aria-busy', 'true');
        const stop = dialog.getByRole('button', { name: '停止', exact: true });
        await expect(stop).toBeVisible();
        expect((await stop.boundingBox()).height).toBeGreaterThanOrEqual(44);
        await stop.focus();
        await stop.press('Enter');
        await expect(dialog).toHaveCount(0);
    });
});
