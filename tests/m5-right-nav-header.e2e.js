import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('right nav header retains layout and selected character heading presentation', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first().click();
    const tabs = page.locator('#right-nav-panel-tabs');
    const selected = page.locator('#rm_button_selected_ch');
    const heading = selected.locator('h2.interactable');
    await expect(tabs).toBeVisible();
    await expect(tabs).toHaveCSS('display', 'flex');
    await expect(tabs).toHaveCSS('gap', '5px');
    await expect(heading).toBeHidden();
    await heading.evaluate(element => { element.textContent = 'Selected character'; });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS('text-overflow', 'ellipsis');
    await expect(selected).toHaveCSS('opacity', '0.65');
    await selected.hover();
    await expect(selected).toHaveCSS('opacity', '1');
});
