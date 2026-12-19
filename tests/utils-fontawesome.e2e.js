import { test, expect } from '@playwright/test';

import { testSetup } from './frontend/frontent-test-utils.js';

test('the shipped Font Awesome stylesheet lists searchable icon aliases and renders glyphs', async ({ page }) => {
    await testSetup.awaitST({ page });
    const result = await page.evaluate(async () => {
        const { fetchFa } = await window.__emberDeskTest.load('utils');
        const icons = await fetchFa();
        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-pencil';
        document.body.append(icon);
        const font = getComputedStyle(icon).fontFamily;
        const content = getComputedStyle(icon, '::before').content;
        const loadedFonts = await document.fonts.load(`900 16px ${font}`, '\uf303');
        icon.remove();
        return { names: icons.find(names => names.includes('fa-pencil')), content, loaded: loadedFonts.length > 0 };
    });
    expect(result.names).toEqual(expect.arrayContaining(['fa-pencil', 'fa-pencil-alt']));
    expect(result.content).toContain('\uf303');
    expect(result.loaded).toBe(true);
});

test('Font Awesome CSS is parsed without an HTML sink under Trusted Types enforcement', async ({ page }) => {
    await testSetup.awaitST({ page });
    const css = '.fa-alpha::before, .fa-beta::before { content: "\\f001"; }\n'
        + '.fa-ignored { color: red; }\n.fa-gamma::before { content: "\\f002"; }';
    await page.route('**/css/focused-fontawesome.css', route => route.fulfill({ contentType: 'text/css', body: css }));

    const result = await page.evaluate(async () => {
        const { fetchFaFile } = await window.__emberDeskTest.load('utils');
        const meta = document.createElement('meta');
        meta.httpEquiv = 'Content-Security-Policy';
        meta.content = 'require-trusted-types-for \'script\'';
        document.head.append(meta);
        let blocksHtmlSink = false;
        try {
            document.createElement('div').innerHTML = '<b>probe</b>';
        } catch (error) {
            blocksHtmlSink = error instanceof TypeError;
        }
        const stylesBefore = document.head.querySelectorAll('style').length;
        const icons = await fetchFaFile('focused-fontawesome.css');
        return { blocksHtmlSink, icons, stylesBefore, stylesAfter: document.head.querySelectorAll('style').length };
    });

    expect(result.blocksHtmlSink).toBe(true);
    expect(result.icons).toEqual([['fa-alpha', 'fa-beta'], ['fa-gamma']]);
    expect(result.stylesAfter).toBe(result.stylesBefore);
});

