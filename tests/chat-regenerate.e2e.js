import { createServer } from 'node:http';
import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const base = createIsolatedServerTest({ seedProfile: 'small' });

import { testSetup } from './frontend/frontent-test-utils.js';

const characterName = 'Dev Character 001';
const seededChatName = 'Dev Character 001 Session 01';

// The mock-provider cases share one canonical settings document in this file.
base.describe.configure({ mode: 'default' });

async function snapshotCanonicalSettings(page) {
    return page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { chatCompletionSettings, featureSettings } = getContext();
        return structuredClone({
            completion: Object.fromEntries(['chat_completion_source', 'openai_model', 'stream_openai', 'n', 'send_if_empty',
                'custom_url', 'reply_pipeline', 'fallback_provider_model'].map(key => [key, chatCompletionSettings[key]])),
            toolBindings: featureSettings.tool_bindings,
        });
    });
}

async function restoreCanonicalSettings(page, original) {
    if (!original) return;
    await page.evaluate(async originalSettings => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
        const { chatCompletionSettings, featureSettings } = getContext();
        Object.assign(chatCompletionSettings, originalSettings.completion);
        if (originalSettings.toolBindings === undefined) delete featureSettings.tool_bindings;
        else featureSettings.tool_bindings = originalSettings.toolBindings;
        await saveSettings(0, { strict: true });
    }, original);
}

const test = base.extend({
    characterModel: async ({ page }, use) => {
        const requests = [];
        let model;
        let originalSettings = null;


        try {
            await use(async (responses, { streamOpenAi = false, temporary = false } = {}) => {
                model = createServer(async (req, res) => {
                    if (req.method === 'GET' && req.url === '/v1/models') {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }] }));
                        return;
                    }
                    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
                        res.writeHead(404).end();
                        return;
                    }
                    let body = '';
                    for await (const chunk of req) body += chunk;
                    const step = responses[requests.length];
                    requests.push(JSON.parse(body));
                    if (step?.wait) await step.wait;
                    if (!step || step.status) {
                        res.writeHead(step?.status ?? 500, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: { message: 'provider boom' } }));

                    } else if (step.tool) {
                        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
                        const tool_calls = [{ index: 0, id: `call-${requests.length}`, function: { name: step.tool, arguments: JSON.stringify({ content: step.content }) } }];
                        res.end(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls } }] })}\n\ndata: [DONE]\n\n`);
                    } else if (step.holdOpen || step.stream || step.finish) {
                        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
                        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: step.content } }] })}\n\n`);
                        if (step.finish) await step.finish;
                        if (!step.holdOpen) res.end('data: [DONE]\n\n');
                    } else {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ choices: [{ message: { content: step.content } }] }));
                    }
                });
                await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
                await testSetup.awaitST({ page });
                if (!temporary) await selectCharacterInFreshChat(page, characterName);
                if (!temporary) originalSettings = await snapshotCanonicalSettings(page);
                await enableOpenAi(page, { streamOpenAi });
                await page.evaluate(async ({ endpoint, temporary }) => {
                    const { getContext } = await window.__emberDeskTest.load('st-context');
                    Object.assign(getContext().chatCompletionSettings, {
                        custom_url: endpoint, reply_pipeline: { enabled: false },
                    });
                    if (!temporary) {
                        const { saveSettings } = await window.__emberDeskTest.load('settings-runtime');
                        await saveSettings(0, { strict: true });
                    }
                }, { endpoint: `http://127.0.0.1:${model.address().port}/v1`, temporary });
                if (!temporary) await page.getByRole('button', { name: '取消并关闭' }).click();
                return requests;
            });
        } finally {
            try {
                await restoreCanonicalSettings(page, originalSettings);
            } finally {
                if (model) {
                    model.closeAllConnections();
                    await new Promise(resolve => model.close(resolve));
                }
            }
        }
    },
});

async function openCharacterLibrary(page) {
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first();
    await expect(panelButton).toBeVisible({ timeout: 10_000 });
    await panelButton.click({ timeout: 10_000 });
    await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect(page.locator('#right-nav-panel.openDrawer #rm_characters_block')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#rm_print_characters_block .character_select[data-chid]').first()).toBeVisible({ timeout: 10_000 });
}

async function selectCharacterInFreshChat(page, name) {
    await openCharacterLibrary(page);
    const selectedName = await page.evaluate(async (characterNameToSelect) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        const characterId = context.characters.findIndex(character => character?.name === characterNameToSelect);

        if (characterId < 0) {
            throw new Error(`Seeded character not found: ${characterNameToSelect}`);
        }

        await context.selectCharacterById(characterId);
        return context.characters[characterId].name;
    }, name);

    expect(selectedName).toBe(name);
    await page.evaluate(async (nextChatName) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        await context.openCharacterChat(nextChatName);
    }, seededChatName);
    await page.evaluate(async () => {
        const script1 = await window.__emberDeskTest.load('chat-session-runtime');
        const script2 = await window.__emberDeskTest.load('foundation');
        await script1.doNewChat({ deleteCurrentChat: false });
        await script2.eventSource.emit(script2.event_types.CHAT_LOADED, { detail: { source: 'e2e-fresh-chat' } });
    });
}

async function enableOpenAi(page, { streamOpenAi = false } = {}) {
    await page.evaluate(async ({ streamEnabled }) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        context.powerUserSettings.stream_fade_in = false;
        context.powerUserSettings.streaming_fps = 60;
        context.chatCompletionSettings.chat_completion_source = 'openai';
        context.chatCompletionSettings.openai_model = 'gpt-4o-mini';
        context.chatCompletionSettings.stream_openai = streamEnabled;
        context.chatCompletionSettings.n = 1;
        context.chatCompletionSettings.send_if_empty = '';
    }, { streamEnabled: streamOpenAi });
    await page.evaluate(async () => {
        const script1 = await window.__emberDeskTest.load('settings-runtime');
        const script2 = await window.__emberDeskTest.load('generation-runtime');
        script1.changeMainAPI('openai');
        script1.setOnlineStatus('Valid');
        script2.activateSendButtons();
    });
}

async function chooseRegenerate(page) {
    await page.locator('#options_button').click();
    const item = page.locator('#option_regenerate');
    await expect(item).toBeVisible({ timeout: 5_000 });
    await expect(item).toBeEnabled({ timeout: 5_000 });
    await item.click();
}

async function startCharacterRun(page, action, trigger) {
    const created = page.waitForResponse(response => response.url().endsWith('/generation/create')
        && response.request().postDataJSON()?.action === action);
    await trigger();
    const response = await created;
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).id;
}

function regenerateCharacter(page) {
    return startCharacterRun(page, 'regenerate', () => chooseRegenerate(page));
}

async function expectRunStatus(page, id, status) {
    await expect.poll(async () => {
        const response = await page.request.get(`/api/chats/generation/${id}`);
        return (await response.json()).status;
    }).toBe(status);
}

async function sendCharacterMessage(page, text, reply) {
    const id = await startCharacterRun(page, 'send', async () => {
        await page.locator('#send_textarea').fill(text);
        await page.locator('#send_but').click();
    });
    await expectRunStatus(page, id, 'completed');
    await expect.poll(async () => (await lastMessageText(page)).trim()).toBe(reply);
}

// These exercise the normal send path and the real chat viewport, including
// the asynchronous size messages from a sandboxed frontend frame.
test('reply viewport opens a long HTML reply at its start after iframe resize', async ({ page, characterModel }) => {
    const html = [
        '```html',
        '<!DOCTYPE html><html><body>',
        '<div id="card-start">LONG CARD START</div><div id="grow" style="height: 120px"></div><div>LONG CARD END</div>',
        '<script>setTimeout(() => { document.querySelector("#grow").style.height = "2000px"; }, 1200);</script>',
        '</body></html>',
        '```',
    ].join('\n');
    await characterModel([
        { content: 'Earlier history.\n\n'.repeat(80), stream: true },
        { content: html, stream: true },
    ], { streamOpenAi: true });
    await sendCharacterMessage(page, 'Make history', 'Earlier history.\n\n'.repeat(80).trim());
    await waitForRegenerateSettled(page);
    await page.locator('#send_textarea').fill('Show me the long card');
    await page.locator('#send_but').click();

    const chat = page.locator('#chat');
    const reply = chat.locator('.mes.last_mes');
    const frame = reply.locator('iframe.ed-frontend-frame__iframe');
    await expect(frame.contentFrame().locator('#card-start')).toHaveText('LONG CARD START', { timeout: 15_000 });
    await expect.poll(() => frame.evaluate(el => el.offsetHeight)).toBeLessThan(500);
    await expect.poll(() => frame.evaluate(el => el.offsetHeight)).toBeGreaterThan(1900);
    const replyPosition = () => reply.evaluate(row => {
        const view = document.querySelector('#chat').getBoundingClientRect();
        const box = row.getBoundingClientRect();
        return { top: box.top - view.top, bottom: box.bottom - view.bottom };
    });
    expect((await replyPosition()).bottom).toBeGreaterThan(100);
    await expect.poll(async () => (await replyPosition()).top).toBeGreaterThanOrEqual(-5);
    await expect.poll(async () => (await replyPosition()).top).toBeLessThan(80);
});

