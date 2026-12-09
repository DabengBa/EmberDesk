import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000);


async function openControls(page) {
    await page.route('**/api/backends/chat-completions/status', route => route.fulfill({ json: { data: [] } }));
    page.on('console', message => {
        if (message.type() === 'error') console.log('BROWSER_CONSOLE', message.text());
    });
    page.on('pageerror', error => console.log('BROWSER_PAGEERROR', error.stack ?? error.message));
    await testSetup.awaitST({ page });
    await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).click();
    await expect(page.locator('#settings_preset_openai')).toBeVisible();


    const switchInput = page.locator('#stream_toggle');
    await expect(switchInput).toBeVisible();
    await expect(switchInput).toBeChecked();
    await expect(page.locator('label[for="stream_toggle"]')).toContainText('流式传输');

    const pipeline = page.locator('.prompt-panel-pipeline-head input[type="checkbox"]');
    for (const toggle of [switchInput, pipeline]) {
        await expect(toggle).toHaveCSS('border-radius', '999px');
        await expect(toggle).toHaveCSS('width', '34px');
    }

    const reasoning = page.locator('[data-sync-select="openai_reasoning_effort"]');
    await expect(reasoning).toHaveCSS('gap', '2px');
    await expect(reasoning).toHaveCSS('border-radius', '10px');
    const selectedReasoning = reasoning.locator('input[value="high"]').locator('..');
    await expect(selectedReasoning).toHaveCSS('border-radius', '5px');
    await expect(selectedReasoning).toHaveCSS('opacity', '1');


    await page.locator('#ai_response_configuration > .inline-drawer > .inline-drawer-toggle').click();
    await expect(page.locator('[data-sync-select="openai_verbosity"]')).toBeVisible();
}

test('AI config native controls keep runtime wiring, styles and keyboard focus', async ({ page }) => {
    await openControls(page);

    await expect(page.locator('#ai-config-parameters-title')).toHaveCSS('display', 'flex');
    await expect(page.locator('#range_block_openai > .range-block-pair')).toHaveCSS('display', 'grid');
    await expect(page.locator('.features-grid')).toHaveCSS('gap', '6px 12px');
    await expect(page.locator('.input-with-unit').first()).toHaveCSS('display', 'flex');

    const streaming = page.locator('#stream_toggle');
    await page.keyboard.press('Tab');
    await streaming.focus();
    await expect(streaming).toBeFocused();
    await expect(streaming).toHaveCSS('outline-style', 'solid');

    for (const name of ['temp_openai', 'top_p_openai']) {
        const counter = page.locator(`#${name}_counter`);
        const slider = page.locator(`#${name}`);
        await expect(counter).toHaveCSS('width', '48px');
        const [counterBox, sliderBox] = await Promise.all([counter.boundingBox(), slider.boundingBox()]);
        expect(counterBox.y + counterBox.height).toBeLessThanOrEqual(sliderBox.y);
        expect(Math.abs(counterBox.x + counterBox.width - (sliderBox.x + sliderBox.width))).toBeLessThan(2);
    }
    for (const [penalty, limit] of [['freq_pen_openai', 'openai_max_context'], ['pres_pen_openai', 'openai_max_tokens']]) {
        const [penaltyBox, limitBox] = await Promise.all([page.locator(`#${penalty}`).boundingBox(), page.locator(`#${limit}`).boundingBox()]);
        expect(Math.abs(penaltyBox.width - limitBox.width)).toBeLessThan(2);
    }

    const reasoningRadio = page.locator('[data-sync-select="openai_reasoning_effort"] input[value="medium"]');
    await reasoningRadio.focus();
    await expect(reasoningRadio.locator('..')).toHaveCSS('outline-style', 'solid');
    await expect(reasoningRadio.locator('..')).toHaveCSS('outline-width', '1px');
    await expect(reasoningRadio.locator('..')).toHaveCSS('box-shadow', 'rgba(200, 138, 59, 0.16) 0px 0px 0px 2px');

    await reasoningRadio.evaluate(el => el.click());
    await expect(page.locator('#openai_reasoning_effort')).toHaveValue('medium');
    await expect(reasoningRadio.locator('..')).toHaveCSS('opacity', '1');

    const verbosityRadio = page.locator('[data-sync-select="openai_verbosity"] input[value="low"]');
    await verbosityRadio.evaluate(el => el.click());
    await expect(page.locator('#openai_verbosity')).toHaveValue('low');

    await streaming.press('Space');
    await expect(streaming).not.toBeChecked();
    await expect(streaming).toHaveCSS('background-color', 'rgb(20, 19, 18)');
    await streaming.press('Space');
    await expect(streaming).toBeChecked();
    await expect(streaming).toHaveCSS('background-color', 'rgba(200, 138, 59, 0.18)');
});
