import { expect, test } from 'vitest';
import { createPromptTokenUtilities } from '../app/lib/generation/prompt-budget.js';
import { readFileSync } from 'node:fs';

test('core macros read the same prompt budget owner as generation', () => {
    const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    expect(read('app/lib/macros/definitions/core-macros.js')).toMatch(/getMaxPromptTokens[\s\S]*?from '\.\.\/shell-context\.js'/);
    expect(read('app/compat/workspace-prompt-runtime.ts')).toContain('registerMacrosShellContext({ getMaxContextTokens, getMaxPromptTokens, getMaxResponseTokens })');
    expect(read('app/lib/macros/definitions/core-macros.js')).not.toContain('/workspace/runtime.js');

});

test('prompt budgets follow the current provider and validate response overrides', () => {
    const state = { mainApi: 'openai', context: 4096, response: 256 };
    const budget = createPromptTokenUtilities(() => state);
    expect(budget.getMaxPromptTokens()).toBe(3840);
    expect(budget.getMaxPromptTokens(100)).toBe(3996);
    expect(budget.getMaxPromptTokens(NaN)).toBe(3840);
    state.mainApi = 'other';
    state.context = 2048;
    state.response = 128;
    expect(budget.getMaxContextTokens()).toBe(2048);
    expect(budget.getMaxResponseTokens()).toBe(128);
    expect(budget.getMaxPromptTokens(-1)).toBe(1920);
});
