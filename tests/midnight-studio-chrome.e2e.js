import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('workspace nav and Regex tabs slide one highlight between the active controls', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await testSetup.awaitST({ page });
    const chrome = page.locator('[data-react-workspace-shell-chrome]');
    const nav = chrome.locator('nav');
    const regex = nav.locator('[data-workspace-shell-panel-entry="regex"]');
    const worldInfo = nav.locator('[data-workspace-shell-panel-entry="worldInfo"]');
    const drawer = page.locator('#RegexPanel');

    await page.locator('body').evaluate(body => body.classList.remove('no-blur'));
    await expect(chrome).toHaveCSS('backdrop-filter', 'blur(12px) saturate(1.15)');
    if (await regex.getAttribute('aria-pressed') === 'true') await worldInfo.click();
    await regex.click();
    await expect(drawer).toHaveClass(/\bopenDrawer\b/);
    await expect(drawer).toHaveCSS('backdrop-filter', 'blur(16px)');

    const tabList = drawer.getByRole('tablist');
    const tools = tabList.getByRole('tab', { name: '工具绑定' });
    const matchesButton = async (track, button) => {
        const indicator = track.locator('[data-sliding-highlight]');
        const target = await button.boundingBox();
        expect(target).not.toBeNull();
        await expect.poll(async () => Math.abs((await indicator.boundingBox())?.x - target.x)).toBeLessThan(1);
        await expect(indicator).toHaveCSS('transition-duration', '0.15s');
        return indicator;
    };
    await matchesButton(nav, regex);
    await matchesButton(tabList, tabList.getByRole('tab', { name: '正则' }));
    await tools.click();
    const indicator = await matchesButton(tabList, tools);
    await expect(tools).toBeFocused();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(indicator).toHaveCSS('transition-duration', '0s');

    await worldInfo.click();
    await expect(worldInfo).toHaveAttribute('aria-pressed', 'true');
    const navIndicator = nav.locator('[data-sliding-highlight]');
    const worldBounds = await worldInfo.boundingBox();
    await expect.poll(async () => Math.abs((await navIndicator.boundingBox())?.x - worldBounds.x)).toBeLessThan(1);
});
