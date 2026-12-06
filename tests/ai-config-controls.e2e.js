import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000);

let themeColors;

async function openControls(page) {
    await page.route('**/api/backends/chat-completions/status', route => route.fulfill({ json: { data: [] } }));
    page.on('console', message => {
        if (message.type() === 'error') console.log('BROWSER_CONSOLE', message.text());
    });
    page.on('pageerror', error => console.log('BROWSER_PAGEERROR', error.stack ?? error.message));
    await testSetup.awaitST({ page });
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).click();
    await expect(page.locator('#settings_preset_openai')).toBeVisible();

    themeColors = await page.evaluate(() => {
        const rgb = (name) => {
            const probe = document.createElement('span');
            probe.style.color = `var(${name})`;
            document.body.append(probe);
            const value = getComputedStyle(probe).color;
            probe.remove();
            return value;
        };
        return { quote: rgb('--SmartThemeQuoteColor') };
    });

    const switchInput = page.locator('#stream_toggle');
    await expect(switchInput).toBeVisible();
    await expect(switchInput).toBeChecked();
    await expect(page.locator('label[for="stream_toggle"]')).toContainText('流式传输');

    const track = page.locator('#stream_toggle + .ai-switch');
    const thumb = track.locator('.ai-switch-thumb');
    await expect(track).toHaveCSS('border-radius', '999px');
    await expect(track).toHaveCSS('width', '34px');
    await expect(track).toHaveCSS('background-color', themeColors.quote);
    await expect(thumb).toHaveCSS('width', '14px');
    await expect(thumb).toHaveCSS('left', '16px');

    const reasoning = page.locator('[data-sync-select="openai_reasoning_effort"]');
    await expect(reasoning).toHaveCSS('gap', '2px');
    await expect(reasoning).toHaveCSS('border-radius', '8px');
    const selectedReasoning = reasoning.locator('input[value="high"]').locator('..');
    await expect(selectedReasoning).toHaveCSS('opacity', '1');
    await expect(selectedReasoning).toHaveCSS('box-shadow', 'rgba(0, 0, 0, 0.35) 0px 1px 4px 0px');

    await page.locator('#ai_response_configuration > .inline-drawer > .inline-drawer-toggle').click();
    await expect(page.locator('[data-sync-select="openai_verbosity"]')).toBeVisible();
}

test('AI config native controls keep runtime wiring, styles and keyboard focus', async ({ page }) => {
    await openControls(page);

    await expect(page.locator('#ai-config-parameters-title')).toHaveCSS('display', 'flex');
    await expect(page.locator('#range_block_openai > .range-block-pair')).toHaveCSS('display', 'grid');
    await expect(page.locator('.features-grid')).toHaveCSS('gap', '6px 12px');
    await expect(page.locator('.input-with-unit').first()).toHaveCSS('display', 'flex');

    await page.locator('#stream_toggle').focus();
    await expect(page.locator('#stream_toggle')).toBeFocused();
    await expect(page.locator('#stream_toggle + .ai-switch')).toHaveCSS('outline-style', 'solid');
    await expect(page.locator('#stream_toggle + .ai-switch')).toHaveCSS('outline-width', '2px');

    const reasoningRadio = page.locator('[data-sync-select="openai_reasoning_effort"] input[value="medium"]');
    await reasoningRadio.focus();
    await expect(reasoningRadio.locator('..')).toHaveCSS('outline-style', 'solid');
    await expect(reasoningRadio.locator('..')).toHaveCSS('outline-width', '2px');

    await reasoningRadio.evaluate(el => el.click());
    await expect(page.locator('#openai_reasoning_effort')).toHaveValue('medium');
    await expect(reasoningRadio.locator('..')).toHaveCSS('opacity', '1');

    const verbosityRadio = page.locator('[data-sync-select="openai_verbosity"] input[value="low"]');
    await verbosityRadio.evaluate(el => el.click());
    await expect(page.locator('#openai_verbosity')).toHaveValue('low');

    await page.locator('#stream_toggle').evaluate(el => el.click());
    await page.locator('#stream_toggle').focus();
    await expect(page.locator('#stream_toggle + .ai-switch')).toHaveCSS('outline-style', 'solid');
    await expect(page.locator('#stream_toggle + .ai-switch')).toHaveCSS('outline-width', '2px');
    await page.locator('#stream_toggle').uncheck();
    await expect(page.locator('#stream_toggle + .ai-switch')).not.toHaveCSS('background-color', themeColors.quote);
    await expect(page.locator('#stream_toggle + .ai-switch .ai-switch-thumb')).toHaveCSS('left', '2px');
});
