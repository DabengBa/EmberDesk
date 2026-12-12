import { test, expect } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('failure notice fits the real mobile workspace without covering the composer', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await testSetup.awaitST({ page });
    await expect(page.locator('#chat')).toBeVisible();
    const boxes = await page.evaluate(async () => {
        const failure = await import('/scripts/main-chat-failure.js');
        failure.showMainChatFailure(document.getElementById('chat'), 'Could not load chat data. Try reloading the page.');
        const rect = selector => {
            const r = document.querySelector(selector).getBoundingClientRect();
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
        };
        return { alert: rect('[data-react-main-chat-build-error]'), chat: rect('#chat'), composer: rect('#send_form'), width: innerWidth, height: innerHeight };
    });
    expect(boxes.alert.left).toBeGreaterThanOrEqual(0);
    expect(boxes.alert.right).toBeLessThanOrEqual(boxes.width);
    expect(boxes.alert.top).toBeGreaterThanOrEqual(0);
    expect(boxes.alert.bottom).toBeLessThanOrEqual(boxes.height);
    expect(boxes.alert.bottom).toBeLessThanOrEqual(boxes.chat.top + 1);
    expect(boxes.chat.height).toBeGreaterThan(0);
    expect(boxes.chat.bottom).toBeLessThanOrEqual(boxes.composer.top + 1);
});

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) test(`mount failure notice stays visible while a long chat scrolls (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.route('**/chat-failure-scroll', route => route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html><head></head><body><div id="sheld" style="height:400px;display:flex;flex-direction:column"><div id="chat" style="flex:1;min-height:0;overflow-y:auto"><div style="min-height:1500px">Messages</div></div><div id="form_sheld"></div></div></body></html>',
    }));
    await page.goto('/chat-failure-scroll');
    await page.evaluate(async () => {
        const failure = await import('/scripts/main-chat-failure.js');
        window.testFailure = failure;
        failure.showMainChatFailure(document.getElementById('chat'), 'Chat failed');
    });
    const alert = page.locator('[data-react-main-chat-build-error]');
    for (const position of [0, 1000]) {
        await page.locator('#chat').evaluate((node, value) => { node.scrollTop = value; }, position);
        if (position) expect(await page.locator('#chat').evaluate(node => node.scrollTop)).toBeGreaterThan(0);
        await expect(alert).toBeInViewport();
    }
    await page.evaluate(() => window.testFailure.clearMainChatFailure(document.getElementById('chat')));
    await expect(alert).toHaveCount(0);
});

test('a successful snapshot publication clears an earlier host failure', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { publishWorkspaceMainChat, installMainChatPresentationRefresh } = await import('/react/login/workspace/main-chat.js');
        // Only explicit publications should replace the injected snapshot.
        installMainChatPresentationRefresh(() => {});
        const { getMainChatFailure, showMainChatFailure } = await import('/scripts/main-chat-failure.js');
        const host = document.getElementById('chat');
        const state = { mainChatSnapshot: { orderedMessageIds: ['0'], messagesById: { '0': { id: '0', render: { messageHtml: 'Recovered C' } } } } };
        showMainChatFailure(host, 'Snapshot B failed');
        const previous = getMainChatFailure(host);
        publishWorkspaceMainChat(state, {}, previous);
        showMainChatFailure(host, 'Later snapshot failure');
        window.publishRecovery = () => publishWorkspaceMainChat(state, {}, getMainChatFailure(host));
    });
    await expect(page.locator('#chat > .mes[mesid="0"] .mes_text')).toContainText('Recovered C');
    await expect(page.locator('[data-react-main-chat-build-error]')).toHaveText('Later snapshot failure');
    await page.evaluate(() => window.publishRecovery());
    await expect(page.locator('[data-react-main-chat-build-error]')).toHaveCount(0);
});

test('failure notice cleanup errors leave the declarative message list visible', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { publishWorkspaceMainChat, installMainChatPresentationRefresh } = await import('/react/login/workspace/main-chat.js');
        installMainChatPresentationRefresh(() => {});
        const { getMainChatFailure, showMainChatFailure } = await import('/scripts/main-chat-failure.js');
        const host = document.getElementById('chat');
        const state = { mainChatSnapshot: { orderedMessageIds: ['0'], messagesById: { '0': { id: '0', render: { messageHtml: 'Visible message' } } } } };
        showMainChatFailure(host, 'Failure to clear');
        getMainChatFailure(host).remove = () => { throw new Error('injected effect failure'); };
        window.publishRecovery = () => publishWorkspaceMainChat(state, {}, getMainChatFailure(host));
        window.publishRecovery();
    });
    const row = page.locator('#chat > .mes[mesid="0"] .mes_text');
    const notice = page.locator('[data-react-main-chat-build-error]');
    await expect(notice).toBeVisible();
    await expect(notice).not.toHaveText('Failure to clear');
    await expect(row).toContainText('Visible message');
    await page.evaluate(() => window.publishRecovery());
    await expect(notice).toHaveCount(0);
    await expect(row).toContainText('Visible message');
});
