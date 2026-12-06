import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('right navigation and chat picker apply owner responsive styles at the mobile breakpoint', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 720 });
    await testSetup.awaitST({ page });
    const values = () => page.evaluate(() => {
        const css = selector => getComputedStyle(document.querySelector(selector));
        const probe = document.createElement('span');
        document.querySelector('#rm_button_characters').append(probe);
        probe.style.fontSize = 'var(--topBarIconSize)';
        const iconSize = getComputedStyle(probe).fontSize;
        probe.remove();
        return {
            row: css('#CharListButtonAndHotSwaps').alignItems,
            button: css('#rm_button_characters').fontSize,
            iconSize,
            pickerAlign: css('#select_chat_popup').alignItems,
            pickerContent: css('#select_chat_popup').alignContent,
            pickerMaxWidth: css('#select_chat_popup').maxWidth,
        };
    });
    const mobile = await values();
    expect(mobile.row).toBe('center');
    expect(mobile.button).toBe(mobile.iconSize);
    expect(mobile.pickerAlign).toBe('start');
    expect(mobile.pickerContent).toBe('start');
    expect(mobile.pickerMaxWidth).toBe('none');
    await page.setViewportSize({ width: 1200, height: 800 });
    const desktop = await values();
    expect(desktop.pickerMaxWidth).not.toBe('none');
});