test('font icon picker native DOM receives compiled presentation and keeps keyboard, focus and search behavior', async ({ page }) => {
    await testSetup.awaitST({ page });
    const opening = await page.evaluate(async () => {
        const { showFontAwesomePicker } = await window.__emberDeskTest.load('utils');
        window.fontIconPickerResult = showFontAwesomePicker([['fa-pencil', 'fa-pencil-alt'], ['fa-trash-can']]);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const dialog = document.querySelector('dialog.popup[open]');
        const container = dialog?.querySelector('.faPicker-container');
        const search = dialog?.querySelector('.faQuery-container');
        const query = dialog?.querySelector('.faQuery');
        const grid = dialog?.querySelector('.faPicker');
        const buttons = [...(grid?.querySelectorAll('.menu_button') ?? [])];
        return {
            hasDialog: !!dialog,
            autofocused: document.activeElement === query,
            queryType: query?.type,
            containerClasses: [...(container?.classList ?? [])],
            legacyContainerClasses: ['faPicker-container', 'faQuery-container', 'faPicker'].filter(name => dialog?.querySelector(`.${name}`)),
            searchClasses: [...(search?.classList ?? [])],
            gridClasses: [...(grid?.classList ?? [])],
            buttonClasses: buttons.map(button => [...button.classList]),
            compiledRules: [...document.styleSheets].flatMap(sheet => {
                try {
                    return [...sheet.cssRules].filter(rule => rule.selectorText?.includes('faPicker-container')).map(rule => rule.cssText);
                } catch {
                    return [];
                }
            }),

            contentDisplay: dialog ? getComputedStyle(dialog.querySelector('.popup-content')).display : '',
            containerDisplay: container ? getComputedStyle(container).display : '',
            gridDisplay: grid ? getComputedStyle(grid).display : '',
            gridOverflow: grid ? getComputedStyle(grid).overflowY : '',
            searchFlex: search ? getComputedStyle(search).flex : '',
        };
    });
    expect(opening.hasDialog).toBe(true);
    expect(opening.autofocused).toBe(true);
    expect(opening.queryType).toBe('search');
    expect(opening.legacyContainerClasses).toEqual(['faPicker-container', 'faQuery-container', 'faPicker']);
    expect(opening.containerClasses.some(name => /^x[a-z0-9]+$/.test(name))).toBe(true);
    expect(opening.searchClasses.some(name => /^x[a-z0-9]+$/.test(name))).toBe(true);
    expect(opening.gridClasses.some(name => /^x[a-z0-9]+$/.test(name))).toBe(true);
    expect(opening.buttonClasses.every(names => names.some(name => /^x[a-z0-9]+$/.test(name)))).toBe(true);
    expect(opening.compiledRules.length).toBeGreaterThan(0);

    expect(opening.contentDisplay).toBe('flex');
    expect(opening.containerDisplay).toBe('flex');
    expect(opening.gridDisplay).toBe('grid');
    expect(opening.gridOverflow).toBe('auto');
    expect(opening.searchFlex).toMatch(/^0 0 auto$|^0px 0px auto$/);

    await page.locator('.faQuery').fill('pencil');
    await expect(page.locator('.faPicker .menu_button[title="trash-can"]')).toBeHidden();
    const searched = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll('.faPicker .menu_button')];
        return {
            visible: buttons.filter(button => getComputedStyle(button).display !== 'none').map(button => button.title),
            hidden: buttons.filter(button => getComputedStyle(button).display === 'none').map(button => button.title),
            emptyText: getComputedStyle(document.querySelector('.faPicker'), '::after').content,
        };
    });
    expect(searched.visible).toEqual(['pencil, pencil-alt']);
    expect(searched.hidden).toEqual(['trash-can']);
    expect(searched.emptyText).toBe('none');

    await page.locator('.faQuery').fill('no-such-icon');
    await expect.poll(() => page.locator('.faPicker').evaluate(grid => getComputedStyle(grid, '::after').content)).toBe('"No icons found"');
    await page.locator('.faQuery').fill('');
    await expect(page.locator('.faPicker .menu_button[title="trash-can"]')).toBeVisible();
    await page.locator('.faPicker .menu_button[title="trash-can"]').click();
    await expect(page.locator('dialog.popup[open]')).toHaveCount(0);
    expect(await page.evaluate(() => window.fontIconPickerResult)).toBe('fa-trash-can');

    const platform = await page.evaluate(() => ({ mobile: matchMedia('(max-width: 600px), (pointer: coarse)').matches }));
    if (!platform.mobile) {
        await page.setViewportSize({ width: 390, height: 700 });
    }
    const second = await page.evaluate(async () => {
        const { showFontAwesomePicker } = await window.__emberDeskTest.load('utils');
        window.fontIconPickerResult = showFontAwesomePicker([['fa-pencil', 'fa-pencil-alt'], ['fa-trash-can']]);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const dialog = document.querySelector('dialog.popup[open]');
        const container = dialog?.querySelector('.faPicker-container');
        const grid = dialog?.querySelector('.faPicker');
        return {
            open: !!dialog,
            hasCompiledClasses: [...(container?.classList ?? []), ...(grid?.classList ?? [])].some(name => /^x[a-z0-9]+$/.test(name)),
            autofocused: document.activeElement === dialog?.querySelector('.faQuery'),
            gridDisplay: grid ? getComputedStyle(grid).display : '',
            gridOverflow: grid ? getComputedStyle(grid).overflowY : '',
            contentDisplay: dialog ? getComputedStyle(dialog.querySelector('.popup-content')).display : '',
        };
    });
    expect(second.open).toBe(true);
    expect(second.hasCompiledClasses).toBe(true);
    expect(second.autofocused).toBe(true);
    expect(second.gridDisplay).toBe('grid');
    expect(second.gridOverflow).toBe('auto');
    expect(second.contentDisplay).toBe('flex');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.popup[open]')).toHaveCount(0);
    expect(await page.evaluate(() => window.fontIconPickerResult)).toBeNull();
});
