import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('native world info popup retains its themed surface at desktop and mobile widths', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await testSetup.awaitST({ page });
    const surface = () => page.locator('#world_popup').evaluate(element => {
        const probe = document.createElement('div');
        probe.style.cssText = 'background-color: var(--SmartThemeBlurTintColor); backdrop-filter: blur(calc(var(--SmartThemeBlurStrength, 10) * 1px)); border-radius: var(--rounded-lg, 10px); padding: var(--spacing-sm, 5px) var(--spacing-sm, 5px) var(--spacing-md, 10px)';
        element.append(probe);
        const actual = getComputedStyle(element);
        const expected = getComputedStyle(probe);
        const result = {
            background: actual.backgroundColor, expectedBackground: expected.backgroundColor,
            blur: actual.backdropFilter, expectedBlur: expected.backdropFilter,
            padding: actual.padding, expectedPadding: expected.padding,
            radius: actual.borderRadius, expectedRadius: expected.borderRadius,
            border: actual.borderTopStyle,
        };
        probe.remove();
        return result;
    });
    const desktop = await surface();
    expect(desktop.background).toBe(desktop.expectedBackground);
    expect(desktop.blur).toBe(desktop.expectedBlur);
    expect(desktop.padding).toBe(desktop.expectedPadding);
    expect(desktop.radius).toBe(desktop.expectedRadius);
    expect(desktop.border).toBe('none');
    await page.setViewportSize({ width: 390, height: 720 });
    const mobile = await surface();
    expect(mobile.background).toBe(mobile.expectedBackground);
    expect(mobile.blur).toBe(mobile.expectedBlur);
    expect(mobile.padding).toBe(mobile.expectedPadding);
    expect(mobile.radius).toBe('0px');
    expect(mobile.border).toBe('none');
});
