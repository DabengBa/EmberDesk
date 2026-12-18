import { test, expect } from '@playwright/test';

import { testSetup } from './frontend/frontent-test-utils.js';
import { workspaceModuleUrls } from './helpers/workspace-module-urls.js';

const workspacePanelEntry = '**/react/login/assets/workspace-panels-entry-*.js';
const generationAttemptEntry = '**/react/login/workspace/generation-attempt.js';

test('synchronous stop is available while SPA panel preparation is waiting for its entry', async ({ page }) => {
    await testSetup.awaitST({ page });

    let releaseBundle;
    const bundleReleased = new Promise(resolve => { releaseBundle = resolve; });
    let bundleRequested;
    const bundleStarted = new Promise(resolve => { bundleRequested = resolve; });
    await page.route(workspacePanelEntry, async route => {
        bundleRequested();
        await bundleReleased;
        await route.continue();
    }, { times: 1 });

    try {
        await page.reload({ waitUntil: 'commit' });
        await bundleStarted;
        await expect(page.locator('#workspace-startup').getByRole('status')).toBeVisible();
        const result = await page.evaluate(async urls => {
            // Exercise the native runtime independently, keeping its normal module-graph entry order.
            await import('/react/login/workspace/foundation.js');
            const runtime = await import(urls.generationRuntime);
            const state = await import(urls.generation);
            const characterLifecycle = await import(urls.characterLifecyclePorts);
            characterLifecycle.installCharacterLifecycle();
            runtime.installGenerationContext();
            runtime.installGenerationFacade();
            const context = await import('/scripts/generation-shell-context.js');
            const extension = await import('/scripts/st-context.js');
            const commands = await import('/scripts/chat-generation-command-service.js');
            const lifecycle = await import('/scripts/chat-generation-lifecycle.js');
            const recovery = await import('/scripts/chat-generation-auto-recovery.js');
            const typedPolicies = commands.createGenerationCommandPlan === state.createGenerationCommandPlan
                && lifecycle.getGenerationFailureDecision === state.getGenerationFailureDecision
                && recovery.isRecoverableGenerationFailure === state.isRecoverableGenerationFailure
                && commands.createGenerationCommandPlan({ kind: 'submitComposer', mainApi: 'openai' }, { fallbackReady: true }).attempts.length === 3;
            const marker = { isStopped: false };
            context.getGenerationShellContext().state.streamingProcessor = marker;
            const shared = state.streamingProcessor === marker
                && extension.getContext().streamingProcessor === marker;
            context.getGenerationShellContext().state.streamingProcessor = null;
            const controller = new AbortController();
            runtime.setExternalAbortController(controller);
            const stopped = state.stopGeneration();
            return { stopped, aborted: controller.signal.aborted, shared, typedPolicies };
        }, workspaceModuleUrls);
        expect(result).toEqual({ stopped: true, aborted: true, shared: true, typedPolicies: true });
    } finally {
        releaseBundle();

    }

    await page.reload();
    await testSetup.awaitST({ page });
    const singleton = await page.evaluate(async () => {
        const context = await import('/scripts/generation-shell-context.js');
        await context.getGenerationShellContext().ensureGenerationRuntime();
        const first = context.getGenerationLifecycleService();
        await context.getGenerationShellContext().ensureGenerationRuntime();
        return first === context.getGenerationLifecycleService();
    });
    expect(singleton).toBe(true);
});

test('generation runtime remains usable independently when SPA panel preparation fails', async ({ page }) => {
    await testSetup.awaitST({ page });
    await page.route(workspacePanelEntry, route => route.abort());
    let attemptRequests = 0;
    await page.route(generationAttemptEntry, route => {
        attemptRequests++;
        return route.continue();
    });
    await page.reload({ waitUntil: 'commit' });
    await expect(page.locator('#workspace-startup').getByRole('alert')).toBeVisible();
    await page.evaluate(async urls => {
        await import('/react/login/workspace/foundation.js');
        await import(urls.generation);
    }, workspaceModuleUrls);
    expect(attemptRequests).toBe(0);
    const result = await page.evaluate(async urls => {
        await import('/react/login/workspace/foundation.js');
        const runtime = await import(urls.generationRuntime);
        const context = await import('/scripts/generation-shell-context.js');
        const state = await import(urls.generation);
        runtime.installGenerationContext();
        runtime.installGenerationFacade();
        await context.getGenerationShellContext().ensureGenerationRuntime();
        const service = context.getGenerationLifecycleService();
        const controller = new AbortController();
        runtime.setExternalAbortController(controller);
        const signalMatches = state.abortController === controller;
        const completed = await service.run({ foreground: true, execute: async lease => lease.owns() });
        const stopped = state.stopGeneration();
        return { signalMatches, completed, stopped, aborted: controller.signal.aborted };
    }, workspaceModuleUrls);
    expect(result).toEqual({ signalMatches: true, completed: true, stopped: true, aborted: true });
    expect(attemptRequests).toBe(1);
});

test('request-scoped prompt injection resolves outlet macros without changing the shared map', async ({ page }) => {
    await testSetup.awaitST({ page });
    const result = await page.evaluate(async urls => {
        const state = await import(urls.generation);
        const prompt = await import(urls.prompt);
        const { inject_ids } = await import('/react/login/workspace/foundation.js');
        const key = inject_ids.CUSTOM_WI_OUTLET('attempt43');
        const previous = state.extension_prompts[key];
        state.extension_prompts[key] = { value: 'global outlet' };
        const local = {
            [key]: { value: 'preview outlet' },
            preview: { value: '{{outlet::attempt43}}', position: prompt.extension_prompt_types.IN_CHAT, depth: 0, role: prompt.extension_prompt_roles.SYSTEM },
        };
        try {
            const options = { promptMap: local };
            return {
                scopedMacro: prompt.substituteParams('{{outlet::attempt43}}', options),
                globalMacro: prompt.substituteParams('{{outlet::attempt43}}'),
                injection: await prompt.getExtensionPrompt(prompt.extension_prompt_types.IN_CHAT, 0, '\n', prompt.extension_prompt_roles.SYSTEM, false, local),
                globalValue: state.extension_prompts[key].value,
            };
        } finally {
            if (previous === undefined) delete state.extension_prompts[key];
            else state.extension_prompts[key] = previous;
        }
    }, workspaceModuleUrls);
    expect(result).toEqual({ scopedMacro: 'preview outlet', globalMacro: 'global outlet', injection: 'preview outlet', globalValue: 'global outlet' });
});
