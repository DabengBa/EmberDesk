import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

for (const [name, viewport, userAgent] of [
    ['mobile', { width: 390, height: 844 }, 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'],
    ['desktop', { width: 1280, height: 900 }, undefined],
]) {
    test.describe(name + ' numeric error layout', () => {
        test.use({ viewport, ...(userAgent ? { userAgent, isMobile: true, hasTouch: true } : {}) });
        test('unit stays aligned and error appears below without shrinking the input', async ({ page }) => {
            await openControls(page);
            for (const id of ['openai_max_context', 'openai_max_tokens']) {
                const input = page.locator('#' + id);
                await input.scrollIntoViewIfNeeded();
                const before = await input.boundingBox();
                const beforeUnit = await input.locator('xpath=..').boundingBox();
                await input.fill('');
                await input.blur();
                await expect(input).toHaveAttribute('aria-invalid', 'true');
                const alert = page.locator('#' + await input.getAttribute('aria-describedby'));
                await expect(alert).toBeVisible();
                const after = await input.boundingBox();
                const error = await alert.boundingBox();
                expect(after.width).toBeGreaterThanOrEqual(before.width - 1);
                expect(error.y).toBeGreaterThanOrEqual(after.y + after.height - 1);
                const unit = input.locator('xpath=..');
                await expect(unit).toHaveClass(/input-with-unit/);
                await expect(unit).toHaveAttribute('data-unit', 'k');
                const unitBox = await unit.boundingBox();
                expect(Math.abs(unitBox.height - beforeUnit.height)).toBeLessThan(2);
                await input.fill(id === 'openai_max_context' ? '32' : '1');
            }
        });
    });
}

async function openControls(page) {
    test.setTimeout(90_000);
    await page.route('**/api/backends/chat-completions/status', route => route.fulfill({ json: { data: [] } }));
    await testSetup.awaitST({ page });
    if (!await page.locator('#settings_preset_openai').isVisible()) {
        await page.locator('[data-react-workspace-shell-chrome] nav button').filter({ hasText: '提示词' }).click();
    }
    await expect(page.locator('#settings_preset_openai')).toBeVisible();
}

test('numeric preset inputs permit sequential decimal and cleared editing', async ({ page }) => {
    await openControls(page);
    const context = page.locator('#openai_max_context');
    await context.click();
    await context.press('ControlOrMeta+A');
    await context.pressSequentially('32.5');
    await expect(context).toHaveValue('32.5');
    await expect.poll(() => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chatCompletionSettings.openai_max_context)).toBe(32500);
    await context.press('ControlOrMeta+A');
    await context.press('Backspace');
    await context.blur();
    await expect(context).toHaveValue('');
    await expect(context).toHaveAttribute('aria-invalid', 'true');
    await expect.poll(() => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chatCompletionSettings.openai_max_context)).toBe(32500);
    await context.click();
    await context.press('ControlOrMeta+A');
    await context.pressSequentially('0.5');
    await expect(context).toHaveValue('0.5');
    await expect.poll(() => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chatCompletionSettings.openai_max_context)).toBe(500);
    await page.evaluate(async () => {
        const { getOpenAIPresetService } = await window.__emberDeskTest.load('generation-runtime');
        const service = getOpenAIPresetService();
        await service.save('Numeric typing fixture', { temperature: 0.91 });
        await service.select('Numeric typing fixture');
    });
    await expect(context).toHaveValue('0.5');
    expect(await page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chatCompletionSettings.temp_openai)).toBe(0.91);
});

test('numeric controls expose native bounds and keyboard stepping', async ({ page }) => {
    await openControls(page);
    for (const [id, min, max, step] of [
        ['openai_max_context', '0.5', null, '0.5'],
        ['openai_max_tokens', '0.1', '128', '0.1'],
    ]) {
        const input = page.locator(`#${id}`);
        await expect(input).toHaveRole('spinbutton');
        await expect(input).toHaveAttribute('min', min);
        if (max !== null) await expect(input).toHaveAttribute('max', max);
        await expect(input).toHaveAttribute('step', step);
    }
    const context = page.locator('#openai_max_context');
    await context.fill('0.5');
    await context.press('ArrowUp');
    await expect(context).toHaveValue('1');
    await context.press('ArrowDown');
    await expect(context).toHaveValue('0.5');
});


test('focused numeric wheel emits once and clears a corrected invalid draft', async ({ page }) => {
    await openControls(page);
    const tokens = page.locator('#openai_max_tokens');
    await tokens.fill('128.1');
    await tokens.blur();
    await expect(tokens).toHaveAttribute('aria-invalid', 'true');
    // A wheel step from the out-of-range draft clamps to the valid maximum.
    await tokens.evaluate(element => {
        window.wheelInputEvents = 0;
        element.addEventListener('input', () => window.wheelInputEvents++);
    });
    await tokens.focus();
    await tokens.hover();
    await page.mouse.wheel(0, 100);
    await expect(tokens).toHaveValue('128');
    await expect(tokens).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#openai_max_tokens-error')).toHaveCount(0);
    await expect.poll(() => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chatCompletionSettings.openai_max_tokens)).toBe(128000);
    expect(await page.evaluate(() => window.wheelInputEvents)).toBe(1);
});

test('invalid numeric draft remains visible and reports an error without changing live value', async ({ page }) => {
    await openControls(page);
    const context = page.locator('#openai_max_context');
    await context.fill('32');
    await context.fill('0.25');
    await context.blur();
    await expect(context).toHaveValue('0.25');
    await expect(context).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator(`#${await context.getAttribute('aria-describedby')}`)).toBeVisible();
    await expect.poll(() => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chatCompletionSettings.openai_max_context)).toBe(32000);
    await context.fill('0.5');
    await expect(context).not.toHaveAttribute('aria-invalid', 'true');
    await context.press('ControlOrMeta+A');
    await context.pressSequentially('-');
    await context.blur();
    await expect(context).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator(`#${await context.getAttribute('aria-describedby')}`)).toBeVisible();
    await expect.poll(() => page.evaluate(async () => (await window.__emberDeskTest.load('st-context')).getContext().chatCompletionSettings.openai_max_context)).toBe(500);
    await page.locator('#update_oai_preset').click();
    await expect(context).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator(`#${await context.getAttribute('aria-describedby')}`)).toBeVisible();
});
