import { createIsolatedServerTest, expect } from './helpers/isolated-e2e-server.js';
const test = createIsolatedServerTest({ seedProfile: 'small' });

import { testSetup } from './frontend/frontent-test-utils.js';

const characterName = 'Dev Character 001';

async function openCharacterLibrary(page) {
    const panelButton = page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' });
    await panelButton.click({ timeout: 10_000 });
    await expect(panelButton).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
    await expect(page.locator('#right-nav-panel.openDrawer #rm_characters_block')).toBeVisible({ timeout: 10_000 });
}

test.describe('character library bulk mode', () => {
    test('opens bulk tag editing with touch on a narrow screen', async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
        const page = await context.newPage();
        try {
            await testSetup.awaitST({ page });
            await openCharacterLibrary(page);
            await page.locator('#emberdesk-react-character-search').fill(characterName);
            await page.getByRole('button', { name: /^(Bulk edit characters|批量编辑角色)$/ }).tap();
            const tagsButton = page.getByRole('button', { name: /^(Bulk edit tags|批量编辑标签)$/ });
            await expect(tagsButton).toBeDisabled();
            const row = page.locator('#rm_print_characters_block .character_select').filter({ hasText: characterName }).first();
            await row.tap();
            await expect(tagsButton).toBeEnabled();
            await tagsButton.tap();
            const popup = page.locator('#bulk_tag_shadow_popup');
            await expect(popup).toBeVisible();
            const body = popup.locator('#bulk_tag_popup');
            await expect(body).toHaveCSS('position', 'absolute');
            await expect(body).toHaveCSS('max-width', '337.5px');
            await expect(body.locator('#bulk_tag_popup_holder')).toHaveCSS('padding-left', '10px');
            await expect(body.locator('#bulk_tags_avatars_block')).toHaveCSS('height', '34px');
            await expect(body.locator('#bulk_tags_avatars_block .avatar').first()).toHaveCSS('width', '30px');
            await expect(body.locator('#bulk_tags_avatars_block .avatar').first()).toHaveCSS('height', '30px');
            await expect(body.locator('#bulk_tags_avatars_block .avatar img').first()).toHaveCSS('width', '30px');
            await expect(body.locator('#bulk_tags_avatars_block .avatar img').first()).toHaveCSS('height', '30px');
            await expect(body.locator('#bulk_tag_popup_reset')).toHaveCSS('background-color', 'rgba(100, 0, 0, 0.7)');
            await expect(popup.locator('#bulk_tag_popup_cancel')).toBeInViewport();
            await popup.locator('#bulk_tag_popup_cancel').tap();
            await expect(popup).toHaveCount(0);
        } finally {
            await context.close();
        }
    });

    test('keeps consecutive character rows visually compact', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openCharacterLibrary(page);

        const characterRows = page.locator('#rm_print_characters_block .character_select');
        await expect(characterRows.nth(1)).toBeVisible({ timeout: 15_000 });

        const rowBounds = await characterRows.evaluateAll(rows => rows.map(row => {
            const rowBox = row.getBoundingClientRect();
            const content = row.querySelector('.character_select_container');
            const contentBox = content?.getBoundingClientRect();
            return {
                top: rowBox.top,
                bottom: rowBox.bottom,
                contentBottom: contentBox?.bottom ?? rowBox.bottom,
            };
        }));

        for (let index = 0; index < rowBounds.length - 1; index += 1) {
            expect(rowBounds[index].contentBottom, `row ${index} content overlaps row ${index + 1}`).toBeLessThanOrEqual(rowBounds[index + 1].top + 1);
            expect(rowBounds[index + 1].top - rowBounds[index].top, `row ${index} has an unexpectedly large gap before row ${index + 1}`).toBeLessThanOrEqual(rowBounds[index].bottom - rowBounds[index].top + 28);
        }
    });

    test('keeps a filtered React character row visible after exiting bulk mode', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openCharacterLibrary(page);

        await page.locator('#emberdesk-react-character-search').fill(characterName);
        const characterRow = page.locator('#rm_print_characters_block .character_select').filter({ hasText: characterName }).first();
        await expect(characterRow).toBeVisible({ timeout: 15_000 });

        const bulkToggle = page.locator('.emberdesk-react-character-library-toolbar button.character-list-action').filter({
            has: page.locator('i.fa-list-check'),
        });
        await bulkToggle.click();
        const bulkDelete = page.getByRole('button', { name: /^(Bulk delete characters|批量删除角色)$/ });
        await expect(bulkDelete).toBeDisabled();
        const bulkCheckbox = characterRow.locator('.bulk_select_checkbox');
        await expect(bulkCheckbox).toHaveCount(1, { timeout: 10_000 });
        await characterRow.click();
        await expect(characterRow.locator('button[aria-pressed]')).toHaveAttribute('aria-pressed', 'true');
        await expect(bulkCheckbox).toBeChecked();
        await expect(bulkDelete).toBeEnabled();
        await bulkCheckbox.press('Space');
        await expect(bulkDelete).toBeDisabled();
        await characterRow.locator('button[aria-pressed]').press('Enter');
        await expect(bulkCheckbox).toBeChecked();

        await bulkToggle.click();
        await expect(characterRow.locator('.bulk_select_checkbox')).toHaveCount(0);
        await expect(characterRow.locator('button[aria-pressed]')).toHaveAttribute('aria-pressed', 'false');
        await expect(characterRow).toBeVisible({ timeout: 15_000 });
    });

    test('anchors the character export format popup to the visible React action', async ({ page }) => {
        await testSetup.awaitST({ page });
        await openCharacterLibrary(page);

        await page.locator('#emberdesk-react-character-search').fill(characterName);
        const characterRow = page.locator('#rm_print_characters_block .character_select').filter({ hasText: characterName }).first();
        await expect(characterRow).toBeVisible({ timeout: 15_000 });
        await characterRow.click();

        const authoring = page.locator('[data-react-authoring-owner="characterAuthoring"]');
        try {
            await expect(authoring).toBeVisible({ timeout: 15_000 });
        } catch {
            await expect(page.locator('#rm_print_characters_block .character_select.is_active').filter({ hasText: characterName })).toBeVisible();
            await page.locator('#rm_print_characters_block .character_select.is_active').filter({ hasText: characterName }).click();
            await expect(authoring).toBeVisible({ timeout: 15_000 });
        }

        const exportTrigger = page.locator('#right-nav-panel-tabs [data-character-export-trigger]');
        await exportTrigger.click();
        const popup = page.locator('#export_format_popup');
        await expect(popup).toBeVisible({ timeout: 10_000 });

        const triggerBox = await exportTrigger.boundingBox();
        const popupBox = await popup.boundingBox();
        expect(triggerBox).not.toBeNull();
        expect(popupBox).not.toBeNull();
        expect(popupBox.x).toBeGreaterThan(triggerBox.x - popupBox.width - 100);

        await page.keyboard.press('Escape');
        await expect(popup).toBeHidden();
        await expect(exportTrigger).toBeFocused();
    });
});
