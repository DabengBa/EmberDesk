/* global window */
import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('real macro autocomplete uses the compiled StyleX owner without macros.css', async ({ page }) => {
    const legacyRequests = [];
    page.on('request', request => {
        if (request.url().includes('/css/macros.css')) legacyRequests.push(request.url());
    });

    await testSetup.awaitST({ page });

    const registered = await page.evaluate(async () => {
        const { MacroRegistry } = await window.__emberDeskTest.load('macros/engine/MacroRegistry');
        MacroRegistry.registerMacro('stylexproof', {
            category: 'utility',
            unnamedArgs: [{ name: 'input', type: 'string', description: 'Proof input', sampleValue: 'sample' }],
            description: 'Proof macro',
            returns: 'A result',
            returnType: 'string',
            handler: value => value ?? '',
        });
        return Boolean(MacroRegistry.getPrimaryMacro('stylexproof'));
    });
    expect(registered).toBe(true);

    await page.evaluate(async () => {
        const { setMacroAutoComplete } = await window.__emberDeskTest.load('autocomplete/MacroAutoComplete');
        const textarea = document.createElement('textarea');
        textarea.id = 'stylexproof-macro-field';
        textarea.dataset.macros = 'true';
        textarea.style.position = 'fixed';
        textarea.style.inset = '10px 10px auto auto';
        textarea.style.width = '320px';
        textarea.style.height = '120px';
        textarea.style.zIndex = '9999';
        document.body.append(textarea);
        window.stylexProofTextarea = textarea;
        window.stylexProofAutoComplete = setMacroAutoComplete(textarea);
    });

    const textarea = page.locator('#stylexproof-macro-field');
    await textarea.fill('{{styl');
    await textarea.focus();
    await textarea.press('Control+Space');

    const item = page.locator('.autoComplete > .item.macro-ac-item[data-name="stylexproof"]').first();
    await expect(item).toBeVisible();
    await expect(item).toHaveCSS('display', 'flex');
    await expect(item.locator('.stopgap')).toHaveCSS('flex-basis', '7.5px');
    await expect(item.locator('.stopgap')).toHaveCSS('display', 'block');

    const compiledClasses = await item.evaluate(element => ({
        item: element.className,
        stopgap: element.querySelector('.stopgap')?.className ?? '',
        indicator: element.querySelector('.macro-ac-indicator')?.className ?? '',
    }));
    expect(compiledClasses.item).toMatch(/\bx[\da-z]+\b/);
    expect(compiledClasses.stopgap).toMatch(/\bx[\da-z]+\b/);
    expect(compiledClasses.indicator).toMatch(/\bx[\da-z]+\b/);

    await textarea.fill('{{stylexproof::');
    await textarea.focus();
    await textarea.press('Control+Space');
    const details = page.locator('.autoComplete-details .macro-ac-details').last();
    await expect(details).toBeVisible();
    await expect(details).toHaveCSS('padding', '7.5px');
    await expect(details.locator('.macro-details-header')).toHaveCSS('display', 'flex');
    const currentArg = details.locator('.macro-arg-item.current');
    await expect(currentArg).toHaveCount(1);
    await expect(currentArg).toHaveCSS('border-radius', '4px');

    const detailClasses = await details.evaluate(element => ({
        root: element.className,
        header: element.querySelector('.macro-details-header')?.className ?? '',
        current: element.querySelector('.macro-arg-item.current')?.className ?? '',
    }));
    expect(detailClasses.root).toMatch(/\bx[\da-z]+\b/);
    expect(detailClasses.header).toMatch(/\bx[\da-z]+\b/);
    expect(detailClasses.current).toMatch(/\bx[\da-z]+\b/);

    expect(legacyRequests).toEqual([]);

    await page.evaluate(() => {
        window.stylexProofAutoComplete.hide();
        window.stylexProofTextarea.remove();
    });
});
