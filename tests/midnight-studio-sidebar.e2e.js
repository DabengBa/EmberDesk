import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test.describe('Midnight Studio sidebar refinements', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 800 });
        await testSetup.awaitST({ page });
    });

    test('character list scrollbar is transparent until hover or native scrolling', async ({ page }) => {
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first().click();
        const list = page.locator('#rm_print_characters_block');
        await expect(list).toBeVisible();

        const rules = await page.evaluate(() => [...document.styleSheets].flatMap(sheet => {
            try {
                return [...sheet.cssRules].flatMap(rule => {
                    const nested = [...(rule.cssRules ?? [])];
                    return [rule, ...nested];
                });
            } catch {
                return [];
            }
        }).map(rule => rule.cssText));
        const thumbRules = rules.filter(css => css.includes('::-webkit-scrollbar-thumb'));
        expect(thumbRules.length).toBeGreaterThan(0);
        // StyleX serializes `transparent` as `rgba(0, 0, 0, 0)`.
        expect(thumbRules.some(css => css.includes('rgba(0, 0, 0, 0)'))).toBe(true);
        expect(thumbRules.some(css => css.includes('rgba(255, 244, 230, 0.14)') && css.includes(':hover'))).toBe(true);
        expect(thumbRules.some(css => css.includes('rgba(255, 244, 230, 0.14)') && css.includes(':active'))).toBe(true);
        await expect(list).toHaveCSS('scrollbar-width', 'thin');

        await list.hover();
        await expect(list).toBeVisible();
    });

    test('sidebar group headings and numeric controls use the refinement typography', async ({ page }) => {
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '角色库' }).first().click();
        await expect(page.locator('#emberdesk-react-character-search')).toHaveCSS('font-variant-numeric', 'tabular-nums');

        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).first().click();
        const heading = page.locator('#ai-config-presets-title span');
        await expect(heading).toBeVisible();
        const headingTypography = await heading.evaluate(element => {
            const style = getComputedStyle(element);
            return { fontSize: parseFloat(style.fontSize), letterSpacing: parseFloat(style.letterSpacing) };
        });
        expect(headingTypography.letterSpacing / headingTypography.fontSize).toBeCloseTo(0.03, 4);
        await expect(page.locator('#openai_max_context')).toHaveCSS('font-variant-numeric', 'tabular-nums');
        await expect(page.locator('#temp_openai_counter')).toHaveCSS('font-variant-numeric', 'tabular-nums');
        await expect(page.locator('#temp_openai')).toHaveCSS('font-variant-numeric', 'tabular-nums');
    });
});