test('reply viewport stays at the new regex card when an earlier card expands', async ({ page, characterModel }) => {

    const earlierCard = [
        '```html', '<!DOCTYPE html><html><body>',
        '<div id="card-start">EARLIER CARD</div><div id="grow" style="height:120px"></div><input>',
        // Let the card report its real size even when Chromium pauses offscreen frame rendering.
        '<script>window.requestAnimationFrame = callback => setTimeout(callback, 0);</script>',
        '</body></html>', '```',
    ].join('\n');
    const newCard = [
        '```html', '<!DOCTYPE html><html><body>',
        '<div id="card-start">NEW CARD</div><div style="height:2000px"></div><input>',
        '</body></html>', '```',
    ].join('\n');
    await characterModel([
        { content: 'EARLIER_CARD', stream: true },
        { content: 'NEW_CARD', stream: true },
    ], { streamOpenAi: true });
    await page.evaluate(async rules => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        getContext().featureSettings.regex = rules.map(([id, replaceString]) => ({
            id, scriptName: id, findRegex: `/^${id}$/`, replaceString, trimStrings: [],
            placement: [2], markdownOnly: true, promptOnly: false, disabled: false,
            substituteRegex: 0, minDepth: null, maxDepth: null,
        }));
    }, [['EARLIER_CARD', earlierCard], ['NEW_CARD', newCard]]);

    const chat = page.locator('#chat');
    const reply = chat.locator(':scope > .mes.last_mes');
    const latestFrame = reply.locator('iframe.ed-frontend-frame__iframe');
    const earlierFrame = chat.locator('iframe.ed-frontend-frame__iframe').first();
    const openingOffset = () => reply.evaluate(row => {
        const viewport = row.parentElement;
        return Math.abs(row.getBoundingClientRect().top - viewport.getBoundingClientRect().top - viewport.clientTop - 8);
    });
    await page.locator('#send_textarea').fill('Show earlier card');
    await page.locator('#send_but').click();
    await expect(latestFrame.contentFrame().locator('#card-start')).toHaveText('EARLIER CARD');
    await waitForRegenerateSettled(page);
    await page.locator('#send_textarea').fill('Show new card');
    await page.locator('#send_but').click();
    await expect(latestFrame.contentFrame().locator('#card-start')).toHaveText('NEW CARD');
    await waitForRegenerateSettled(page);

    await expect.poll(() => latestFrame.evaluate(el => el.offsetHeight)).toBeGreaterThan(1900);
    await earlierFrame.contentFrame().locator('#grow').evaluate(el => { el.style.height = '2000px'; });
    await expect.poll(() => earlierFrame.evaluate(el => el.offsetHeight)).toBeGreaterThan(1900);
    await expect.poll(openingOffset).toBeLessThan(16);

    // Deliver the two host layout changes before the browser's scroll event,
    // reproducing the clamp caused by restoring a short historical frame.
    const [before, clamped, newMax] = await chat.evaluate(el => {
        const [earlier, latest] = el.querySelectorAll('iframe.ed-frontend-frame__iframe');
        const before = el.scrollTop;
        earlier.style.height = '60px';
        const clamped = el.scrollTop;
        latest.style.height = `${latest.offsetHeight + 300}px`;
        return [before, clamped, el.scrollHeight - el.clientHeight];
    });
    expect(clamped).toBeLessThan(before - 2);
    expect(clamped).toBeLessThan(newMax - 2);
    await expect.poll(openingOffset).toBeLessThan(16);
});

test.describe('reply viewport regressions', () => {


    test('reply viewport stays at the new tall-source regex card when both earlier and latest frames shrink then expand', async ({ page, characterModel }) => {
        const filler = Array.from({ length: 120 }, (_, i) => `/* source filler line ${i + 1} */`).join('\n');
        const earlierCard = [
            '```html', '<!DOCTYPE html><html><head><style>', filler, '</style></head><body>',
            '<div id="card-start">EARLIER CARD</div><div id="grow" style="height:120px"></div><input>',
            '<script>window.requestAnimationFrame = callback => setTimeout(callback, 0);</script>',
            '</body></html>', '```',
        ].join('\n');
        const newCard = [
            '```html', '<!DOCTYPE html><html><head><style>', filler, '</style></head><body>',
            '<div id="card-start">NEW CARD</div><div style="height:2000px"></div><input>',
            '</body></html>', '```',
        ].join('\n');
        await characterModel([
            { content: 'EARLIER_CARD', stream: true },
            { content: 'NEW_CARD', stream: true },
        ], { streamOpenAi: true });
        await page.evaluate(async rules => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            getContext().featureSettings.regex = rules.map(([id, replaceString]) => ({
                id, scriptName: id, findRegex: `/^${id}$/`, replaceString, trimStrings: [],
                placement: [2], markdownOnly: true, promptOnly: false, disabled: false,
                substituteRegex: 0, minDepth: null, maxDepth: null,
            }));
        }, [['EARLIER_CARD', earlierCard], ['NEW_CARD', newCard]]);

        const chat = page.locator('#chat');
        const reply = chat.locator(':scope > .mes.last_mes');
        const latestFrame = reply.locator('iframe.ed-frontend-frame__iframe');
        const earlierFrame = chat.locator('iframe.ed-frontend-frame__iframe').first();
        const openingOffset = () => reply.evaluate(row => {
            const viewport = row.parentElement;
            return Math.abs(row.getBoundingClientRect().top - viewport.getBoundingClientRect().top - viewport.clientTop - 8);
        });
        await page.locator('#send_textarea').fill('Show earlier card');
        await page.locator('#send_but').click();
        await expect(latestFrame.contentFrame().locator('#card-start')).toHaveText('EARLIER CARD');
        await waitForRegenerateSettled(page);
        await earlierFrame.contentFrame().locator('#grow').evaluate(el => { el.style.height = '2000px'; });
        await expect.poll(() => earlierFrame.evaluate(el => el.offsetHeight)).toBeGreaterThan(1900);

        await page.locator('#send_textarea').fill('Show new card');
        await page.locator('#send_but').click();
        await expect(latestFrame.contentFrame().locator('#card-start')).toHaveText('NEW CARD');
        await waitForRegenerateSettled(page);
        await expect.poll(() => latestFrame.evaluate(el => el.offsetHeight)).toBeGreaterThan(1900);
        await expect.poll(() => earlierFrame.evaluate(el => el.offsetHeight)).toBeGreaterThan(100);
        await expect.poll(openingOffset).toBeLessThan(16);
        await expect(chat).toHaveAttribute('data-reply-viewport-following', '');

        // Deliver simultaneous shrink on BOTH earlier and latest frames before the
        // browser's scroll event, then grow only the latest frame back.
        await chat.evaluate(el => {
            const [earlier, latest] = el.querySelectorAll('iframe.ed-frontend-frame__iframe');
            earlier.style.height = '60px';
            latest.style.height = '60px';
            void el.scrollTop;
            latest.style.height = '2200px';
        });
        await expect.poll(openingOffset).toBeLessThan(16);
        await expect(chat).toHaveAttribute('data-reply-viewport-following', '');
    });

    test('reply viewport keeps following across composer resize on a tall reply', async ({ page, characterModel }) => {
        const longReply = 'Long reply line.\n\n'.repeat(60).trim();
        await characterModel([
            { content: 'Earlier history.\n\n'.repeat(80), stream: true },
            { content: longReply, stream: true },
        ], { streamOpenAi: true });
        await sendCharacterMessage(page, 'Make history', 'Earlier history.\n\n'.repeat(80).trim());
        await waitForRegenerateSettled(page);
        await sendCharacterMessage(page, 'Show long reply', longReply);
        await waitForRegenerateSettled(page);

        const chat = page.locator('#chat');
        const reply = chat.locator('.mes.last_mes');
        const replyPosition = () => reply.evaluate(row => {
            const view = document.querySelector('#chat').getBoundingClientRect();
            const box = row.getBoundingClientRect();
            return { top: box.top - view.top, bottom: box.bottom - view.bottom };
        });
        await expect.poll(async () => (await replyPosition()).bottom).toBeGreaterThan(100);
        await expect.poll(async () => (await replyPosition()).top).toBeGreaterThanOrEqual(-5);
        await expect.poll(async () => (await replyPosition()).top).toBeLessThan(80);
        await expect(chat).toHaveAttribute('data-reply-viewport-following', '');

        const textarea = page.locator('#send_textarea');
        const emptyHeight = await textarea.evaluate(el => el.offsetHeight);
        const multiLineDraft = Array.from({ length: 8 }, (_, i) => `Draft line ${i + 1}`).join('\n');
        await textarea.fill(multiLineDraft);
        await expect.poll(() => textarea.evaluate(el => el.offsetHeight)).toBeGreaterThan(emptyHeight + 30);
        await textarea.fill('');
        await expect.poll(() => textarea.evaluate(el => el.offsetHeight)).toBeLessThanOrEqual(emptyHeight + 5);

        await expect(chat).toHaveAttribute('data-reply-viewport-following', '');
        await expect.poll(async () => (await replyPosition()).top).toBeGreaterThanOrEqual(-5);
        await expect.poll(async () => (await replyPosition()).top).toBeLessThan(80);
    });

    test('reply viewport opens a regenerated long HTML card at its start', async ({ page, characterModel }) => {
        const html = [
            '```html',
            '<!DOCTYPE html><html><body>',
            '<div id="card-start">LONG CARD START</div><div id="grow" style="height: 120px"></div><div>LONG CARD END</div>',
            '<script>setTimeout(() => { document.querySelector("#grow").style.height = "2000px"; }, 600);</script>',
            '</body></html>',
            '```',
        ].join('\n');
        await characterModel([
            { content: 'Earlier history.\n\n'.repeat(80), stream: true },
            { content: 'Initial short reply.', stream: true },
            { content: html, stream: true },
        ], { streamOpenAi: true });
        await sendCharacterMessage(page, 'Make history', 'Earlier history.\n\n'.repeat(80).trim());
        await waitForRegenerateSettled(page);
        await sendCharacterMessage(page, 'Show me a reply', 'Initial short reply.');
        await waitForRegenerateSettled(page);

        await chooseRegenerate(page);
        const chat = page.locator('#chat');
        const reply = chat.locator('.mes.last_mes');
        const frame = reply.locator('iframe.ed-frontend-frame__iframe');
        await expect(frame.contentFrame().locator('#card-start')).toHaveText('LONG CARD START', { timeout: 15_000 });
        await waitForRegenerateSettled(page);
        await expect.poll(() => frame.evaluate(el => el.offsetHeight)).toBeGreaterThan(1900);

        const replyPosition = () => reply.evaluate(row => {
            const view = document.querySelector('#chat').getBoundingClientRect();
            const box = row.getBoundingClientRect();
            return { top: box.top - view.top, bottom: box.bottom - view.bottom };
        });
        expect((await replyPosition()).bottom).toBeGreaterThan(100);
        await expect.poll(async () => (await replyPosition()).top).toBeGreaterThanOrEqual(-5);
        await expect.poll(async () => (await replyPosition()).top).toBeLessThan(80);
    });
});

