import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin/vite';
import { playwright } from '@vitest/browser-playwright';

const testsRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testsRoot, '..');

export default defineConfig({
    root: testsRoot,
    plugins: [react(), stylex()],
    optimizeDeps: {
        include: ['@tanstack/react-query', '@tanstack/react-form', 'zod'],
    },
    server: {
        fs: {
            allow: [repoRoot],
        },
    },
    resolve: {
        alias: [
            { find: /^@\/(.*)$/, replacement: `${path.resolve(repoRoot, 'app')}/$1` },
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
