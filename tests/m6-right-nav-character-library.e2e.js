import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('character library rows and drawer retain migrated presentation', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await testSetup.awaitST({ page });
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first().click();

    const panel = page.locator('#right-nav-panel');
    const inner = panel.locator('.scrollableInner');
    const blocks = page.locator('#rm_characters_block');
    await expect(blocks).toBeVisible();
    await expect(inner).toHaveCSS('flex', '1 1 0%');
    await expect(inner).toHaveCSS('min-height', '0px');
    await expect(inner).toHaveCSS('overflow-y', 'auto');
    await expect(page.locator('#rm_print_characters_block')).toHaveCSS('scrollbar-width', 'thin');

    const rows = page.locator('#rm_print_characters_block .character_select');
    const row = rows.first();
    await expect(row).toBeVisible();
    await expect(row).toHaveCSS('display', 'flex');
    await expect(row).toHaveCSS('flex-direction', 'row');
    await expect(row).toHaveCSS('align-items', 'center');
    await expect(row).toHaveCSS('padding', '3px 5px');
    await expect(row).toHaveCSS('gap', '8px');
    await expect(row).toHaveCSS('border-radius', '10px');

    const content = row.locator('.character_select_container');
    await expect(content).toHaveCSS('display', 'grid');
    await expect(content).toHaveCSS('min-width', '0px');
    await expect(row.locator('.character_name_block')).toHaveCSS('display', 'flex');
    await expect(row.locator('.character_name_block')).toHaveCSS('align-items', 'baseline');
    await expect(row.locator('.ch_name')).toHaveCSS('text-overflow', 'ellipsis');
    await expect(row.locator('.character_version')).toHaveCSS('max-width', '50%');
    await expect(row.locator('.ch_add_placeholder')).toBeHidden();
    await expect(page.locator('#rm_buttons_container')).toHaveCSS('display', 'contents');

    await row.hover();
    // The row fades its hover tint in, so read the settled colour instead of the first frame.
    await expect.poll(() => row.evaluate(element => getComputedStyle(element).backgroundColor)).toContain('/ 0.08');
    await expect(row).toHaveCSS('cursor', 'pointer');
});