test('reply viewport preserves history while pending and jumps explicitly to the new reply', async ({ page, characterModel }) => {
    const release = Promise.withResolvers();
    await characterModel([
        { content: 'History paragraph.\n\n'.repeat(80), stream: true },
        { content: 'The new reply is ready.', wait: release.promise, stream: true },
    ], { streamOpenAi: true });
    await sendCharacterMessage(page, 'Make history', 'History paragraph.\n\n'.repeat(80).trim());
    await waitForRegenerateSettled(page);
    const chat = page.locator('#chat');
    try {
        await page.locator('#send_textarea').fill('Question after history');
        await page.locator('#send_but').click();
        await expect(page.locator('#mes_stop')).toBeVisible();
        await chat.hover();
        await page.mouse.wheel(0, -1600);
        await expect.poll(() => chat.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeGreaterThan(500);
        const historyPosition = await chat.evaluate(async el => {
            let prev = el.scrollTop;
            for (let i = 0; i < 10; i++) {
                await new Promise(resolve => requestAnimationFrame(resolve));
                if (Math.abs(el.scrollTop - prev) < 1) break;
                prev = el.scrollTop;
            }
            return el.scrollTop;
        });
        release.resolve();
        await expect(chat.getByText('The new reply is ready.', { exact: true })).toBeAttached();
        await waitForRegenerateSettled(page);
        await expect.poll(() => page.evaluate(async () => {
            const { getCurrentChatGenerationTarget } = await window.__emberDeskTest.load('chat-ops');
            return getCurrentChatGenerationTarget()?.version;
        })).toBeTruthy();
        expect(Math.abs(await chat.evaluate(el => el.scrollTop) - historyPosition)).toBeLessThanOrEqual(5);
        const jump = page.locator('#chat_show_new_reply');
        await expect(jump).toBeVisible();
        await expect(jump).toHaveAccessibleName('查看新回复');
        await jump.focus();
        await jump.press('Enter');
        await expect(chat.getByText('The new reply is ready.', { exact: true })).toBeInViewport();
        await expect(chat.locator('.mes.last_mes')).toBeFocused();
        await expect(jump).toBeHidden();
    } finally {
        release.resolve();
    }
});

for (const [size, replyText] of [
    ['short', 'A short reply.'],
    ['medium', Array.from({ length: 7 }, (_, index) => `Reply paragraph ${index + 1}.`).join('\n\n')],
]) {
    test(`reply viewport shows the full ${size} turn when it fits`, async ({ page, characterModel }) => {
        await characterModel([
            { content: 'Earlier history.\n\n'.repeat(80), stream: true },
            { content: replyText, stream: true },
        ], { streamOpenAi: true });
        await sendCharacterMessage(page, 'Make history', 'Earlier history.\n\n'.repeat(80).trim());
        await waitForRegenerateSettled(page);
        await sendCharacterMessage(page, `Question for ${size} reply`, replyText);
        await waitForRegenerateSettled(page);
        const turnMetrics = () => page.locator('#chat').evaluate(chat => {
            const reply = chat.querySelector('.mes.last_mes');
            const question = reply.previousElementSibling;
            const viewport = chat.getBoundingClientRect();
            return {
                turnHeight: reply.getBoundingClientRect().bottom - question.getBoundingClientRect().top,
                viewportHeight: chat.clientHeight,
                questionTop: question.getBoundingClientRect().top - viewport.top,
                replyBottom: reply.getBoundingClientRect().bottom - viewport.bottom,
            };
        });
        const metrics = await turnMetrics();
        expect(metrics.turnHeight).toBeLessThan(metrics.viewportHeight);
        await expect.poll(async () => (await turnMetrics()).questionTop).toBeGreaterThanOrEqual(-2);
        await expect.poll(async () => (await turnMetrics()).replyBottom).toBeLessThanOrEqual(2);
    });
}

test('non-stream feedback follows explicit send and regenerate, but not a reader scrolling back', async ({ page, characterModel }) => {
    const send = Promise.withResolvers();
    const regenerate = Promise.withResolvers();
    await characterModel([
        { content: 'history line\n\n'.repeat(80) },
        { content: 'complete reply', wait: send.promise },
        { content: 'replacement reply', wait: regenerate.promise },
    ]);
    await sendCharacterMessage(page, 'history', 'history line\n\n'.repeat(80).trim());
    const chat = page.locator('#chat');
    const scrollUp = () => chat.evaluate(el => { el.scrollTop = 0; });
    const bottomGap = () => chat.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
    try {
        await scrollUp();
        expect(await bottomGap()).toBeGreaterThan(100);
        await page.locator('#send_textarea').fill('new question');
        await page.locator('#send_but').click();
        await expect(chat.getByText('new question', { exact: true })).toBeVisible();
        await expect(page.locator('#mes_stop')).toBeVisible();
        await expect(chat.getByRole('status')).toHaveText('等待回复…');
        await expect(chat.getByText('new question', { exact: true })).toBeInViewport();
        await expect(chat.getByRole('status')).toBeInViewport();
        await scrollUp();
        send.resolve();
        await expect(chat.getByText('complete reply', { exact: true })).toBeAttached();
        await expect(chat.getByRole('status')).toHaveCount(0);
        await expect.poll(bottomGap).toBeGreaterThan(100);
        await chooseRegenerate(page);
        await expect(chat.getByRole('status')).toHaveText('重新生成中…');
        await expect.poll(bottomGap).toBeLessThan(5);
        regenerate.resolve();
        await expect(chat.getByText('replacement reply', { exact: true })).toBeVisible();
    } finally {
        send.resolve();
        regenerate.resolve();
    }
});

test('non-stream feedback retries a failed reply without duplicating the submitted message', async ({ page, characterModel }) => {
    const requests = await characterModel([{ status: 500 }, { status: 500 }, { content: 'reply after retry' }]);
    await page.locator('#send_textarea').fill('retry this question');
    await page.locator('#send_but').click();
    const chat = page.locator('#chat');
    const failure = chat.getByRole('status').filter({ hasText: /回复失败|Reply failed/ });
    await expect(failure).toBeVisible();
    await chat.getByRole('button', { name: '重试', exact: true }).click();
    await expect(failure).toHaveCount(0, { timeout: 1500 });
    await expect(chat.getByText('reply after retry', { exact: true })).toBeVisible();
    await expect(chat.getByText('retry this question', { exact: true })).toHaveCount(1);
    expect(requests).toHaveLength(3);
});

test('Ctrl+Enter sends a multiline draft and regenerates with the latest prompt when empty', async ({ page, characterModel }) => {
    const requests = await characterModel([{ content: 'KEYBOARD_ORIGINAL' }, { content: 'KEYBOARD_REPLACEMENT' }]);
    const composer = page.locator('#send_textarea');
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        getContext().chatCompletionSettings.send_if_empty = 'EMPTY_SHORTCUT_MUST_NOT_SEND';
    });

    await composer.fill('ORIGINAL_PROMPT');
    await composer.press('Enter');
    await composer.press('Shift+Enter');
    await composer.pressSequentially('second paragraph');
    await expect(composer).toHaveValue('ORIGINAL_PROMPT\n\nsecond paragraph');
    expect(requests).toHaveLength(0);
    await expectRunStatus(page, await startCharacterRun(page, 'send', () => composer.press('Control+Enter')), 'completed');
    await expect.poll(() => lastMessageText(page)).toBe('KEYBOARD_ORIGINAL');
    await expect(composer).toHaveValue('');

    await composer.press('Control+ArrowUp');
    const editor = page.locator('#curEditTextarea');
    await editor.fill('LATEST_PROMPT');
    await composer.fill('keep this draft');

    await composer.press('Control+Enter');
    await expect(editor).toHaveCount(0);
    await expect(composer).toHaveValue('keep this draft');
    expect((await chatSnapshot(page)).filter(message => message.is_user).map(message => message.mes)).toEqual(['LATEST_PROMPT']);
    expect(requests).toHaveLength(1);

    await composer.press('Control+a');
    await composer.press('Backspace');
    await expect(composer).toHaveValue('');
    await expectRunStatus(page, await startCharacterRun(page, 'regenerate', () => composer.press('Control+Enter')), 'completed');
    await expect.poll(() => lastMessageText(page)).toBe('KEYBOARD_REPLACEMENT');
    expect((await chatSnapshot(page)).filter(message => message.is_user).map(message => message.mes)).toEqual(['LATEST_PROMPT']);
    expect(requests).toHaveLength(2);
    expect(JSON.stringify(requests[0].messages)).toContain('ORIGINAL_PROMPT');
    expect(JSON.stringify(requests[1].messages)).toContain('LATEST_PROMPT');
    expect(JSON.stringify(requests[1].messages)).not.toMatch(/ORIGINAL_PROMPT|KEYBOARD_ORIGINAL|EMPTY_SHORTCUT_MUST_NOT_SEND|keep this draft/);
});

test('Ctrl+Enter sends a pending attachment without draft text', async ({ page, characterModel }) => {
    const requests = await characterModel([{ content: 'ATTACHMENT_REPLY' }]);
    const composer = page.locator('#send_textarea');
    await expect(composer).toHaveValue('');
    await page.locator('#file_form_input').setInputFiles({ name: 'keyboard.txt', mimeType: 'text/plain', buffer: Buffer.from('SHORTCUT_ATTACHMENT') });
    await expectRunStatus(page, await startCharacterRun(page, 'send', () => composer.press('Control+Enter')), 'completed');
    await expect.poll(() => lastMessageText(page)).toBe('ATTACHMENT_REPLY');
    expect(requests).toHaveLength(1);
    expect(JSON.stringify(requests[0].messages)).toContain('SHORTCUT_ATTACHMENT');
});

test('non-stream feedback can stop attachment preparation without losing the draft', async ({ page, characterModel }) => {
    const requests = await characterModel([]);
    const uploading = Promise.withResolvers();
    const releaseUpload = Promise.withResolvers();
    await page.route('**/api/files/upload', async route => {
        uploading.resolve();
        await releaseUpload.promise;
        await route.continue();
    });
    const input = page.locator('#file_form_input');
    const draft = page.locator('#send_textarea');
    await input.setInputFiles({ name: 'keep.txt', mimeType: 'text/plain', buffer: Buffer.from('keep this attachment') });
    await draft.fill('keep this draft');
    try {
        await page.locator('#send_but').click();
        await uploading.promise;
        await expect(page.locator('#chat').getByText('keep this draft', { exact: true })).toBeVisible();
        const uploaded = page.waitForResponse('**/api/files/upload');
        await page.locator('#mes_stop').click();
        releaseUpload.resolve();
        expect((await uploaded).ok()).toBe(true);
        await expect(page.locator('#chat').getByText('keep this draft', { exact: true })).toHaveCount(0);
        await expect(draft).toHaveValue('keep this draft');
        expect(await input.evaluate(el => [...el.files].map(file => file.name))).toEqual(['keep.txt']);
        expect(requests).toHaveLength(0);
    } finally {
        releaseUpload.resolve();
    }
});

/**
 * Waits for an in-flight generation to fully settle — every end path
 * (success, failed-and-restored, user-abort) clears is_send_press and the
 * streaming processor.
 */
async function waitForRegenerateSettled(page) {
    await expect.poll(async () => page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const script = await window.__emberDeskTest.load('generation-runtime');
        return script.isGenerating() === false
            && getContext().streamingProcessor === null;
    }), { timeout: 30_000 }).toBe(true);
}

async function lastMessageText(page) {
    return page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const script = getContext();
        return String(script.chat.at(-1)?.mes ?? '');
    });
}

async function chatSnapshot(page) {
    return page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        return context.chat.map(message => ({
            is_user: Boolean(message.is_user),
            is_system: Boolean(message.is_system),
            mes: String(message.mes ?? ''),
            toolInvocations: Array.isArray(message.extra?.tool_invocations),
        }));
    });
}

