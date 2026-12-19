import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });

import { testSetup } from './frontend/frontent-test-utils.js';

async function openCharacterLibrary(page) {
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' });
    await panelButton.click({ timeout: 10_000 });
    await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect(page.locator('#right-nav-panel.openDrawer #rm_characters_block')).toBeVisible({ timeout: 10_000 });
}

test('library hides the shortcut strip and redundant list control while preserving favorites', async ({ page }) => {
    await testSetup.awaitST({ page });
    await openCharacterLibrary(page);

    const characterRows = page.locator('#rm_print_characters_block .character_select');
    await characterRows.first().waitFor({ state: 'visible', timeout: 15_000 });
    const listReturn = page.locator('#rm_button_characters');
    const strip = page.locator('#right-nav-panel .hotswap');
    await expect(strip).toHaveCount(0);
    await expect(listReturn).toBeHidden();

    await page.locator('#rm_print_characters_block .character_select')
        .filter({ hasText: 'Dev Character 002' })
        .first()
        .click();
    await expect(page.locator('[data-react-authoring-owner="characterAuthoring"]')).toBeVisible();

    const favoriteButton = page.locator('#favorite_button');
    await expect.poll(async () => favoriteButton.evaluate(button => button.classList.contains('fav_on')), { timeout: 10_000 }).toBe(false);
    const authoringFavorite = page.locator('[data-react-authoring-owner="characterAuthoring"] [data-react-authoring-field="favorite"]');
    await expect(authoringFavorite).toHaveAttribute('aria-pressed', 'false');
    {
        const saved = page.waitForResponse(response => new URL(response.url()).pathname === '/api/characters/edit', { timeout: 8000 });
        await authoringFavorite.click();
        expect((await saved).ok()).toBe(true);
    }
    await expect(authoringFavorite).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const character = getContext().characters.find(item => item.name === 'Dev Character 002');
        return character?.fav === true || character?.fav === 'true';
    }), { timeout: 10_000 }).toBe(true);
    await expect(favoriteButton).toHaveClass(/fav_on/);
    await expect(strip).toHaveCount(0);
    const detailBack = page.locator('#right-nav-panel .character-detail-back');
    await expect(detailBack).toBeVisible();
    await detailBack.click();
    await expect(page.locator('#rm_characters_block')).toBeVisible();
    await expect(listReturn).toBeHidden();
    const favorites = page.locator('button.filterByFavorites');
    const unfavorited = characterRows.filter({ hasText: 'Dev Character 003' }).first();
    await page.locator('#emberdesk-react-character-search').fill('Dev Character 00');
    await expect(favorites).toHaveAttribute('aria-pressed', 'false');
    await expect(unfavorited).toBeVisible();
    await favorites.click();
    await expect(favorites).toHaveAttribute('aria-pressed', 'true');
    await expect(characterRows.filter({ hasText: 'Dev Character 002' }).first()).toBeVisible();
    await expect(unfavorited).toHaveCount(0);
    await expect(page.locator('#rm_characters_block .character_list_hidden')).toHaveCount(0);
    await favorites.click();
    await expect(favorites).toHaveAttribute('aria-pressed', 'false');
    await expect(unfavorited).toBeVisible();
    await expect(characterRows.filter({ hasText: 'Dev Character 002' }).first()).toBeVisible();
});
