import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });
import { testSetup } from './frontend/frontent-test-utils.js';

function makeSeedChat(characterName, marker) {
    return [
        {
            chat_metadata: { integrity: `phase4-routing-${marker}` },
            user_name: 'User',
            character_name: characterName,
        },
        {
            name: 'User',
            is_user: true,
            is_system: false,
            send_date: '2026-12-01T10:00:00.000Z',
            mes: `Prompt ${marker}`,
            extra: { id: `msg-user-${marker}` },
        },
        {
            name: characterName,
            is_user: false,
            is_system: false,
            send_date: '2026-12-01T10:01:00.000Z',
            mes: `Reply marker ${marker}`,
            extra: { id: `msg-char-${marker}` },
        },
    ];
}

async function selectByAvatarAndOpenChat(page, avatarUrl, chatName) {
    await page.evaluate(async ({ avatar, chat }) => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        const chid = context.characters.findIndex(character => character?.avatar === avatar);
        if (chid < 0) {
            throw new Error(`Character not found: ${avatar}`);
        }
        await context.selectCharacterById(chid, { switchMenu: false });
        if (chat) {
            await context.openCharacterChat(chat);
        }
    }, { avatar: avatarUrl, chat: chatName });
}

test.describe('phase 4 semantic SPA workspace routing', () => {
    test('syncs character/chat selection to URL without remounting and restores on deep-link reload', async ({ page }) => {
        const errors = [];
        const notFoundUrls = [];
        let sawMemorySummarize409 = false;
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => {
            if (msg.type() === 'error') {
                const text = msg.text();
                if (sawMemorySummarize409 && text.includes('status of 409 (Conflict)')) return;
                errors.push(text);
            }
        });
        page.on('response', response => {
            const pathname = new URL(response.url()).pathname;
            if (response.status() === 409 && pathname === '/api/chats/memory/summarize') {
                sawMemorySummarize409 = true;
                return;
            }
            if (response.status() === 404 && !pathname.endsWith('/locales/en.json')) {
                notFoundUrls.push(response.url());
            } else if (response.status() >= 400 && !pathname.endsWith('/locales/en.json')) {
                errors.push(`HTTP ${response.status()} ${pathname}`);
            }
        });

        await testSetup.awaitST({ page });
        const initialBootAt = await page.evaluate(() => window.__emberDeskStartup?.appReadyAtMs);
        expect(typeof initialBootAt).toBe('number');

        const chatA = `Phase4 Route A ${Date.now()}`;
        await testSetup.saveCharacterChat({
            page,
            characterName: 'Dev Character 001',
            avatarUrl: 'dev-character-001.png',
            fileName: chatA,
            chat: makeSeedChat('Dev Character 001', 'ALPHA_001'),
        });

        await selectByAvatarAndOpenChat(page, 'dev-character-001.png', chatA);
        const expectedPath = `/c/${encodeURIComponent('dev-character-001.png')}/${encodeURIComponent(chatA)}`;
        await expect.poll(() => new URL(page.url()).pathname).toBe(expectedPath);
        await expect(page.locator('#chat').getByText('Reply marker ALPHA_001', { exact: true })).toBeVisible({ timeout: 15_000 });

        // WorkspaceHost stays continuously mounted (no full runtime re-boot on route change).
        expect(await page.evaluate(() => window.__emberDeskStartup?.appReadyAtMs)).toBe(initialBootAt);

        // Reload directly on the nested /c/:characterId/:chatId route and verify hydration + zero 404 assets.
        await page.reload();
        await testSetup.awaitST({ page });
        await expect(page.locator('#chat').getByText('Reply marker ALPHA_001', { exact: true })).toBeVisible({ timeout: 20_000 });
        expect(new URL(page.url()).pathname).toBe(expectedPath);
        expect(notFoundUrls).toEqual([]);
        expect(errors).toEqual([]);
    });

    test('isolates two tabs by URL, supports Back/Forward navigation, and self-heals invalid routes', async ({ page, context }) => {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));

        await testSetup.awaitST({ page });

        const stamp = Date.now();
        const chatA = `Phase4 Multi A ${stamp}`;
        const chatB = `Phase4 Multi B ${stamp}`;
        const chatC = `Phase4 Multi C ${stamp}`;

        await testSetup.saveCharacterChat({
            page,
            characterName: 'Dev Character 001',
            avatarUrl: 'dev-character-001.png',
            fileName: chatA,
            chat: makeSeedChat('Dev Character 001', 'TAB1_CHAT_A'),
        });
        await testSetup.saveCharacterChat({
            page,
            characterName: 'Dev Character 001',
            avatarUrl: 'dev-character-001.png',
            fileName: chatB,
            chat: makeSeedChat('Dev Character 001', 'TAB1_CHAT_B'),
        });
        await testSetup.saveCharacterChat({
            page,
            characterName: 'Dev Character 002',
            avatarUrl: 'dev-character-002.png',
            fileName: chatC,
            chat: makeSeedChat('Dev Character 002', 'TAB2_CHAT_C'),
        });

        const pathA = `/c/${encodeURIComponent('dev-character-001.png')}/${encodeURIComponent(chatA)}`;
        const pathB = `/c/${encodeURIComponent('dev-character-001.png')}/${encodeURIComponent(chatB)}`;
        const pathC = `/c/${encodeURIComponent('dev-character-002.png')}/${encodeURIComponent(chatC)}`;

        await selectByAvatarAndOpenChat(page, 'dev-character-001.png', chatA);
        await expect.poll(() => new URL(page.url()).pathname).toBe(pathA);
        await expect(page.locator('#chat').getByText('Reply marker TAB1_CHAT_A', { exact: true })).toBeVisible({ timeout: 15_000 });

        // Open a second tab directly onto Dev Character 002's chat URL.
        const page2 = await context.newPage();
        page2.on('pageerror', error => errors.push(error.message));
        try {
            await page2.goto(pathC);
            await testSetup.awaitST({ page: page2 });
            await expect(page2.locator('#chat').getByText('Reply marker TAB2_CHAT_C', { exact: true })).toBeVisible({ timeout: 20_000 });
            expect(new URL(page2.url()).pathname).toBe(pathC);

            // Reloading Tab 1 preserves Tab 1's URL-selected character/chat without leaking Tab 2's selection.
            await page.reload();
            await testSetup.awaitST({ page });
            await expect(page.locator('#chat').getByText('Reply marker TAB1_CHAT_A', { exact: true })).toBeVisible({ timeout: 20_000 });
            expect(new URL(page.url()).pathname).toBe(pathA);
            await expect(page2.locator('#chat').getByText('Reply marker TAB2_CHAT_C', { exact: true })).toBeVisible();

            // Switch Tab 1 to Chat B and test browser Back / Forward history.
            await page.evaluate(async targetChat => {
                const { getContext } = await window.__emberDeskTest.load('st-context');
                await getContext().openCharacterChat(targetChat);
            }, chatB);
            await expect.poll(() => new URL(page.url()).pathname).toBe(pathB);
            await expect(page.locator('#chat').getByText('Reply marker TAB1_CHAT_B', { exact: true })).toBeVisible({ timeout: 15_000 });

            await page.goBack();
            await expect.poll(() => new URL(page.url()).pathname).toBe(pathA);
            await expect(page.locator('#chat').getByText('Reply marker TAB1_CHAT_A', { exact: true })).toBeVisible({ timeout: 15_000 });

            await page.goForward();
            await expect.poll(() => new URL(page.url()).pathname).toBe(pathB);
            await expect(page.locator('#chat').getByText('Reply marker TAB1_CHAT_B', { exact: true })).toBeVisible({ timeout: 15_000 });

            // Invalid character URL self-heals cleanly back to '/'.
            await page.goto('/c/does-not-exist-404.png');
            await testSetup.awaitST({ page });
            await expect.poll(() => new URL(page.url()).pathname).toBe('/');
            expect(errors).toEqual([]);
        } finally {
            await page2.close();
        }
    });
});