test('continues the saved role reply through the React options menu', async ({ page, characterModel }) => {
    const requests = await characterModel([
        { content: 'ORIGINAL_REPLY' },
        { content: 'CONTINUATION' },
        { status: 500 },
        { status: 500 },
        { content: ' RETRIED_SUFFIX' },
        { content: 'CANCELLED_SUFFIX', holdOpen: true },
        { status: 500 },
        { status: 500 },
        { content: 'KEYBOARD_REGENERATED' },
    ]);
    const options = page.locator('#options_button');
    const item = page.locator('#option_continue');
    await options.click();
    await expect(item).toBeVisible();
    await expect(item).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(options).toHaveAttribute('aria-expanded', 'false');

    await sendCharacterMessage(page, 'continue this story', 'ORIGINAL_REPLY');
    const before = await chatSnapshot(page);
    await page.locator('#send_textarea').fill('unsent draft');

    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).first().click();
    const preview = async trigger => {
        const pending = page.waitForResponse(response => response.url().endsWith('/generation/preview'));
        await trigger();
        const response = await pending;
        return { request: response.request().postDataJSON(), messages: JSON.stringify((await response.json()).messages) };
    };
    const sendPreview = await preview(() => page.getByRole('button', { name: '查看 Prompt' }).first().click());
    expect(sendPreview.request.action).toBe('send');
    expect(sendPreview.messages).toContain('unsent draft');
    const action = page.locator('.prompt-inspector-meta select').first();
    const regenPreview = await preview(() => action.selectOption('regenerate'));
    expect(regenPreview.request.action).toBe('regenerate');
    expect(regenPreview.messages).toContain('continue this story');
    expect(regenPreview.messages).not.toMatch(/unsent draft|ORIGINAL_REPLY/);
    const continuePreview = await preview(() => action.selectOption('continue'));
    expect(continuePreview.request.action).toBe('continue');
    expect(continuePreview.messages).toContain('ORIGINAL_REPLY');
    expect(continuePreview.messages).not.toContain('unsent draft');
    expect(requests).toHaveLength(1);
    await page.keyboard.press('Escape');

    const continueReply = async () => {
        await options.click();
        await expect(item).toBeVisible({ timeout: 5_000 });
        await expect(item).toBeEnabled();
        return startCharacterRun(page, 'continue', () => item.click());
    };
    const created = page.waitForRequest(request => request.url().endsWith('/generation/create')
        && request.postDataJSON()?.action === 'continue');
    await expectRunStatus(page, await continueReply(), 'completed');
    expect((await created).postDataJSON()).toMatchObject({
        avatar_url: expect.any(String), file_name: expect.any(String), version: expect.any(String),
    });
    await expect.poll(() => lastMessageText(page)).toMatch(/^ORIGINAL_REPLY\s*CONTINUATION$/);
    const after = await chatSnapshot(page);
    expect(after.slice(0, -1)).toEqual(before.slice(0, -1));
    expect(after).toHaveLength(before.length);
    expect(JSON.stringify(requests[1].messages)).toContain('ORIGINAL_REPLY');
    expect(JSON.stringify(requests[1].messages)).not.toContain('unsent draft');
    await expect(page.locator('#send_textarea')).toHaveValue('unsent draft');

    await waitForRegenerateSettled(page);
    await expectRunStatus(page, await continueReply(), 'failed');
    const retry = page.locator('#chat .mes').last().getByRole('button', { name: '重试', exact: true });
    await expect(retry).toBeVisible();
    expect(await chatSnapshot(page)).toEqual(after);
    expect(requests).toHaveLength(4);
    await expectRunStatus(page, await startCharacterRun(page, 'continue', () => retry.click()), 'completed');
    await expect.poll(() => lastMessageText(page)).toContain('CONTINUATION RETRIED_SUFFIX');
    const retried = await chatSnapshot(page);
    expect(retried).toHaveLength(before.length);

    const stopped = await continueReply();
    await expect(page.locator('#chat')).toContainText('CANCELLED_SUFFIX');
    await page.locator('#mes_stop').click();
    await expectRunStatus(page, stopped, 'cancelled');
    await expect(page.locator('#chat')).not.toContainText('CANCELLED_SUFFIX');
    expect(await chatSnapshot(page)).toEqual(retried);

    // Unlike the failed continuation's Retry button, the empty shortcut replaces the reply.
    await expectRunStatus(page, await continueReply(), 'failed');
    await expect(retry).toBeVisible();
    const composer = page.locator('#send_textarea');
    await composer.press('Control+a');
    await composer.press('Backspace');
    await expect(composer).toHaveValue('');
    await expectRunStatus(page, await startCharacterRun(page, 'regenerate', () => composer.press('Control+Enter')), 'completed');
    await expect.poll(() => lastMessageText(page)).toBe('KEYBOARD_REGENERATED');
    expect((await chatSnapshot(page)).slice(0, -1)).toEqual(before.slice(0, -1));
    expect(JSON.stringify(requests.at(-1).messages)).not.toContain('ORIGINAL_REPLY');
});

async function startTemporaryChat(page) {
    await page.locator('#options_button').click();
    await page.locator('#option_start_new_chat').click();
}

test('temporary assistant uses the edited in-memory prompt on empty Ctrl+Enter', async ({ page, characterModel }) => {
    const requests = await characterModel([{ content: 'TEMPORARY_ORIGINAL' }, { content: 'TEMPORARY_REPLACEMENT' }], { temporary: true });
    await startTemporaryChat(page);
    const composer = page.locator('#send_textarea');
    await composer.fill('TEMPORARY_OLD_PROMPT');
    await expectRunStatus(page, await startCharacterRun(page, 'send', () => composer.press('Control+Enter')), 'completed');
    await expect.poll(() => lastMessageText(page)).toBe('TEMPORARY_ORIGINAL');

    await composer.press('Control+ArrowUp');
    const editor = page.locator('#curEditTextarea');
    await editor.fill('TEMPORARY_LATEST_PROMPT');
    await composer.press('Control+Enter');
    await expect(editor).toHaveCount(0);
    await expectRunStatus(page, await startCharacterRun(page, 'regenerate', () => composer.press('Control+Enter')), 'completed');
    await expect.poll(() => lastMessageText(page)).toBe('TEMPORARY_REPLACEMENT');
    expect(requests).toHaveLength(2);
    expect(JSON.stringify(requests[1].messages)).toContain('TEMPORARY_LATEST_PROMPT');
    expect(JSON.stringify(requests[1].messages)).not.toMatch(/TEMPORARY_OLD_PROMPT|TEMPORARY_ORIGINAL/);
});

test('temporary assistant regenerates with a browser action and cancels visibly when the step POST fails', async ({ page, characterModel }) => {
    const requests = await characterModel([
        { tool: 'custom', content: 'browser input' }, { tool: 'last', content: 'INITIAL_TEMPORARY_REPLY' },
        { tool: 'custom', content: 'fail action' }, { tool: 'last', content: 'REGENERATED_TEMPORARY_REPLY' },
        { tool: 'custom', content: 'fail reply' },
        { tool: 'custom', content: 'continued input' }, { tool: 'last', content: ' CONTINUED_TEMPORARY_REPLY' },
    ], { temporary: true, streamOpenAi: true });
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const { feature_settings } = await window.__emberDeskTest.load('feature-settings');
        feature_settings.tool_bindings = [{ name: 'custom', enabled: true,
            actionBody: 'if (args.content === "fail action") throw new Error("controlled action failure"); return "browser:" + args.content;' }];
        getContext().chatCompletionSettings.reply_pipeline = { enabled: true, steps: [{ tool: 'custom' }, { tool: 'last' }] };
    });
    const writes = [];
    page.on('request', request => {
        if (/\/api\/(?:backends\/chat-completions\/generate|chats\/save)$/.test(request.url())) writes.push(request.url());
    });
    await startTemporaryChat(page);
    const composer = page.locator('#send_textarea');
    await composer.fill('temporary pipeline question');
    await page.locator('#file_form_input').setInputFiles({ name: 'temporary.txt', mimeType: 'text/plain', buffer: Buffer.from('TEMPORARY_ATTACHMENT') });
    const send = await startCharacterRun(page, 'send', () => page.locator('#send_but').click());
    await expectRunStatus(page, send, 'completed');
    await expect.poll(() => lastMessageText(page)).toContain('INITIAL_TEMPORARY_REPLY');
    const browserReceipt = requests[1].messages.find(message => message.role === 'tool');
    expect(browserReceipt).toBeDefined();
    expect(JSON.parse(browserReceipt.content)).toMatchObject({ result: 'browser:browser input' });
    await composer.fill('untouched draft');
    const regenerated = await regenerateCharacter(page);
    await expectRunStatus(page, regenerated, 'completed');
    await expect.poll(() => lastMessageText(page)).toContain('REGENERATED_TEMPORARY_REPLY');
    const regeneratedReply = await lastMessageText(page);
    expect(JSON.stringify(requests[2].messages)).toContain('TEMPORARY_ATTACHMENT');
    expect(JSON.stringify(requests[2].messages)).not.toContain('INITIAL_TEMPORARY_REPLY');
    const failedReceipt = requests[3].messages.find(message => message.role === 'tool');
    expect(failedReceipt).toBeDefined();
    expect(JSON.parse(JSON.parse(failedReceipt.content).result)).toEqual({ ok: false, error: 'controlled action failure' });

    const stepRoute = '**/generation/*/step';
    await page.route(stepRoute, route => route.fulfill({ status: 503, json: { error: 'controlled_step_reply_failure' } }));
    const cancelled = await regenerateCharacter(page);
    await expect(page.getByText('controlled_step_reply_failure', { exact: true })).toBeVisible();
    await expectRunStatus(page, cancelled, 'cancelled');
    await expect(page.locator('body')).not.toHaveAttribute('data-workspace-generation-running');
    expect(await lastMessageText(page)).toBe(regeneratedReply);
    expect(requests).toHaveLength(5);
    await page.unroute(stepRoute);

    const continued = await startCharacterRun(page, 'continue', async () => {
        await page.locator('#options_button').click();
        await page.locator('#option_continue').click();
    });
    await expectRunStatus(page, continued, 'completed');
    await expect.poll(() => lastMessageText(page)).toContain('CONTINUED_TEMPORARY_REPLY');
    expect(await lastMessageText(page)).toMatch(/REGENERATED_TEMPORARY_REPLY[\s\S]*CONTINUED_TEMPORARY_REPLY/);
    expect(requests[5].tool_choice).toBe('required');
    expect(requests[5].tools.map(tool => tool.function.name)).toEqual(['custom']);
    expect(requests[6].tool_choice).toBe('required');
    expect(requests[6].tools.map(tool => tool.function.name)).toEqual(['last']);
    expect((await chatSnapshot(page)).filter(message => message.is_user)).toHaveLength(1);
    await expect(composer).toHaveValue('untouched draft');
    expect(writes).toEqual([]);
});

