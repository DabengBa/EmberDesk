import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin/vite';
import { playwright } from '@vitest/browser-playwright';
import { workspaceEntries } from '../vite.config.ts';

const testsRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testsRoot, '..');

const workspaceAliases = Object.entries(workspaceEntries).map(([name, source]) => ({
    find: `/react/login/${name}.js`,
    replacement: path.resolve(repoRoot, `.${source}`),
}));

export default defineConfig({
    root: testsRoot,
    plugins: [react(), stylex()],
    server: {
        fs: {
            allow: [repoRoot],
        },
    },
    resolve: {
        alias: [
            ...workspaceAliases,
            { find: /^@\/(.*)$/, replacement: `${path.resolve(repoRoot, 'app')}/$1` },
            { find: /^@sillytavern\/(.*)$/, replacement: `${path.resolve(repoRoot, 'public/scripts')}/$1` },
            { find: '/lib.js', replacement: path.resolve(repoRoot, 'public/lib.js') },
            { find: /^\/scripts\/(.*)$/, replacement: `${path.resolve(repoRoot, 'public/scripts')}/$1` },
        ],
    },
    test: {
        globals: true,
        include: ['**/*.component.test.{js,jsx,ts,tsx}'],
        exclude: ['**/node_modules/**', '**/test-results/**'],
        passWithNoTests: true,
        browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
            viewport: { width: 1280, height: 720 },
        },
    },
});
