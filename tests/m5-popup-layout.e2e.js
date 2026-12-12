import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('popup markup keeps form focus and heading without executable markup', async ({ page }) => {
    await testSetup.awaitST({ page });
    const opener = page.locator('[data-react-workspace-shell-chrome] nav button').first();
    await opener.focus();
    await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await import('/scripts/popup.js');
        const popup = new Popup('<h3>Form</h3><input autofocus aria-label="Alias"><script type="text/plain">unused</script>', POPUP_TYPE.CONFIRM);
        void popup.show();
    });
    const dialog = page.getByRole('dialog', { name: 'Form', exact: true });
    await expect(dialog.getByLabel('Alias')).toBeFocused();
    expect(await dialog.locator('script').count()).toBe(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
});

test('deferred panel retries and localizes before invoking its hook', async ({ page }) => {
    await testSetup.awaitST({ page });
    let attempts = 0;
    await page.route('**/panels/localization-test.html', route => route.fulfill(++attempts === 1
        ? { status: 503 } : { body: '<span data-i18n="Reset">Reset</span>' }));
    await page.evaluate(async () => {
        const { registerPanelHook, ensurePanel } = await import('/scripts/deferred-panels.js');
        const panel = document.createElement('div');
        panel.dataset.deferredPanel = 'localization-test';
        document.body.append(panel);
        registerPanelHook('localization-test', node => { node.dataset.hookText = node.textContent; });
        await ensurePanel('localization-test');
    });
    await page.locator('[data-deferred-retry="localization-test"]').dispatchEvent('click');
    await expect(page.locator('[data-deferred-panel="localization-test"]')).toHaveAttribute('data-hook-text', '重置');
    expect(attempts).toBe(2);
});

test('localized template fragments retain dynamic labels and selectable options', async ({ page }) => {
    await testSetup.awaitST({ page });
    const result = await page.evaluate(async () => {
        const { renderTemplateFragment } = await import('/scripts/templates.js');
        const book = await renderTemplateFragment('chatLorebook');
        book.querySelector('.chat_name').textContent = 'Alice';
        const tags = await renderTemplateFragment('deleteTag', { otherTags: [{ id: 'tag1', name: 'A & B' }] });
        const sampler = await renderTemplateFragment('samplerSelector');
        const imported = await renderTemplateFragment('charTagImport', { charName: 'Alice <3' });
        return {
            title: book.querySelector('h4').textContent.trim(),
            option: tags.querySelector('#merge_tag_select option[value="tag1"]').textContent,
            reset: sampler.querySelector('#resetSelectedSamplers span').textContent,
            character: imported.querySelector('h3').textContent,
        };
    });
    expect(result.title).toContain('Ta 的聊天世界书 Alice');
    expect(result.option).toBe('A & B');
    expect(result.reset).toBe('重置');
    expect(result.character).toContain('Alice <3');
});