test('leaving a temporary assistant before create arrives prevents the model from starting', async ({ page, characterModel }) => {
    const requests = await characterModel([{ content: 'UNEXPECTED_REPLY' }], { temporary: true });
    await startTemporaryChat(page);
    const arrived = Promise.withResolvers();
    const release = Promise.withResolvers();
    await page.route('**/generation/create', async route => {
        arrived.resolve(route.request().postDataJSON());
        await release.promise;
        await route.continue();
    });
    const created = page.waitForResponse(response => response.url().endsWith('/generation/create'));
    await page.locator('#send_textarea').fill('leave before create');
    await page.locator('#send_but').click();
    const { requestId } = await arrived.promise;
    try {
        const cancellation = page.waitForResponse(response => response.url().endsWith('/generation/cancel'));
        await startTemporaryChat(page);
        const response = await cancellation;
        expect(response.status()).toBe(204);
        expect(response.request().postDataJSON()).toEqual({ temporary: true, requestId });
    } finally {
        release.resolve();
    }
    expect(await (await created).json()).toMatchObject({ status: 'cancelled', temporary: true });
    expect(requests).toEqual([]);
    expect((await chatSnapshot(page)).filter(message => !message.is_system)).toEqual([]);
});

test('navigating away from a running temporary assistant cancels the shared run', async ({ page, characterModel }) => {
    await characterModel([{ content: 'TEMPORARY_STREAM', holdOpen: true }], { temporary: true, streamOpenAi: true });
    await startTemporaryChat(page);
    await page.locator('#send_textarea').fill('leave while streaming');
    const id = await startCharacterRun(page, 'send', () => page.locator('#send_but').click());
    await expect(page.locator('#chat')).toContainText('TEMPORARY_STREAM');
    await expectRunStatus(page, id, 'running');
    await page.goto('about:blank');
    await expectRunStatus(page, id, 'cancelled');
});

