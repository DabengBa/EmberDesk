import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';

const read = relativePath => readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');

test('prompt runtime exposes the installed preset service directly from the native owner', () => {
    const runtime = read('app/lib/generation/prompt-runtime.js');
    expect(runtime).toMatch(/import\s*\{[^}]*getOpenAIPresetService[^}]*\}\s*from\s*'\.\/openai\/openai\.js'/);
    expect(runtime).toMatch(/export\s*\{\s*getOpenAIPresetService\s*\}/);

    const startup = read('app/lib/workspace-startup-orchestrator.ts');
    expect(startup).toContain('installOpenAIPresetService(createPresetService)');
});

test('prompt bridge owner stays a pure ports composer', () => {
    const owner = read('app/lib/generation/facade.js');
    expect(owner).toContain('export function createGenerationPromptBridges(ports)');
    expect(owner).not.toContain('/scripts/');
    expect(owner).not.toContain('getOpenAIPresetService');
});
