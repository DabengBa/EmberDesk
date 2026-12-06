import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('background retains viewport sizing and fitting across the mobile breakpoint', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 720 });
    await testSetup.awaitST({ page });
    const background = page.locator('#bg1');
    for (const fitting of ['classic', 'cover', 'contain', 'stretch', 'center']) {
        await background.evaluate((element, value) => {
            element.dataset.backgroundFitting = value;
            element.style.width = '17px';
            element.style.height = '19px';
        }, fitting);
        const mobile = await background.evaluate(element => {
            const style = getComputedStyle(element);
            return { width: style.width, height: style.height, position: style.backgroundPosition };
        });
        expect(mobile).toEqual({ width: '390px', height: '720px', position: '50% 50%' });
    }
    await page.setViewportSize({ width: 1200, height: 800 });
    await expect(background).toHaveCSS('width', '17px');
    await expect(background).toHaveCSS('height', '19px');
});