test.describe('chat regenerate', () => {

    test('replaces the whole generated turn and never touches the composer or the user message', async ({ page, characterModel }) => {
        const requests = await characterModel([
            { content: 'ORIGINAL_REPLY' },
            { content: 'REGENERATED_REPLY' },
        ]);

        await sendCharacterMessage(page, 'first question', 'ORIGINAL_REPLY');
        let snapshot = await chatSnapshot(page);
        expect(snapshot.at(-1).mes).toContain('ORIGINAL_REPLY');
        const baseLength = snapshot.length;

        // Persist a same-turn pipeline/tool card and second reply so regeneration reads them from the canonical chat.
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            const toolCard = {
                is_user: false,
                is_system: true,
                name: 'pipeline',
                send_date: '2024-01-01',
                mes: 'pipeline card',
                extra: { tool_invocations: [{ name: 'analyze', arguments: '{}', result: 'old-analysis' }] },
            };
            const assistantReply = {
                is_user: false,
                is_system: false,
                name: '',
                send_date: '2024-01-01',
                mes: 'SECOND_OLD_REPLY',
                extra: { api: 'openai', model: 'gpt-4o-mini' },
            };
            context.chat.push(toolCard, assistantReply);
            if (!await context.saveChat()) throw new Error('Could not save the same-turn fixture');
        });

        // An unsent composer draft must survive regeneration untouched.
        await page.locator('#send_textarea').fill('unsent draft text');
        await expect(page.locator('#send_textarea')).toHaveValue('unsent draft text');

        await expectRunStatus(page, await regenerateCharacter(page), 'completed');
        await expect.poll(() => lastMessageText(page)).toBe('REGENERATED_REPLY');

        // The tool card and BOTH old replies are gone; exactly one new reply sits
        // at the end — no extra user message was added.
        snapshot = await chatSnapshot(page);
        expect(snapshot).toHaveLength(baseLength);
        expect(snapshot.filter(m => m.is_user)).toHaveLength(1);
        expect(snapshot.find(m => m.is_user).mes).toBe('first question');
        expect(snapshot.filter(m => m.toolInvocations)).toHaveLength(0);
        expect(snapshot.at(-1).is_user).toBe(false);
        expect(snapshot.at(-1).mes).toContain('REGENERATED_REPLY');
        expect(snapshot.at(-1).mes).not.toContain('SECOND_OLD_REPLY');
        expect(snapshot.at(-1).mes).not.toContain('ORIGINAL_REPLY');

        // The request went out with the same user context but without any of
        // the removed turn's content.
        const request = requests.at(-1);
        const wire = JSON.stringify(request.messages);
        expect(wire).toContain('first question');
        expect(wire).not.toContain('SECOND_OLD_REPLY');
        expect(wire).not.toContain('ORIGINAL_REPLY');
        expect(wire).not.toContain('old-analysis');
        expect(request.messages.filter(m => m.role === 'tool')).toHaveLength(0);

        // Composer draft preserved.
        const draft = await page.evaluate(() => document.querySelector('#send_textarea')?.value ?? '');
        expect(draft).toBe('unsent draft text');
    });

    test('generates a reply when the last message is a user message', async ({ page, characterModel }) => {
        const requests = await characterModel([
            { content: 'FIRST_REPLY' },
            { content: 'FOLLOWUP_REPLY' },
        ]);

        await sendCharacterMessage(page, 'first question', 'FIRST_REPLY');
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('chat-session-runtime');
            await script.sendMessageAsUser('second question');
        });

        await expectRunStatus(page, await regenerateCharacter(page), 'completed');
        await expect.poll(() => lastMessageText(page)).toBe('FOLLOWUP_REPLY');

        const snapshot = await chatSnapshot(page);
        expect(snapshot.filter(m => m.is_user)).toHaveLength(2);
        expect(snapshot.at(-1).is_user).toBe(false);
        expect(snapshot.at(-1).mes).toContain('FOLLOWUP_REPLY');

        const request = requests.at(-1);
        const wire = JSON.stringify(request.messages);
        expect(wire).toContain('second question');
        expect(wire).toContain('FIRST_REPLY');
    });

    test('can stop while preparing a replacement without sending create', async ({ page, characterModel }) => {
        const requests = await characterModel([{ content: 'EARLY_STOP_ORIGINAL' }]);
        await sendCharacterMessage(page, 'first question', 'EARLY_STOP_ORIGINAL');
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const settings = getContext().chatCompletionSettings;
            settings.temperature = settings.temperature === 0.25 ? 0.5 : 0.25;
        });
        const gate = Promise.withResolvers();
        const settingsStarted = Promise.withResolvers();
        const settingsSaved = page.waitForResponse('**/api/settings/save');
        let creates = 0;
        page.on('request', request => {
            if (request.url().endsWith('/generation/create')) creates++;
        });
        await page.route('**/api/settings/save', async route => {
            settingsStarted.resolve();
            await gate.promise;
            await route.continue();
        });
        try {
            await chooseRegenerate(page);
            await settingsStarted.promise;
            const status = page.locator('#chat').getByRole('status');
            await expect(status).toHaveText('重新生成中…', { timeout: 2_000 });
            const entrance = await status.evaluate(element => {
                const animation = element.getAnimations()[0];
                if (!animation) return null;
                const style = getComputedStyle(element);
                const duration = Number(animation.effect?.getComputedTiming().duration ?? 0);
                animation.pause();
                animation.currentTime = 0;
                const startTransform = getComputedStyle(element).transform;
                const startOpacity = getComputedStyle(element).opacity;
                animation.currentTime = duration;
                const endTransform = getComputedStyle(element).transform;
                return {
                    name: style.animationName,
                    duration,
                    fillMode: style.animationFillMode,
                    startTransform,
                    endTransform,
                    startOpacity,
                };
            });
            expect(entrance).not.toBeNull();
            expect(entrance.name).not.toBe('none');
            expect(entrance.duration).toBeGreaterThan(0);
            expect(entrance.fillMode).toBe('both');
            expect(entrance.startTransform).not.toBe(entrance.endTransform);
            expect(entrance.startOpacity).toBe('1');
            await expect(page.locator('#chat').getByText('EARLY_STOP_ORIGINAL', { exact: true })).toHaveCount(0);
            await page.locator('#mes_stop').click();
            await expect(page.locator('#chat').getByText('EARLY_STOP_ORIGINAL', { exact: true })).toBeVisible();
            await expect(page.locator('#mes_stop')).toBeHidden();
        } finally {
            gate.resolve();
        }
        await settingsSaved;
        await page.unrouteAll({ behavior: 'wait' });
        await waitForRegenerateSettled(page);
        expect(creates).toBe(0);
        expect(requests).toHaveLength(1);
    });

    test('can stop a persisted replacement while create is delayed', async ({ page, characterModel }) => {
        await characterModel([{ content: 'DELAYED_CREATE_ORIGINAL' }, { content: 'UNWANTED_PARTIAL', holdOpen: true }], { streamOpenAi: true });
        await sendCharacterMessage(page, 'first question', 'DELAYED_CREATE_ORIGINAL');
        const release = Promise.withResolvers();
        const serverCreated = Promise.withResolvers();
        await page.route('**/generation/create', async route => {
            const response = await route.fetch();
            serverCreated.resolve((await response.json()).id);
            await release.promise;
            await route.fulfill({ response });
        });
        try {
            await chooseRegenerate(page);
            const id = await serverCreated.promise;
            await expect(page.locator('#chat').getByRole('status')).toHaveText('重新生成中…', { timeout: 2_000 });
            await expect(page.locator('#mes_stop')).toBeVisible();
            await page.locator('#mes_stop').click();
            await expectRunStatus(page, id, 'cancelled');
        } finally {
            release.resolve();
        }
        await expect(page.locator('#chat').getByText('DELAYED_CREATE_ORIGINAL', { exact: true })).toBeVisible();
        await expect(page.locator('#chat').getByText('UNWANTED_PARTIAL', { exact: true })).toHaveCount(0);
    });

    test('keeps the streamed replacement on screen while the saved reply reloads', async ({ page, characterModel }) => {
        const finish = Promise.withResolvers();
        await characterModel([{ content: 'HANDOFF_ORIGINAL' }, { content: 'HANDOFF_REPLACEMENT', finish: finish.promise }], { streamOpenAi: true });
        await sendCharacterMessage(page, 'first question', 'HANDOFF_ORIGINAL');
        const originalSlot = await page.locator('#chat .mes').filter({ hasText: 'HANDOFF_ORIGINAL' }).getAttribute('mesid');
        const name = await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().getCurrentChatId());
        const releaseReload = Promise.withResolvers();
        const reloadStarted = Promise.withResolvers();
        try {
            const id = await regenerateCharacter(page);
            const reply = page.locator(`#chat .mes[mesid="${originalSlot}"]`);
            await expect(reply.getByText('HANDOFF_REPLACEMENT', { exact: true })).toBeVisible();
            await expect(reply.getByRole('status')).toHaveText('重新生成中…');
            await expect(page.locator('#chat').getByText('HANDOFF_ORIGINAL', { exact: true })).toHaveCount(0);
            await page.route('**/api/chats/get', async route => {
                reloadStarted.resolve();
                await releaseReload.promise;
                await route.continue();
            });
            finish.resolve();
            await expectRunStatus(page, id, 'completed');
            await reloadStarted.promise;
            await expect(reply.getByText('HANDOFF_REPLACEMENT', { exact: true })).toBeVisible();
            await expect(reply.getByRole('status')).toHaveCount(0);
            await expect(page.locator('#mes_stop')).toBeHidden();
            await expect(page.locator('#chat').getByText('HANDOFF_ORIGINAL', { exact: true })).toHaveCount(0);
        } finally {
            finish.resolve();
            releaseReload.resolve();
        }
        await expect.poll(() => lastMessageText(page)).toBe('HANDOFF_REPLACEMENT');
        await page.unrouteAll({ behavior: 'wait' });
        await page.reload();
        await testSetup.awaitST({ page });
        await page.evaluate(async ({ character, chat }) => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            const context = getContext();
            await context.selectCharacterById(context.characters.findIndex(card => card.name === character));
            await context.openCharacterChat(chat);
        }, { character: characterName, chat: name });
        await expect(page.locator('#chat').getByText('HANDOFF_REPLACEMENT', { exact: true })).toHaveCount(1);
        await expect(page.locator('#chat').getByText('HANDOFF_ORIGINAL', { exact: true })).toHaveCount(0);
    });

    test('preserves the previous reply when server regeneration fails outright', async ({ page, characterModel }) => {
        const requests = await characterModel([{ content: 'KEEP_ME_REPLY' }, { status: 500 }]);

        await sendCharacterMessage(page, 'first question', 'KEEP_ME_REPLY');
        const snapshotBefore = await chatSnapshot(page);
        expect(snapshotBefore.at(-1).mes).toContain('KEEP_ME_REPLY');

        await expectRunStatus(page, await regenerateCharacter(page), 'failed');
        await expect(page.getByText('重新生成失败，请重试。', { exact: true })).toBeVisible();
        await expect(page.locator('#chat').getByText('KEEP_ME_REPLY', { exact: true })).toBeVisible();

        // A failed server run never commits its replacement turn.
        const snapshotAfter = await chatSnapshot(page);
        expect(snapshotAfter).toEqual(snapshotBefore);
        expect(requests).toHaveLength(3);
    });

    test('keeps the saved reply after stopping a server regeneration', async ({ page }) => {

        let attempts = 0;
        let firstPrompt;
        const model = createServer(async (req, res) => {
            let body = '';
            for await (const chunk of req) body += chunk;
            if (!body.includes('first question')) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }], choices: [{ message: { content: 'ready' } }] }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'text/event-stream' });
            const text = ++attempts === 1 ? 'OLD_REPLY' : 'PARTIAL_NEW_';
            if (attempts === 1) firstPrompt = body;
            res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
            if (attempts === 1) res.end('data: [DONE]\n\n');
        });
        await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
        let originalSettings = null;
        try {
            await testSetup.awaitST({ page });
            await selectCharacterInFreshChat(page, characterName);
            await enableOpenAi(page, { streamOpenAi: true });
            originalSettings = await snapshotCanonicalSettings(page);
            const chatName = await page.evaluate(async endpoint => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                const context = getContext();
                Object.assign(context.chatCompletionSettings, { custom_url: endpoint, reply_pipeline: { enabled: false } });
                const script1 = await window.__emberDeskTest.load('foundation');
                const script2 = await window.__emberDeskTest.load('settings-runtime');
                const script3 = await window.__emberDeskTest.load('generation-runtime');
                const script4 = await window.__emberDeskTest.load('foundation');
                const book = await fetch('/api/worldinfo/edit', {
                    method: 'POST', headers: script1.getRequestHeaders(), body: JSON.stringify({ name: 'Runtime handoff', data: { entries: {
                        1: { uid: 1, key: ['no match'], content: 'Original world marker', order: 100, position: 0 },
                        2: { uid: 2, key: ['runtime-scan-key'], content: 'Browser scan lore marker', order: 90, position: 0 },
                        3: { uid: 3, key: ['excluded-scan-key'], content: 'Filtered lore marker', order: 80, position: 0 },
                    } } }),
                });
                if (!book.ok) throw new Error(`World fixture failed: ${book.status}`);
                const { setWorldInfoGlobalActiveNames, updateWorldInfoList } = await window.__emberDeskTest.load('world-info');
                await updateWorldInfoList();
                const selected = setWorldInfoGlobalActiveNames(['Runtime handoff']);
                if (!selected.includes('Runtime handoff')) throw new Error('World fixture was not selected');
                // The UI commits this setting on a debounce; persist it with the endpoint fixture now.
                const { world_info } = await window.__emberDeskTest.load('world-info-state');
                world_info.globalSelect = selected;
                await script2.saveSettings(0, { strict: true });
                const { setComposerValue } = await window.__emberDeskTest.load('foundation');
                setComposerValue('first question');
                script3.setExtensionPrompt('handoff-scan', 'runtime-scan-key', 0, 0, true, 0, async () => true);
                script3.setExtensionPrompt('handoff-filtered', 'excluded-scan-key', 0, 0, true, 0, async () => false);
                await script4.eventSource.emit(script4.event_types.WORLDINFO_FORCE_ACTIVATE, [
                    { world: 'Runtime handoff', uid: 1, content: 'Browser temporary lore marker', order: 100, position: 0 },
                ]);
                return context.characters[context.characterId].chat;
            }, `http://127.0.0.1:${model.address().port}/v1`);
            await page.getByRole('button', { name: '取消并关闭' }).click();
            await page.locator('#file_form_input').setInputFiles({ name: 'read-me.txt', mimeType: 'text/plain', buffer: Buffer.from('Managed browser attachment marker') });
            const drawer = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).first();
            await drawer.click();
            const preview = page.waitForResponse(response => response.url().endsWith('/generation/preview'));
            await page.getByRole('button', { name: '查看 Prompt' }).first().click();
            const previewPrompt = JSON.stringify((await (await preview).json()).messages);
            expect(previewPrompt).toContain('Managed browser attachment marker');
            expect(await page.locator('#file_form_input').evaluate(input => input.files.length)).toBe(1);
            expect(previewPrompt).toContain('Browser temporary lore marker');
            expect(previewPrompt).toContain('Browser scan lore marker');
            expect(previewPrompt).not.toMatch(/Original world marker|Filtered lore marker/);
            await page.keyboard.press('Escape');
            await page.evaluate(async () => (await window.__emberDeskTest.load('generation-runtime')).sendTextareaMessage());
            await expect.poll(() => lastMessageText(page)).toBe('OLD_REPLY');
            expect(JSON.stringify(JSON.parse(firstPrompt).messages)).toBe(previewPrompt);
            expect(firstPrompt).toContain('Managed browser attachment marker');
            expect(firstPrompt).toContain('Browser temporary lore marker');
            expect(firstPrompt).toContain('Browser scan lore marker');
            expect(firstPrompt).not.toMatch(/Original world marker|Filtered lore marker/);
            expect(await page.evaluate(async () => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                return getContext().chat.find(row => row.is_user)?.extra?.files;
            }))
                .toEqual([expect.objectContaining({ name: 'read-me.txt' })]);
            await page.evaluate(async () => (await window.__emberDeskTest.load('generation-runtime')).regenerateLastReply());
            await expect(page.getByText('PARTIAL_NEW_', { exact: true })).toBeVisible();
            await expect(page.locator('#chat').getByText('OLD_REPLY', { exact: true })).toHaveCount(0);
            await expect(page.locator('#mes_stop')).toBeVisible();
            await expect(page.locator('#send_but')).toBeHidden();
            const openChat = name => page.evaluate(async chat => (await window.__emberDeskTest.load('st-context')).getContext().openCharacterChat(chat), name);
            await openChat(seededChatName);
            await expect(page.getByText('PARTIAL_NEW_', { exact: true })).toHaveCount(0);
            await openChat(chatName);
            await expect(page.getByText('PARTIAL_NEW_', { exact: true })).toBeVisible();
            await expect(page.locator('#chat').getByText('OLD_REPLY', { exact: true })).toHaveCount(0);
            await page.reload();
            await testSetup.awaitST({ page });
            await page.evaluate(async ({ name, chat }) => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                const context = getContext();
                await context.selectCharacterById(context.characters.findIndex(card => card.name === name));
                await context.openCharacterChat(chat);
            }, { name: characterName, chat: chatName });
            await expect(page.getByText('PARTIAL_NEW_', { exact: true })).toBeVisible();
            const cancellation = page.waitForResponse(response => response.url().endsWith('/cancel') && response.request().method() === 'POST');
            await page.locator('#mes_stop').click();
            expect((await (await cancellation).json()).status).toBe('cancelled');
            await expect(page.getByText('PARTIAL_NEW_', { exact: true })).toHaveCount(0);
            await expect(page.locator('#mes_stop')).toBeHidden();
            await expect(page.locator('#send_but')).toBeVisible();
            expect(await lastMessageText(page)).toBe('OLD_REPLY');
            expect((await chatSnapshot(page)).filter(row => row.mes === 'OLD_REPLY')).toHaveLength(1);
            expect(attempts).toBe(2);
        } finally {
            await restoreCanonicalSettings(page, originalSettings);
            model.closeAllConnections();
            await new Promise(resolve => model.close(resolve));
        }
    });

    test('reconciles a stale chat load against the current version from terminal discovery without looping', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAi(page);
        await page.getByRole('button', { name: '取消并关闭' }).click();
        const staleReply = 'OLD_SNAPSHOT';
        const savedReply = 'COMMITTED_WHILE_AWAY';
        let reads = 0;
        let discoveries = 0;
        let keepServingStale = false;
        const isSeededChat = request => request.postDataJSON().file_name === seededChatName;
        await page.route('**/api/chats/get', async route => {
            if (!isSeededChat(route.request())) return route.continue();
            const stale = ++reads === 1 || keepServingStale;
            await route.fulfill({ headers: { 'X-Chat-Version': stale ? 'old-chat' : 'current-chat' }, json: [
                { chat_metadata: { integrity: 'discovery-race' } },
                { name: characterName, mes: stale ? staleReply : savedReply },
            ] });
        });
        await page.route('**/api/chats/generation/find', async route => {
            if (!isSeededChat(route.request())) return route.continue();
            discoveries++;
            await route.fulfill({ json: { id: 'historical-run', status: 'completed', version: 'old-chat', chatVersion: 'current-chat' } });
        });
        const open = () => page.evaluate(async chat => (await window.__emberDeskTest.load('st-context')).getContext().openCharacterChat(chat), seededChatName);
        await open();
        await expect(page.getByText(savedReply, { exact: true })).toBeVisible();
        await expect.poll(() => discoveries).toBe(2);
        expect(reads).toBe(2);

        keepServingStale = true;
        await open();
        await expect.poll(() => discoveries).toBe(4);
        // Observe the follow-up discovery long enough for an erroneous third read.
        await expect(page.waitForRequest(request => request.url().endsWith('/api/chats/get') && isSeededChat(request), { timeout: 500 }))
            .rejects.toThrow('Timeout 500ms exceeded');
        expect(reads).toBe(4);
        await expect(page.getByText(staleReply, { exact: true })).toBeVisible();
    });

    test('persists newly edited generation parameters before preview and send', async ({ page }) => {
        await testSetup.awaitST({ page });
        await selectCharacterInFreshChat(page, characterName);
        await enableOpenAi(page);
        await page.getByRole('button', { name: '取消并关闭' }).click();
        await page.evaluate(async () => (await window.__emberDeskTest.load('settings-runtime')).saveSettings(0, { strict: true }));
        const events = [];
        await page.route('**/api/settings/save', async route => {
            const response = await route.fetch();
            events.push(response.ok() ? 'settings committed' : 'settings failed');
            await route.fulfill({ response });
        });
        await page.route('**/api/chats/generation/preview', async route => {
            events.push('preview requested');
            await route.continue();
        });
        await page.route('**/api/chats/generation/create', async route => {
            events.push('create requested');
            await route.fulfill({ status: 202, json: { id: 'settings-proof', status: 'cancelled' } });
        });
        const drawer = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).first();
        await drawer.click();
        const preview = page.waitForResponse(response => response.url().endsWith('/generation/preview'));
        await page.evaluate(async () => {
            const { getOpenAIPresetService } = await window.__emberDeskTest.load('generation-runtime');
            getOpenAIPresetService().setField('openai_max_tokens', 700);
            Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === '查看 Prompt').click();
        });
        const previewResponse = await preview;
        const previewEvents = events.splice(0);
        const previewTokens = (await previewResponse.json()).budget?.responseTokens;
        await page.keyboard.press('Escape');

        await page.evaluate(async () => {
            const { getOpenAIPresetService } = await window.__emberDeskTest.load('generation-runtime');
            const { setComposerValue } = await window.__emberDeskTest.load('foundation');
            const script = await window.__emberDeskTest.load('generation-runtime');
            getOpenAIPresetService().setField('openai_max_tokens', 900);
            setComposerValue('Use the new settings immediately');
            await script.sendTextareaMessage();
        });
        expect({ previewEvents, previewTokens, sendEvents: events }).toEqual({
            previewEvents: ['settings committed', 'preview requested'], previewTokens: 700,
            sendEvents: ['settings committed', 'create requested'],
        });
    });

    test('resumes a custom server Pipeline step in the browser after reload', async ({ page }) => {
        const rounds = [];
        const finishLastStep = Promise.withResolvers();
        const model = createServer(async (req, res) => {
            let body = '';
            for await (const chunk of req) body += chunk;
            const data = JSON.parse(body || '{}');
            const name = data.tool_choice === 'required' ? data.tools?.[0]?.function?.name : undefined;
            if (!name) {
                res.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }], choices: [{ message: { content: 'ready' } }] }));
                return;
            }
            rounds.push(data);
            if (name === 'last_step') await finishLastStep.promise;
            res.writeHead(200, { 'Content-Type': 'text/event-stream' });
            res.end(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, id: `call-${name}`, function: { name, arguments: JSON.stringify({ content: `output-${name}`, ...(name === 'last_step' ? { options: ['Next <place>'] } : {}) }) } }] } }] })}\n\ndata: [DONE]\n\n`);
        });
        await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
        let originalSettings = null;
        try {
            await testSetup.awaitST({ page });
            await selectCharacterInFreshChat(page, characterName);
            await enableOpenAi(page, { streamOpenAi: true });
            originalSettings = await snapshotCanonicalSettings(page);
            const chatName = await page.evaluate(async endpoint => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                const context = getContext();
                Object.assign(context.chatCompletionSettings, { custom_url: endpoint, reply_pipeline: { enabled: true, steps: [{ tool: 'custom_step' }, { tool: 'last_step' }] } });
                const { feature_settings } = await window.__emberDeskTest.load('feature-settings');
                feature_settings.tool_bindings = [{ name: 'custom_step', enabled: true,
                    actionBody: 'localStorage.setItem("pipeline-runs", String(Number(localStorage.getItem("pipeline-runs")) + 1)); return "browser:" + args.content;' }];
                const script = await window.__emberDeskTest.load('settings-runtime');
                await script.saveSettings(0, { strict: true });
                return context.characters[context.characterId].chat;
            }, `http://127.0.0.1:${model.address().port}/v1`);
            await page.getByRole('button', { name: '取消并关闭' }).click();
            const events = /\/generation\/[^/]+\/events$/;
            await page.route(events, route => route.abort());
            await page.evaluate(async () => {
                (await window.__emberDeskTest.load('foundation')).setComposerValue('pipeline question');
                await (await window.__emberDeskTest.load('generation-runtime')).sendTextareaMessage();
            });
            await expect.poll(() => rounds.length).toBe(1);
            expect(await page.evaluate(() => localStorage.getItem('pipeline-runs'))).toBeNull();
            await page.unroute(events);
            const reopenChat = async () => {
                await page.reload();
                await testSetup.awaitST({ page });
                await page.evaluate(async ({ name, chat }) => {
                    const { getContext } = await window.__emberDeskTest.load('st-context');
                    const context = getContext();
                    await context.selectCharacterById(context.characters.findIndex(card => card.name === name));
                    await context.openCharacterChat(chat);
                }, { name: characterName, chat: chatName });
            };
            await reopenChat();
            const liveCard = page.locator('#chat [data-pipeline-run]');
            const summary = liveCard.locator(':scope > summary');
            await expect(summary).toBeVisible();
            await expect(summary).toHaveText('Tool calls: custom_step');
            await expect(liveCard.locator('[data-pipeline-step="custom_step"] [data-tool-invocation-name]')).toHaveText('custom_step');
            expect(await page.evaluate(async () => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                return getContext().chat.some(row => row.extra?.reply_pipeline_run);
            })).toBe(false);
            await reopenChat();
            await expect(summary).toHaveText('Tool calls: custom_step');
            finishLastStep.resolve();
            await expect.poll(() => lastMessageText(page)).toContain('output-last_step');
            await expect(liveCard).toHaveCount(0);
            const chip = page.getByRole('button', { name: '▸ Next <place>' });
            await expect(chip).toBeVisible();
            await chip.click();
            await expect(page.locator('#send_textarea')).toHaveValue('Next <place>');
            expect(await page.evaluate(() => localStorage.getItem('pipeline-runs'))).toBe('1');
            expect(rounds).toHaveLength(2);
            const receipt = rounds[1].messages.find(message => message.role === 'tool');
            expect(receipt).toBeDefined();
            expect(JSON.parse(receipt.content)).toMatchObject({ result: 'browser:output-custom_step' });
            expect((await chatSnapshot(page)).filter(row => row.mes.includes('output-last_step'))).toHaveLength(1);
        } finally {
            finishLastStep.resolve();
            await restoreCanonicalSettings(page, originalSettings);
            model.closeAllConnections();
            await new Promise(resolve => model.close(resolve));
        }
    });

    test('disables the menu item while a generation is in flight', async ({ page, characterModel }) => {
        await characterModel([
            { content: 'OLD_REPLY' },
            { content: 'REGENERATING_PARTIAL', holdOpen: true },
        ], { streamOpenAi: true });

        await sendCharacterMessage(page, 'first question', 'OLD_REPLY');

        const run = await regenerateCharacter(page);
        await expect(page.getByText('REGENERATING_PARTIAL', { exact: true })).toBeVisible();
        await expectRunStatus(page, run, 'running');

        await page.locator('#options_button').click();
        const item = page.locator('#option_regenerate');
        await expect(item).toBeVisible();
        await expect(item).toBeDisabled();

        // Toggle the menu closed without using the Escape shortcut, which can also stop generation.
        await page.locator('#options_button').click();
        await expect(page.locator('#options')).toBeHidden();
        await page.locator('#mes_stop').click();
        await expectRunStatus(page, run, 'cancelled');
        await expect(page.getByText('REGENERATING_PARTIAL', { exact: true })).toHaveCount(0);
        await expect(page.locator('#mes_stop')).toBeHidden();
        expect(await lastMessageText(page)).toBe('OLD_REPLY');
    });

    test('sends the configured empty composer text through server generation', async ({ page, characterModel }) => {
        const requests = await characterModel([{ content: 'EMPTY_COMPOSER_REPLY' }]);
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            getContext().chatCompletionSettings.send_if_empty = '  SENTINEL_EMPTY_TEXT  ';
        });
        const browserRequests = [];
        page.on('request', request => {
            if (request.url().endsWith('/api/backends/chat-completions/generate')) browserRequests.push(request.url());
        });

        await expect(page.locator('#send_textarea')).toHaveValue('');
        await page.locator('#send_but').click();
        await expect.poll(() => lastMessageText(page)).toBe('EMPTY_COMPOSER_REPLY');
        expect(browserRequests).toEqual([]);
        expect(requests).toHaveLength(1);
        expect(requests[0].messages).toContainEqual(expect.objectContaining({ role: 'user', content: 'SENTINEL_EMPTY_TEXT' }));
        expect((await chatSnapshot(page)).filter(message => message.is_user).map(message => message.mes)).toEqual(['SENTINEL_EMPTY_TEXT']);
    });

    test('never fires send_if_empty and never adds a synthetic user message', async ({ page, characterModel }) => {
        const requests = await characterModel([
            { content: 'ORIGINAL_REPLY' },
            { content: 'REGENERATED_REPLY' },
        ]);

        await sendCharacterMessage(page, 'first question', 'ORIGINAL_REPLY');
        const baseSnapshot = await chatSnapshot(page);

        // A configured send_if_empty must not leak into a regenerate — the
        // composer is not part of this flow at all.
        await page.evaluate(async () => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            getContext().chatCompletionSettings.send_if_empty = 'SENTINEL_EMPTY_TEXT';
        });

        await expectRunStatus(page, await regenerateCharacter(page), 'completed');
        await expect.poll(() => lastMessageText(page)).toBe('REGENERATED_REPLY');

        const snapshot = await chatSnapshot(page);
        expect(snapshot).toHaveLength(baseSnapshot.length);
        expect(snapshot.filter(m => m.is_user)).toHaveLength(baseSnapshot.filter(m => m.is_user).length);
        expect(snapshot.every(m => !m.mes.includes('SENTINEL_EMPTY_TEXT'))).toBe(true);
        expect(snapshot.at(-1).mes).toContain('REGENERATED_REPLY');

        const request = requests.at(-1);
        expect(JSON.stringify(request.messages)).not.toContain('SENTINEL_EMPTY_TEXT');
    });

    test('leaves a pending file attachment untouched', async ({ page, characterModel }) => {
        const requests = await characterModel([
            { content: 'ORIGINAL_REPLY' },
            { content: 'REGENERATED_REPLY' },
        ]);

        await sendCharacterMessage(page, 'first question', 'ORIGINAL_REPLY');
        const baseSnapshot = await chatSnapshot(page);

        // Stage a pending attachment in the send form — regenerate must not
        // materialize it into a user message or consume it.
        await page.evaluate(() => {
            const transfer = new DataTransfer();
            transfer.items.add(new File(['PENDING_ATTACHMENT_BODY'], 'pending-note.txt', { type: 'text/plain' }));
            const input = document.getElementById('file_form_input');
            input.files = transfer.files;
        });
        expect(await page.evaluate(() => {
            const input = document.getElementById('file_form_input');
            return input.files.length;
        })).toBe(1);

        await expectRunStatus(page, await regenerateCharacter(page), 'completed');
        await expect.poll(() => lastMessageText(page)).toBe('REGENERATED_REPLY');

        const snapshot = await chatSnapshot(page);
        expect(snapshot).toHaveLength(baseSnapshot.length);
        expect(snapshot.filter(m => m.is_user)).toHaveLength(baseSnapshot.filter(m => m.is_user).length);
        expect(snapshot.at(-1).mes).toContain('REGENERATED_REPLY');

        // Still staged — regenerate did not silently drop or attach the file.
        expect(await page.evaluate(() => {
            const input = document.getElementById('file_form_input');
            return input.files.length;
        })).toBe(1);

        const request = requests.at(-1);
        const wire = JSON.stringify(request.messages);
        expect(wire).not.toContain('pending-note.txt');
        expect(wire).not.toContain('PENDING_ATTACHMENT_BODY');
    });

    test('uses server generation in the assistant scratch chat and preserves the reply on failure', async ({ page, characterModel }) => {
        const requests = await characterModel([
            { content: 'SCRATCH_REPLY', stream: true },
            { content: 'SCRATCH_PARTIAL', holdOpen: true },
            { status: 500 },
            { status: 500 },
            { content: 'SCRATCH_REPLACEMENT', stream: true },
        ], { temporary: true, streamOpenAi: true });
        const unrelatedRequests = [];
        page.on('request', request => {
            if (/\/api\/(?:backends\/chat-completions\/generate|chats\/save)$/.test(request.url())) unrelatedRequests.push(request.url());
        });
        await page.locator('#send_textarea').fill('scratch question');
        const drawer = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).first();
        await drawer.click();
        const preview = page.waitForResponse(response => response.url().endsWith('/generation/preview'));
        await page.getByRole('button', { name: '查看 Prompt' }).first().click();
        const { messages } = await (await preview).json();
        expect(messages).toContainEqual(expect.objectContaining({ role: 'user', content: 'scratch question' }));
        await page.keyboard.press('Escape');
        await expectRunStatus(page, await startCharacterRun(page, 'send', () => page.locator('#send_but').click()), 'completed');
        await expect(page.locator('#chat').getByText('SCRATCH_REPLY', { exact: true })).toBeVisible();
        expect(requests[0].messages).toEqual(messages);
        await expect(page.locator('#send_textarea')).toHaveValue('');
        const snapshotBefore = await chatSnapshot(page);
        expect(snapshotBefore.at(-1).mes).toContain('SCRATCH_REPLY');

        const stopped = await regenerateCharacter(page);
        await expect(page.locator('#chat').getByText('SCRATCH_PARTIAL', { exact: true })).toBeVisible();
        await page.locator('#mes_stop').click();
        await expectRunStatus(page, stopped, 'cancelled');
        await expect(page.locator('#chat').getByText('SCRATCH_PARTIAL', { exact: true })).toHaveCount(0);
        expect(await chatSnapshot(page)).toEqual(snapshotBefore);

        await expectRunStatus(page, await regenerateCharacter(page), 'failed');
        await expect(page.locator('body')).not.toHaveAttribute('data-workspace-generation-running', '');

        const snapshotAfter = await chatSnapshot(page);
        expect(snapshotAfter).toHaveLength(snapshotBefore.length);
        expect(snapshotAfter.at(-1).mes).toContain('SCRATCH_REPLY');
        await expectRunStatus(page, await regenerateCharacter(page), 'completed');
        await expect(page.locator('#chat').getByText('SCRATCH_REPLACEMENT', { exact: true })).toBeVisible();
        const replacement = await chatSnapshot(page);
        expect(replacement.slice(0, -1)).toEqual(snapshotBefore.slice(0, -1));
        expect(replacement.at(-1).mes).toBe('SCRATCH_REPLACEMENT');
        expect(requests).toHaveLength(5);
        expect(unrelatedRequests).toEqual([]);
        await page.reload();
        await expect(page.locator('#send_textarea')).toBeVisible();
        await expect(page.locator('#chat').getByText('SCRATCH_REPLACEMENT', { exact: true })).toHaveCount(0);
    });

    test('reports unavailable while editing, offline, or without an active chat; empty Ctrl+Enter does not send', async ({ page, characterModel }) => {
        const requests = await characterModel([{ content: 'REPLY' }]);
        await sendCharacterMessage(page, 'first question', 'REPLY');

        const canRegenerate = () => page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('generation-runtime');
            return script.canRegenerateLastReply();
        });
        expect(await canRegenerate()).toBe(true);

        // Message edit mode disables it.
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('chat-state');
            script.setEditedMessageId(0);
        });
        expect(await canRegenerate()).toBe(false);
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('chat-state');
            script.setEditedMessageId(undefined);
        });
        expect(await canRegenerate()).toBe(true);

        // A disconnected provider disables it.
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('settings-runtime');
            script.setOnlineStatus('no_connection');
        });
        expect(await canRegenerate()).toBe(false);
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('settings-runtime');
            script.setOnlineStatus('Valid');
        });
        expect(await canRegenerate()).toBe(true);

        // No active chat (nothing selected, empty history) disables it.
        await page.evaluate(async () => {
            const script = await window.__emberDeskTest.load('chat-session-runtime');
            await script.closeCurrentChat();
            const { getContext } = await window.__emberDeskTest.load('st-context');
            getContext().chatCompletionSettings.send_if_empty = 'UNAVAILABLE_MUST_NOT_SEND';
        });
        expect(await canRegenerate()).toBe(false);
        const composer = page.locator('#send_textarea');
        const previousRequestCount = requests.length;
        await expect(composer).toHaveValue('');
        await composer.press('Control+Enter');
        expect(await canRegenerate()).toBe(false);
        expect(requests).toHaveLength(previousRequestCount);
        expect(await chatSnapshot(page)).toEqual([]);
    });
});

