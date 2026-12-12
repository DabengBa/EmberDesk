import { createServer } from 'node:http';
import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const base = createIsolatedServerTest({ scope: 'test' });
import { testSetup } from './frontend/frontent-test-utils.js';

const test = base.extend({
    characterModel: async ({}, use) => {
        const requests = [];
        let model;
        try {
            await use(async (responses, { streamOpenAi = true } = {}) => {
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
                    if (!step) {
                        res.writeHead(500, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: { message: 'missing step' } }));
                        return;
                    }
                    if (streamOpenAi || step.stream) {
                        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
                        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: step.content } }] })}\n\n`);
                        res.end('data: [DONE]\n\n');
                    } else {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ choices: [{ message: { content: step.content } }] }));
                    }
                });
                await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
                return { endpoint: `http://127.0.0.1:${model.address().port}/v1`, requests };
            });
        } finally {
            if (model) {
                model.closeAllConnections();
                await new Promise(resolve => model.close(resolve));
            }
        }
    },
});

async function selectCharacterByName(page, characterName) {
    await page.evaluate(async targetName => {
        const { getContext } = await import('/scripts/st-context.js');
        const script = await import('/react/login/workspace/settings-runtime.js');
        const context = getContext();
        context.chatCompletionSettings.chat_memory_enabled = false;
        const chid = context.characters.findIndex(character => character?.name === targetName);
        if (chid < 0) throw new Error(`Character not found: ${targetName}`);
        await context.selectCharacterById(chid);
        script.setActiveCharacter(chid);
    }, characterName);
    await expect.poll(async () => page.evaluate(async () => {
        const { getContext } = await import('/scripts/st-context.js');
        const ctx = getContext();
        return ctx.characters[ctx.characterId]?.name ?? null;
    })).toBe(characterName);
}

