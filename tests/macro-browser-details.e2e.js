import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('macro help renders registry details safely and preserves autocomplete', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        await context.selectCharacterById(context.characters.findIndex(character => character.name === 'Dev Character 001'));
        const { MacroRegistry } = await window.__emberDeskTest.load('macros/engine/MacroRegistry');
        MacroRegistry.registerMacro('detailproof', {
            category: 'utility',
            aliases: [{ alias: 'detailalias' }, { alias: 'detailold', visible: false }],
            unnamedArgs: [{ name: 'input', type: ['string', 'number'], description: '<img src=x onerror=alert(1)>', sampleValue: 'sample' }, { name: 'optional', optional: true, defaultValue: '' }],
            list: { min: 1, max: 3 },
            description: 'Safe <b>description</b>', returns: 'A result', returnType: 'string',
            exampleUsage: '{{detailproof::<script>bad</script>}}', handler: () => '',
        });
        const { sendSystemMessage, system_message_types } = await window.__emberDeskTest.load('system-messages');
        sendSystemMessage(system_message_types.MACROS);
    });
    const browser = page.locator('#chat .mes[type="macros"][data-main-chat-message-row-owner="react"] .macroBrowser').last();
    await expect(browser).toBeVisible();
    await browser.locator('.macro-item[data-macro-name="detailproof"]').click();
    const details = browser.locator('.macro-details');
    await expect(details).toContainText('Safe <b>description</b>');
    await expect(details.locator('b, img, script')).toHaveCount(0);
    await expect(details.locator('.macro-arg-type').first()).toHaveText('string | number');
    await expect(details).toContainText('(optional, default: <empty string>)');
    await expect(details).toContainText('list, min: 1, max: 3');
    await expect(details).toContainText('A result');
    await expect(details.locator('.macro-example-list code')).toHaveText('{{detailproof::<script>bad</script>}}');
    await expect(details.locator('.macro-alias-item.isHidden')).toContainText('(deprecated)');
    await expect(details.locator('.macro-details-header')).toHaveCSS('display', 'flex');
    await browser.locator('.macro-item[data-macro-name="detailalias"]').click();
    await expect(details.locator('.macro-alias-of code')).toHaveText('{{detailproof}}');
    const autocomplete = await page.evaluate(async () => {
        const { MacroRegistry } = await window.__emberDeskTest.load('macros/engine/MacroRegistry');
        const { renderMacroDetails } = await window.__emberDeskTest.load('macros/engine/MacroBrowser');
        const element = renderMacroDetails(MacroRegistry.getAllMacros().find(m => m.name === 'detailproof'), { currentArgIndex: 0 });
        return { current: element.querySelector('.macro-arg-item.current')?.textContent, markup: element.querySelectorAll('img,script').length };
    });
    expect(autocomplete.current).toContain('input');
    expect(autocomplete.markup).toBe(0);
});