test.describe('phase 1 recovery and stability', () => {

    test('reloading chat after a new reply keeps historical HTML card iframes mounted without reload', async ({ page, characterModel }) => {
        const earlierCard = [
            '```html', '<!DOCTYPE html><html><body>',
            '<div id="card-start">EARLIER CARD</div>',
            '</body></html>', '```',
        ].join('\n');
        const newCard = [
            '```html', '<!DOCTYPE html><html><body>',
            '<div id="card-start">NEW CARD</div>',
            '</body></html>', '```',
        ].join('\n');
        await characterModel([
            { content: 'EARLIER_CARD', stream: true },
            { content: 'NEW_CARD', stream: true },
        ], { streamOpenAi: true });
        await page.evaluate(async rules => {
            const { getContext } = await window.__emberDeskTest.load('st-context');
            getContext().featureSettings.regex = rules.map(([id, replaceString]) => ({
                id, scriptName: id, findRegex: `/^${id}$/`, replaceString, trimStrings: [],
                placement: [2], markdownOnly: true, promptOnly: false, disabled: false,
                substituteRegex: 0, minDepth: null, maxDepth: null,
            }));
        }, [['EARLIER_CARD', earlierCard], ['NEW_CARD', newCard]]);

        const readVersion = () => page.evaluate(async () => {
            const { getCurrentChatGenerationTarget } = await window.__emberDeskTest.load('chat-ops');
            return getCurrentChatGenerationTarget()?.version ?? null;
        });
        const initialVersion = await readVersion();

        const chat = page.locator('#chat');
        const earlierFrame = chat.locator('iframe.ed-frontend-frame__iframe').first();
        await sendCharacterMessage(page, 'First turn', 'EARLIER_CARD');
        await expect.poll(async () => {
            const v = await readVersion();
            return v && v !== initialVersion ? v : null;
        }).not.toBeNull();
        const turn1Version = await readVersion();
        await expect(earlierFrame.contentFrame().locator('#card-start')).toHaveText('EARLIER CARD');

        await earlierFrame.evaluate(frame => {
            frame.__edHostElementMarker = 'same-dom-node';
        });
        await earlierFrame.contentFrame().locator('body').evaluate(body => {
            body.dataset.edSurvivedReload = 'kept-alive';
        });

        await sendCharacterMessage(page, 'Second turn', 'NEW_CARD');
        await expect.poll(async () => {
            const v = await readVersion();
            return v && v !== turn1Version ? v : null;
        }).not.toBeNull();
        const latestFrame = chat.locator(':scope > .mes.last_mes iframe.ed-frontend-frame__iframe');
        await expect(latestFrame.contentFrame().locator('#card-start')).toHaveText('NEW CARD');

        const hostMarker = await earlierFrame.evaluate(frame => frame.__edHostElementMarker ?? null);
        const windowMarker = await earlierFrame.contentFrame().locator('body').evaluate(body => body.dataset.edSurvivedReload ?? null);
        expect({ hostMarker, windowMarker }).toEqual({
            hostMarker: 'same-dom-node',
            windowMarker: 'kept-alive',
        });
    });

    test('recovers an interrupted SSE generation stream after reconnect without refreshing the page', async ({ page, characterModel }) => {
        const finish = Promise.withResolvers();
        await characterModel([
            { content: 'BEFORE_DROP ', finish: finish.promise, stream: true },
        ], { streamOpenAi: true });

        let eventRequests = 0;
        const eventsPattern = /\/api\/chats\/generation\/[^/]+\/events$/;
        await page.route(eventsPattern, async route => {
            eventRequests += 1;
            if (eventRequests === 1) {
                await route.abort();
                return;
            }
            await route.continue();
        });

        try {
            await page.locator('#send_textarea').fill('Recover without refresh');
            await page.locator('#send_but').click();
            await expect.poll(() => eventRequests).toBe(1);

            await page.unroute(eventsPattern);
            finish.resolve();
            await page.evaluate(() => window.dispatchEvent(new Event('online')));

            await expect.poll(async () => (await lastMessageText(page)).trim(), { timeout: 15_000 }).toBe('BEFORE_DROP');
            await waitForRegenerateSettled(page);
            await expect(page.locator('#workspace_connectivity_status')).toBeHidden();
        } finally {
            finish.resolve();
            await page.unroute(eventsPattern).catch(() => {});
        }
    });
});