test.describe('phase 2 multi-tab and session stability', () => {


    test('two tabs keep independent characters across reload and save disjoint domains without 409 conflicts', async ({ page, context }) => {
        await testSetup.awaitST({ page });
        const secondTab = await context.newPage();
        await testSetup.awaitST({ page: secondTab });

        try {
            await selectCharacterByName(page, 'Dev Character 001');
            await selectCharacterByName(secondTab, 'Dev Character 002');

            // Each tab persists its own active_character in sessionStorage.
            const tab1Active = await page.evaluate(() => sessionStorage.getItem('emberdesk:tab-active-character'));
            const tab2Active = await secondTab.evaluate(() => sessionStorage.getItem('emberdesk:tab-active-character'));
            expect(tab1Active).toBeTruthy();
            expect(tab2Active).toBeTruthy();
            expect(tab1Active).not.toBe(tab2Active);

            // Disjoint runtime settings edits across Tab A and Tab B save cleanly without conflicts.
            await Promise.all([
                page.evaluate(async () => {
                    const { getContext } = await import('/scripts/st-context.js');
                    const { saveSettings } = await import('/react/login/workspace/settings-runtime.js');
                    getContext().chatCompletionSettings.openai_model = 'tab-a-model';
                    await saveSettings(0, { strict: true });
                }),
                secondTab.evaluate(async () => {
                    const { getContext } = await import('/scripts/st-context.js');
                    const { saveSettings } = await import('/react/login/workspace/settings-runtime.js');
                    getContext().featureSettings.phase2_tab_b = true;
                    await saveSettings(0, { strict: true });
                }),
            ]);

            // Domain-scoped endpoint also commits disjoint domains concurrently without conflict.
            const domainResult = await secondTab.evaluate(async () => {
                const { getRequestHeaders } = await import('/scripts/request-context.js');
                const getRes = await fetch('/api/settings/get', { method: 'POST', headers: getRequestHeaders(), body: '{}' });
                const getData = await getRes.json();
                const rev = getData.settings_domain_revisions?.tags ?? 0;
                const saveRes = await fetch('/api/settings/save-domain', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({
                        domain: 'tags',
                        settings_domain_revision: rev,
                        payload: { tags: ['tab-b-tag'] },
                    }),
                });
                return { status: saveRes.status, body: await saveRes.json(), getRevs: getData.settings_domain_revisions };
            });
            expect(domainResult.status).toBe(200);
            expect(domainResult.body.domain).toBe('tags');

            await page.reload();
            await testSetup.awaitST({ page });
            expect(await page.evaluate(() => sessionStorage.getItem('emberdesk:tab-active-character'))).toBe(tab1Active);
            expect(await secondTab.evaluate(() => sessionStorage.getItem('emberdesk:tab-active-character'))).toBe(tab2Active);

            const stored = await page.evaluate(async () => {
                const { getRequestHeaders } = await import('/scripts/request-context.js');
                const res = await fetch('/api/settings/get', { method: 'POST', headers: getRequestHeaders(), body: '{}' });
                return JSON.parse((await res.json()).settings);
            });
            expect(stored.oai_settings.openai_model).toBe('tab-a-model');
            expect(stored.feature_settings.phase2_tab_b).toBe(true);
            expect(stored.tags).toEqual(['tab-b-tag']);

            await expect(page.locator('#toast-container').getByText(/Settings conflict|设置冲突/)).toHaveCount(0);
            await expect(secondTab.locator('#toast-container').getByText(/Settings conflict|设置冲突/)).toHaveCount(0);
        } finally {
            await secondTab.close();
        }
    });

    test('same chat stays synchronized live across two tabs without refreshing the second tab', async ({ page, context, characterModel }) => {
        const { endpoint } = await characterModel([
            { content: 'SYNCED_FROM_TAB_A', stream: true },
        ]);

        await testSetup.awaitST({ page });
        const secondTab = await context.newPage();
        await testSetup.awaitST({ page: secondTab });

        try {
            await selectCharacterByName(page, 'Dev Character 001');
            const sharedChatId = await page.evaluate(async () => {
                const { doNewChat } = await import('/scripts/chat-ops-service.js');
                const { getContext } = await import('/scripts/st-context.js');
                const context = getContext();

                await doNewChat({ deleteCurrentChat: false });

                await context.eventSource.emit(context.eventTypes.CHAT_LOADED, { detail: { source: 'phase2-e2e-shared' } });
                return context.getCurrentChatId();
            });
            expect(sharedChatId).toBeTruthy();

            await expect.poll(async () => page.evaluate(async () => {
                const { getCurrentChatGenerationTarget } = await import('/scripts/chat-ops-service.js');
                return getCurrentChatGenerationTarget()?.version ?? null;
            })).not.toBeNull();
            const tabAVersion = await page.evaluate(async () => {
                const { getCurrentChatGenerationTarget } = await import('/scripts/chat-ops-service.js');
                return getCurrentChatGenerationTarget()?.version ?? null;
            });

            const closeGreetingA = page.getByRole('button', { name: '取消并关闭' });

            await expect(closeGreetingA).toBeVisible();
            await closeGreetingA.click();

            await selectCharacterByName(secondTab, 'Dev Character 001');
            await secondTab.evaluate(async targetChatId => {
                const { getContext } = await import('/scripts/st-context.js');
                await getContext().openCharacterChat(targetChatId);
            }, sharedChatId);
            const closeGreetingB = secondTab.getByRole('button', { name: '取消并关闭' });
            if (await closeGreetingB.isVisible().catch(() => false)) {
                await closeGreetingB.click();
            }
            await expect.poll(async () => secondTab.evaluate(async () => {
                const { getCurrentChatGenerationTarget } = await import('/scripts/chat-ops-service.js');
                return getCurrentChatGenerationTarget()?.version ?? null;
            })).toBe(tabAVersion);

            await page.evaluate(async modelUrl => {
                const { getContext } = await import('/scripts/st-context.js');
                const script1 = await import('/react/login/workspace/settings-runtime.js');
                const script2 = await import('/react/login/workspace/generation-runtime.js');
                const ctx = getContext();
                ctx.powerUserSettings.stream_fade_in = false;
                ctx.chatCompletionSettings.chat_completion_source = 'openai';
                ctx.chatCompletionSettings.openai_model = 'gpt-4o-mini';
                ctx.chatCompletionSettings.stream_openai = true;
                ctx.chatCompletionSettings.n = 1;
                ctx.chatCompletionSettings.send_if_empty = '';
                ctx.chatCompletionSettings.custom_url = modelUrl;
                ctx.chatCompletionSettings.reply_pipeline = { enabled: false };
                script1.changeMainAPI('openai');
                script1.setOnlineStatus('Valid');
                script2.activateSendButtons();
            }, endpoint);

            const generationCreated = page.waitForResponse(response => response.url().endsWith('/generation/create'));
            await page.locator('#send_textarea').fill('Hello from Tab A');
            await page.locator('#send_but').click();
            const createdRes = await generationCreated;
            expect(createdRes.ok()).toBe(true);

            await expect.poll(async () => page.evaluate(async () => {
                const { getContext } = await import('/scripts/st-context.js');
                return getContext().chat.at(-1)?.mes?.trim() ?? '';
            }), { timeout: 15_000 }).toBe('SYNCED_FROM_TAB_A');

            // Without reloading Tab B, real-time sync updates Tab B's chat view.
            await expect.poll(async () => secondTab.evaluate(async () => {
                const { getContext } = await import('/scripts/st-context.js');
                return getContext().chat.at(-1)?.mes?.trim() ?? '';
            }), { timeout: 15_000 }).toBe('SYNCED_FROM_TAB_A');
            await expect(secondTab.locator('#chat .mes.last_mes .mes_text')).toContainText('SYNCED_FROM_TAB_A');
        } finally {
            await secondTab.close();
        }
    });

    test('rapid character switching aborts delayed stale chat loads cleanly without error toasts', async ({ page }) => {
        await testSetup.awaitST({ page });

        let releaseDelayed;
        const gate = new Promise(resolve => { releaseDelayed = resolve; });
        let sawFirstRequest;
        const firstReached = new Promise(resolve => { sawFirstRequest = resolve; });

        await page.route('**/api/chats/get', async route => {
            const body = route.request().postDataJSON?.() ?? {};
            if (body?.avatar_url === 'dev-character-001.png') {
                sawFirstRequest();
                await gate;
            }
            await route.continue().catch(() => {});
        });

        try {
            // Start switching to Dev Character 001 (delayed), then immediately switch to Dev Character 002.
            const switchFirst = page.evaluate(async () => {
                const { getContext } = await import('/scripts/st-context.js');
                const ctx = getContext();
                const chid = ctx.characters.findIndex(c => c?.name === 'Dev Character 001');
                await ctx.selectCharacterById(chid);
            });
            await firstReached;

            await selectCharacterByName(page, 'Dev Character 002');
            releaseDelayed();
            await switchFirst.catch(() => {});

            await expect.poll(async () => page.evaluate(async () => {
                const { getContext } = await import('/scripts/st-context.js');
                const ctx = getContext();
                return ctx.characters[ctx.characterId]?.name ?? null;
            })).toBe('Dev Character 002');
            await expect(page.locator('#toast-container .toast-error')).toHaveCount(0);
        } finally {
            releaseDelayed?.();
            await page.unroute('**/api/chats/get').catch(() => {});
        }
    });
});
