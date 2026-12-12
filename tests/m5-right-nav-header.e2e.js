import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('right nav header retains layout and selected character heading presentation', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first().click();
    const tabs = page.locator('#right-nav-panel-tabs');
    const selected = page.locator('#rm_button_selected_ch');
    const heading = selected.locator('h2');
    await expect(tabs).toBeVisible();
    await expect(tabs).toHaveCSS('display', 'flex');
    await expect(tabs).toHaveCSS('gap', '5px');
    await expect(heading).toBeHidden();
    await expect(selected).toBeHidden();
    await heading.evaluate(element => { element.textContent = 'Selected character'; });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS('text-overflow', 'ellipsis');
    await expect(selected).toHaveCSS('opacity', '0.65');
    await selected.hover();
    await expect(selected).toHaveCSS('opacity', '1');
    await expect(selected.getByRole('heading', { name: 'Selected character', level: 2 })).toBeVisible();
    const button = selected.getByRole('button', { name: 'Selected character' });
    await expect(button).toBeVisible();
    await expect(button).not.toHaveAccessibleName(/Temporary chat|临时聊天|临时对话/);
    await selected.evaluate(element => {
        element.addEventListener('click', event => {
            event.stopPropagation();
            element.dataset.activations = String(Number(element.dataset.activations ?? 0) + 1);
        });
    });
    await button.focus();
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    await expect(selected).toHaveAttribute('data-activations', '2');
    await expect(heading).toHaveJSProperty('tabIndex', -1);
    await button.click();
    await expect(selected).toHaveAttribute('data-activations', '3');
});
