import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from '@playwright/test';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT ?? '8000'}`;
const port = new URL(baseURL).port || '80';
const dataRoot = process.env.PLAYWRIGHT_DATA_ROOT ?? '.tmp/playwright-e2e-data';
const configPath = process.env.PLAYWRIGHT_CONFIG_PATH ?? '.tmp/playwright-e2e-config.jsonc';
const storageStatePath = process.env.PLAYWRIGHT_STORAGE_STATE_PATH
    ? path.resolve(repoRoot, process.env.PLAYWRIGHT_STORAGE_STATE_PATH)
    : path.resolve(repoRoot, '.tmp/playwright-storage-state.json');
const testUser = process.env.PLAYWRIGHT_USER ?? 'playwright-e2e';
const testPassword = process.env.PLAYWRIGHT_PASSWORD ?? 'playwright';
const chromeExecutablePath = process.env.PLAYWRIGHT_CHROME_EXECUTABLE || undefined;
const shouldReuseExistingServer = !process.env.CI
    && process.env.PLAYWRIGHT_REUSE_SERVER !== '0';

const configuredWorkers = Number(process.env.PLAYWRIGHT_WORKERS);
const defaultWorkers = Math.max(4, Math.min(8, Math.floor(os.cpus().length / 2)));
const workers = Number.isInteger(configuredWorkers) && configuredWorkers > 0
    ? configuredWorkers
    : defaultWorkers;
const videoMode = process.env.PLAYWRIGHT_VIDEO ?? (process.env.CI ? 'retain-on-failure' : 'off');
const fullyParallel = process.env.PLAYWRIGHT_FULLY_PARALLEL === '1';
const rawRetries = process.env.PLAYWRIGHT_RETRIES;
const configuredRetries = rawRetries !== undefined && rawRetries !== '' ? Number(rawRetries) : NaN;
const retries = Number.isInteger(configuredRetries) && configuredRetries >= 0
    ? configuredRetries
    : (process.env.CI ? 1 : 0);
const webServerCommand = [
    process.env.PLAYWRIGHT_SKIP_REACT_BUILD === '1' ? null : 'pnpm run build:react',
    `node scripts/seed-dev-environment.mjs --data-root "${dataRoot}" --config "${configPath}" --user-handle "${testUser}" --user-password "${testPassword}"`,
    `node server.js --configPath "${configPath}" --port ${port}`,
].filter(Boolean).join(' && ');

process.env.PLAYWRIGHT_BASE_URL = baseURL;
process.env.PLAYWRIGHT_STORAGE_STATE_PATH = storageStatePath;

export default defineConfig({
    testMatch: '*.e2e.js',
    globalSetup: './playwright.global-setup.mjs',
    webServer: {
        command: webServerCommand,
        cwd: repoRoot,
        url: baseURL,
        reuseExistingServer: shouldReuseExistingServer,
        timeout: 120_000,
    },
    use: {
        baseURL,
        storageState: storageStatePath,

        channel: chromeExecutablePath ? undefined : 'chrome',
        launchOptions: chromeExecutablePath ? { executablePath: chromeExecutablePath } : undefined,
        video: videoMode,
        screenshot: 'only-on-failure',
    },
    workers,
    fullyParallel,
    retries,
});
