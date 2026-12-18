import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { workspaceEntries } from '../vite.config.ts';

const testsRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testsRoot, '..');

const workspaceAliases = Object.entries(workspaceEntries).map(([name, source]) => ({
    find: `/react/login/${name}.js`,
    replacement: path.resolve(repoRoot, `.${source}`),
}));

export default defineConfig({
    root: testsRoot,
    resolve: {
        alias: [
            {
                find: '/react/login/workspace/chat-media-presentation.js',
                replacement: path.resolve(testsRoot, 'helpers/compiled-chat-media-presentation.mjs'),
            },
            ...workspaceAliases,
            { find: /^@\/(.*)$/, replacement: `${path.resolve(repoRoot, 'app')}/$1` },
            { find: /^@sillytavern\/(.*)$/, replacement: `${path.resolve(repoRoot, 'public/scripts')}/$1` },
            { find: '/lib.js', replacement: path.resolve(repoRoot, 'public/lib.js') },
            { find: /^\/scripts\/(.*)$/, replacement: `${path.resolve(repoRoot, 'public/scripts')}/$1` },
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
