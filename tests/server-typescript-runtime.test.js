import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, vi, test } from 'vitest';
import { loadTsModule } from './helpers/load-ts-module.mjs';

const fixture = name => new URL(`./fixtures/server-typescript/${name}`, import.meta.url);

function runNode(source, name) {
    return spawnSync(process.execPath, ['--input-type=module', '--eval', source, fixture(name).href], { encoding: 'utf8' });
}

test('Node runs the mixed static and dynamic module graph natively', () => {
    const result = runNode('const { readGraph } = await import(process.argv[1]); console.log(await readGraph());', 'entry.js');
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('js:static-ts:dynamic-static-ts');
});

test('Vitest runs the same mixed static and dynamic module graph', async () => {
    const { readGraph } = await import('./fixtures/server-typescript/entry.js');
    await expect(readGraph()).resolves.toBe('js:static-ts:dynamic-static-ts');
});

test('Vitest ESM mocks target the original TypeScript module identity', async () => {
    vi.doMock('./fixtures/server-typescript/mock-dependency.ts', () => ({ dependency: () => 'mocked' }));
    const { readDependency } = await import('./fixtures/server-typescript/mock-entry.ts');
    expect(readDependency()).toBe('mocked');
});

test('Node and Vitest errors retain the original TypeScript path and line', async () => {
    const node = runNode('const { fail } = await import(process.argv[1]); fail();', 'throws.ts');
    expect(node.status).not.toBe(0);
    expect(node.stderr).toContain(`${fileURLToPath(fixture('throws.ts'))}:2:`);

    const { fail } = await import('./fixtures/server-typescript/throws.ts');
    try {
        fail();
        throw new Error('fixture did not throw');
    } catch (error) {
        expect(error.message).toBe('typed fixture failure');
        expect(error.stack).toContain(`${fileURLToPath(fixture('throws.ts'))}:2:`);
    }
});

test.each([
    ['unsupported.ts', /ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX/],
    ['invalid-extension.ts', /ERR_MODULE_NOT_FOUND/],
    ['invalid-alias.ts', /ERR_MODULE_NOT_FOUND/],
])(
    'Node rejects %s rather than silently transforming or rewriting it', (name, nodeError) => {
        const node = runNode('await import(process.argv[1]);', name);
        expect(node.status).not.toBe(0);
        expect(node.stderr).toMatch(nodeError);
    },
);

test('Vitest rejects broken server import invalid-extension.ts', async () => {
    await expect(import('./fixtures/server-typescript/invalid-extension.ts')).rejects.toThrow(/Cannot find module|Failed to load url/i);
});

test('Node rejects extensionless server imports even though Vitest resolves them', async () => {
    const node = runNode('await import(process.argv[1]);', 'extensionless.ts');
    expect(node.status).not.toBe(0);
    expect(node.stderr).toContain('ERR_MODULE_NOT_FOUND');
    const { value } = await import('./fixtures/server-typescript/extensionless.ts');
    expect(value).toBe('static-ts');
});

test('the existing frontend helper retains alias, extensionless and mixed graph support', async () => {
    const { frontendGraph } = await loadTsModule('tests/fixtures/server-typescript/frontend-graph.ts');
    expect(frontendGraph()).toBe('js:1.0 KiB');
});
