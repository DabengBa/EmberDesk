import { expect, test } from '@jest/globals';
import { readFileSync } from 'node:fs';

const read = relativePath => readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');

test('prompt runtime exposes the installed preset service directly from the native owner', () => {
    const runtime = read('app/compat/workspace-prompt-runtime.ts');
    expect(runtime).toMatch(/import\s*\{[^}]*getOpenAIPresetService[^}]*\}\s*from\s*'\/scripts\/openai\.js'/);
    expect(runtime).toMatch(/export\s*\{\s*getOpenAIPresetService\s*\}/);

    const startup = read('app/compat/workspace-startup-native.ts');
    expect(startup).toContain('installOpenAIPresetService(createPresetService)');
});

test('prompt bridge owner stays a pure ports composer', () => {
    const owner = read('app/lib/generation/prompt-bridges.js');
    expect(owner).toContain('export function createGenerationPromptBridges(ports)');
    expect(owner).not.toMatch(/from\s*['"][^'"]+/);
    expect(owner).not.toContain('getOpenAIPresetService');
});
