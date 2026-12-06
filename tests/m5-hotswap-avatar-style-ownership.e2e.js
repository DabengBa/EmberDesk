import { expect, test } from '@playwright/test';

import { testSetup } from './frontend/frontent-test-utils.js';

async function openCharacterLibrary(page) {
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' });
    await panelButton.click({ timeout: 10_000 });
    await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect(page.locator('#right-nav-panel.openDrawer #rm_characters_block')).toBeVisible({ timeout: 10_000 });
}

test('hotswap favorites use compiled avatar classes and switch the active character', async ({ page }) => {
    await testSetup.awaitST({ page });
    await openCharacterLibrary(page);

    const characterRows = page.locator('#rm_print_characters_block .character_select');
    await characterRows.first().waitFor({ state: 'visible', timeout: 15_000 });
    const seed = await page.evaluate(async () => {
        const { getContext } = await import('/scripts/st-context.js');
        const context = getContext();
        const initialId = String(context.characterId ?? '');
        const favorite = context.characters.find(character => character.name === 'Dev Character 002');
        const other = context.characters.find(character => character.name === 'Dev Character 010');
        if (!favorite || !other) throw new Error('Seed HotSwap fixtures are missing');
        return { initialId, favoriteAvatar: favorite.avatar, otherAvatar: other.avatar, favoriteName: favorite.name, otherName: other.name };
    });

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
        const { getContext } = await import('/scripts/st-context.js');
        const character = getContext().characters.find(item => item.name === 'Dev Character 002');
        return character?.fav === true || character?.fav === 'true';
    }), { timeout: 10_000 }).toBe(true);
    await expect(favoriteButton).toHaveClass(/fav_on/);
    await expect(page.locator(`#right-nav-panel .hotswap img[alt="${seed.favoriteName}"]`).first()).toHaveCount(1, { timeout: 15_000 });

    const hotswap = page.locator('#right-nav-panel .hotswap');
    const strip = hotswap.locator('.avatar').first();
    const image = strip.locator('img').first();
    await expect(hotswap).toHaveCSS('display', 'flex');
    await expect(hotswap).toHaveCSS('gap', '5px');
    await expect(strip).toHaveCSS('width', '50px');
    await expect(strip).toHaveCSS('height', '50px');
    await expect(strip).toHaveCSS('margin', '2px');
    await expect(image).toHaveCSS('width', '50px');
    await expect(image).toHaveCSS('height', '50px');
    await expect(image).toHaveCSS('object-fit', 'cover');
    await expect(image).toHaveCSS('border-radius', '50%');
    await expect(strip).toHaveCSS('opacity', '0.6');
    await strip.hover();
    await expect(strip).toHaveCSS('opacity', '1');
    await expect(strip).toHaveCSS('cursor', 'pointer');

    const switching = page.waitForResponse(response => new URL(response.url()).pathname === '/api/character-settings/save', { timeout: 8000 }).catch(() => null);
    await hotswap.locator('.character_select').filter({ has: page.locator(`img[alt="${seed.otherName}"]`) }).first().click();
    await switching;
    await expect(page.locator('[data-react-workspace-shell-chrome] [aria-label="Current workspace context"]')).toContainText(seed.otherName, { timeout: 15_000 });
});
