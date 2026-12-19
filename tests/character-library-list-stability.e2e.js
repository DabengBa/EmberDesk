import { isolatedWorkerServerTest as test, expect } from './helpers/isolated-e2e-server.js';

import { testSetup } from './frontend/frontent-test-utils.js';

// The e2e lane seeds 48 "Dev Character NNN" characters. Both scenarios run in
// one test because parallel tests share the same backend data root, so
// absolute row counts must not be asserted across tests.
const SEEDED_AVATAR = 'dev-character-001.png';


async function openCharacterLibrary(page) {
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first();
    await expect(panelButton).toBeVisible({ timeout: 10_000 });
    await panelButton.click({ timeout: 10_000 });
    await expect(page.locator('#right-nav-panel.openDrawer #rm_characters_block')).toBeVisible({ timeout: 10_000 });
}

async function postCharacterApi(page, url, body) {
    const result = await page.evaluate(async ({ url: apiUrl, body: apiBody }) => {
        const csrfPayload = await fetch('/csrf-token').then(response => response.json()).catch(() => null);
        const csrfToken = csrfPayload?.token ?? csrfPayload?.data?.token ?? null;
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
            },
            body: JSON.stringify(apiBody),
        });
        return { ok: response.ok, status: response.status, text: await response.text() };
    }, { url, body });
    if (!result.ok) {
        throw new Error(`${url} failed: HTTP ${result.status} ${result.text}`);
    }
    return result.text;
}

test('data-change reprints keep the character library scroll position and update the filtered total', async ({ page }) => {
    await testSetup.awaitST({ page });
    await openCharacterLibrary(page);
    const rows = page.locator('#rm_print_characters_block .character_select');
    const searchInput = page.locator('#emberdesk-react-character-search');
    const total = async () => Number((await searchInput.getAttribute('placeholder'))?.match(/\((\d+)\)$/)?.[1]);
    await expect(rows.first()).toBeVisible();
    await searchInput.fill('Dev Character 0');
    await expect.poll(total).toBeGreaterThan(10);
    const initialTotal = await total();

    // --- Scenario A: add/import-style reprint preserves scroll offset ---
    const list = page.locator('#rm_print_characters_block');
    const scrollBefore = await list.evaluate(panel => {
        panel.scrollTop = 400;
        return panel.scrollTop;
    });
    expect(scrollBefore).toBeGreaterThan(0);

    // Same data-change path used by create/import/rename flows.
    const { path: deletedAvatar } = JSON.parse(await postCharacterApi(page, '/api/characters/duplicate', { avatar_url: SEEDED_AVATAR }));
    expect(deletedAvatar).toBeTruthy();
    await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().getCharacters());
    await expect.poll(total).toBe(initialTotal + 1);

    const scrollAfter = await list.evaluate(panel => panel.scrollTop);
    expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(4);

    // Remove the test's own duplicate rather than another test's seeded card.

    await postCharacterApi(page, '/api/characters/delete', { avatar_url: deletedAvatar, delete_chats: false });
    await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().getCharacters());

    await expect.poll(total).toBe(initialTotal);
    expect(Math.abs(await list.evaluate(panel => panel.scrollTop) - scrollBefore)).toBeLessThanOrEqual(4);
});
