/* global window */
import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('the workspace loads the compiled action loader and styles its real toast', async ({ page }) => {
    await testSetup.awaitST({ page });
    const probe = await page.evaluate(async () => {
        const retiredShimStatus = (await fetch('/scripts/action-loader.js')).status;
        const compiled = await import('/react/login/workspace/action-loader.js');
        window.loaderUnderTest = compiled.showActionLoader({ message: 'Checking loader', overlayHideMode: 'immediate' });
        return {
            retiredShimStatus,
            tracksHandle: window.loaderUnderTest instanceof compiled.ActionLoaderHandle
                && compiled.getLoaderHandleById(window.loaderUnderTest.id) === window.loaderUnderTest,
        };
    });
    expect(probe).toEqual({ retiredShimStatus: 404, tracksHandle: true });
    await expect(page.locator('#load-spinner')).toHaveCSS('position', 'absolute');
    await expect(page.locator('.action-loader-toast')).toHaveCSS('display', 'flex');
    await expect(page.locator('.toast').filter({ hasText: 'Checking loader' })).toHaveCSS('background-image', 'none');
    await page.evaluate(() => window.loaderUnderTest.hide());
    await expect(page.locator('#load-spinner')).toHaveCount(0);
    await expect(page.locator('.action-loader-toast')).toHaveCount(0);
});
