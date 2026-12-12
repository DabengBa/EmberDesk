import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('pinned side drawers stay outside the workspace and do not intercept its controls', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { setWorkspaceDrawer } = await import('/react/login/workspace/drawer-state.js');
        for (const id of ['left-nav-panel', 'right-nav-panel']) {
            setWorkspaceDrawer(id, { open: true, pinned: true });
        }
    });
    await expect(page.locator('#left-nav-panel.openDrawer.pinnedOpen')).toBeVisible();
    await expect(page.locator('#right-nav-panel.openDrawer.pinnedOpen')).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
        const bounds = id => document.getElementById(id).getBoundingClientRect();
        const workspace = bounds('sheld');
        return bounds('left-nav-panel').right <= workspace.left
            && bounds('right-nav-panel').left >= workspace.right
            && bounds('right-nav-panel').right <= innerWidth;
    })).toBe(true);
    await page.locator('#options_button').click();
    await expect(page.locator('#option_chat_memory')).toBeVisible();
});