test('popup layout and buttons keep their behavior without popup.css', async ({ page }) => {
    await testSetup.awaitST({ page });
    const result = await page.evaluate(async () => {
        const { Popup, POPUP_TYPE } = await import('/scripts/popup.js');
        const popup = new Popup('<h3>Layout proof</h3> content', POPUP_TYPE.CONFIRM, '', {
            okButton: 'Apply',
            cancelButton: 'Cancel',
            allowHorizontalScrolling: true,
            allowVerticalScrolling: true,
            leftAlign: true,
        });
        const shown = popup.show();
        await new Promise(resolve => setTimeout(resolve, 100));
        const dialog = popup.dlg;
        const probe = document.createElement('div');
        probe.style.color = 'var(--SmartThemeBodyColor)';
        document.body.append(probe);
        const expectedColor = getComputedStyle(probe).color;
        probe.remove();
        const body = dialog?.querySelector('.popup-body');
        const content = dialog?.querySelector('.popup-content');
        const controls = dialog?.querySelector('.popup-controls');
        const ok = dialog?.querySelector('.popup-button-ok');
        const cancel = dialog?.querySelector('.popup-button-cancel');
        if (!dialog || !body || !content || !controls || !ok || !cancel) return { error: 'missing elements', keys: { dialog: !!dialog, body: !!body, content: !!content, controls: !!controls, ok: !!ok, cancel: !!cancel }, html: document.body.innerHTML.slice(-2000) };
        const style = getComputedStyle(dialog);
        const bodyStyle = getComputedStyle(body);
        const contentStyle = getComputedStyle(content);
        const controlsStyle = getComputedStyle(controls);
        const okStyle = getComputedStyle(ok);
        const initial = {
            popupClass: dialog.classList.contains('popup'),
            color: style.color,
            width: style.width,
            padding: style.padding,
            borderRadius: style.borderRadius,
            flexDirection: style.flexDirection,
            maxHeight: style.maxHeight,
            bodyOverflow: bodyStyle.overflow,
            bodyWidth: bodyStyle.width,
            contentOverflowY: contentStyle.overflowY,
            contentTextAlign: contentStyle.textAlign,
            controlsDisplay: controlsStyle.display,
            controlsGap: controlsStyle.gap,
            controlsWrap: controlsStyle.flexWrap,
            okWidth: okStyle.width,
            okBackground: okStyle.backgroundColor,
            titleAlignment: getComputedStyle(content.querySelector('h3')).marginTop,
        };
        dialog.style.width = '420px';
        const responsiveWidth = getComputedStyle(dialog).width;
        dialog.style.width = '';

        const conditionalBeforeClass = {
            overflowX: getComputedStyle(content).overflowX,
            overflowY: getComputedStyle(content).overflowY,
            textAlign: getComputedStyle(content).textAlign,
        };
        dialog.classList.add('horizontal_scrolling_dialogue_popup', 'vertical_scrolling_dialogue_popup', 'left_aligned_dialogue_popup');
        const conditional = {
            overflowX: getComputedStyle(content).overflowX,
            overflowY: getComputedStyle(content).overflowY,
            textAlign: getComputedStyle(content).textAlign,
        };

        ok.click();
        const affirmative = await shown;

        const cancelPopup = new Popup('<h3>Cancel proof</h3>', POPUP_TYPE.CONFIRM);
        const cancelShown = cancelPopup.show();
        await new Promise(resolve => setTimeout(resolve, 100));
        cancelPopup.dlg.querySelector('.popup-button-cancel').click();
        const negative = await cancelShown;

        const customPopup = new Popup('<h3>Custom button proof</h3>', POPUP_TYPE.CONFIRM, '', {
            customButtons: [{ text: 'Custom', result: 7 }],
        });
        const customShown = customPopup.show();
        await new Promise(resolve => setTimeout(resolve, 100));
        const customButton = customPopup.dlg.querySelector('[data-result="7"]');
        const customStyle = getComputedStyle(customButton);
        const customInitial = { width: customStyle.width, borderColor: customStyle.borderColor };
        customButton.click();
        const custom = await customShown;

        return { expectedColor, initial, responsiveWidth, conditionalBeforeClass, conditional, affirmative, negative, customInitial, custom };
    });

    expect(result.error).toBeUndefined();
    expect(result.initial.popupClass).toBe(true);
    expect(result.initial.color).toBe(result.expectedColor);
    expect(result.initial.width).toBe('500px');
    expect(result.initial.padding).toBe('4px 14px');
    expect(result.initial.borderRadius).toBe('10px');
    expect(result.initial.flexDirection).toBe('column');
    expect(result.initial.bodyOverflow).toBe('hidden');
    expect(result.initial.bodyWidth).toBe('470px');
    expect(result.initial.contentOverflowY).toBe('auto');
    expect(result.initial.contentTextAlign).toBe('start');
    expect(result.initial.controlsDisplay).toBe('flex');
    expect(result.initial.controlsGap).toBe('20px');
    expect(result.initial.controlsWrap).toBe('wrap');
    expect(result.initial.okWidth).not.toBe('auto');
    expect(result.initial.titleAlignment).toBe('0px');
    expect(result.responsiveWidth).toBe('420px');
    expect(result.conditionalBeforeClass).toEqual({ overflowX: 'hidden', overflowY: 'auto', textAlign: 'start' });
    expect(result.affirmative).toBe(1);
    expect(result.negative).toBe(0);
    expect(result.customInitial.width).not.toBe('auto');
    expect(result.custom).toBe(7);
});
