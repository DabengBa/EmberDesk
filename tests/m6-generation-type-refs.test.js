import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';

const read = relativePath => readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');

test('generation JSDoc types live in the generation compat owner', () => {
    const owner = read('app/lib/generation/facade.js');
    for (const typedef of ['JsonSchema', 'GenerateOptions', 'GenerateQuietPromptParams', 'GenerateRawParams', 'ParsedImage']) {
        expect(owner).toContain('@typedef');
        expect(owner).toContain(typedef);
    }
});

test('native script TYPE references do not reach back into the composition root', () => {
    for (const file of ['app/lib/generation/openai/openai.js', 'app/lib/generation/custom-request.js']) {
        const source = read(file);
        expect(source).not.toContain('import(\'../script.js\').JsonSchema');
        expect(source).not.toContain('import(\'../script.js\').AdditionalRequestOptions');
    }
    const owner = new URL('../app/lib/generation/facade.js', import.meta.url);
    for (const [file, type] of [['app/lib/generation/openai/openai-request.js', 'AdditionalRequestOptions'], ['app/lib/generation/custom-request.js', 'JsonSchema']]) {
        const refs = [...read(file).matchAll(new RegExp(`import\\('([^']+)'\\)\\.${type}\\b`, 'g'))];
        expect(refs.length).toBeGreaterThan(0);
        for (const [, ref] of refs) {
            expect(new URL(ref, new URL(`../${file}`, import.meta.url)).href).toBe(owner.href);
        }
    }
});
