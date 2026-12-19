/* global window */
import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('character import confirmation styles options and applies the selected choices', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { showUnifiedImportConfirm } = await import('/react/login/workspace/characters.js');
        window.importChoices = showUnifiedImportConfirm([{
            name: 'Character <one>', hasTags: true, tagNames: ['Example'],
            hasRegexScripts: true, regexScriptCount: 1,
        }]);
    });
    const dialog = page.locator('dialog[open]').filter({ has: page.locator('.import-confirm-dialog') });
    await expect(dialog.locator('.import-opt-char')).toHaveText('Character <one>');
    const options = dialog.locator('.import-opt-item');
    await expect(options).toHaveCount(2);
    await expect(options.first()).toHaveCSS('display', 'flex');
    await expect(options.last()).toHaveCSS('border-top-width', '1px');
    await dialog.locator('#import_opt_tags').check();
    await dialog.locator('#import_opt_regex').uncheck();
    await dialog.locator('.popup-button-ok').click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.importChoices)).toMatchObject({ importTags: true, enableRegex: false });
});
