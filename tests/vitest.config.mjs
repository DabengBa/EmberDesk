import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const testsRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testsRoot, '..');

export default defineConfig({
    root: testsRoot,
    resolve: {
        alias: [
            {
                find: '../media-presentation.ts',
                replacement: path.resolve(testsRoot, 'helpers/compiled-chat-media-presentation.mjs'),
            },
            { find: /^@\/(.*)$/, replacement: `${path.resolve(repoRoot, 'app')}/$1` },
        ],
    },
    test: {
        environment: 'node',
        globals: true,
        include: ['**/*.test.js'],
        exclude: ['**/node_modules/**', '**/test-results/**', '**/*.component.test.*'],
        passWithNoTests: true,
        testTimeout: 15_000,
        hookTimeout: 15_000,
    },
});
