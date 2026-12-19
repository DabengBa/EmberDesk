import { expect, test } from '@playwright/test';
import { testSetup } from './frontend/frontent-test-utils.js';

test('bootstrap installs the synchronous domain before settings and preset pipeline repair', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await testSetup.awaitST({ page });
    await expect(page.locator('html')).toHaveAttribute('data-reply-pipeline-init', 'true', { timeout: 15_000 });
    const result = await page.evaluate(async () => {
        const { getContext } = await window.__emberDeskTest.load('st-context');
        const context = getContext();
        const { eventSource, event_types } = await window.__emberDeskTest.load('foundation');
        const { getToolBindings, syncPipelineToolBindings } = await window.__emberDeskTest.load('generation-runtime');
        context.chatCompletionSettings.reply_pipeline = { enabled: true, steps: [{ tool: 'boot_order_probe' }], final: 'boot_order_probe' };
        context.featureSettings.tool_bindings = [];
        await eventSource.emit(event_types.SETTINGS_LOADED);
        const settingsNames = getToolBindings().map(binding => binding.name);
        context.featureSettings.tool_bindings = [];
        await eventSource.emit(event_types.OAI_PRESET_CHANGED_AFTER);
        const presetNames = getToolBindings().map(binding => binding.name);
        const returned = syncPipelineToolBindings(['boot_order_probe']);
        return { settingsNames, presetNames, synchronous: returned === undefined,
            registered: context.ToolManager.tools.some(tool => tool.toFunctionOpenAI().function.name === 'boot_order_probe') };
    });
    expect(errors.filter(error => error.includes('Tool bindings service factory'))).toEqual([]);
    expect(result.settingsNames).toContain('boot_order_probe');
    expect(result.presetNames).toContain('boot_order_probe');
    expect(result.registered).toBe(true);
    expect(result.synchronous).toBe(true);
});
