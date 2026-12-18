import { test as base, expect } from '@playwright/test';
import { spawn, execFile } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const execFileAsync = promisify(execFile);

async function seed(root, profile = 'medium') {
    await execFileAsync(process.execPath, [
        'scripts/seed-dev-environment.mjs',
        '--profile', profile,
        '--data-root', path.join(root, 'data'),
        '--config', path.join(root, 'config.jsonc'),
        '--user-handle', process.env.PLAYWRIGHT_USER ?? 'playwright-e2e',
        '--user-password', process.env.PLAYWRIGHT_PASSWORD ?? 'playwright',
    ], { cwd: repoRoot });
}

async function resolveGoldenSeedConfig(profile = 'medium') {
    const goldenDir = process.env.PLAYWRIGHT_GOLDEN_SEEDS_DIR;
    if (!goldenDir) return null;
    const configPath = path.join(goldenDir, profile, 'config.jsonc');
    const dataPath = path.join(goldenDir, profile, 'data');
    if (!existsSync(configPath) || !existsSync(dataPath)) return null;
    const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
    return { ...config, dataRoot: dataPath };
}

const seeded = base.extend({
    seedProfile: ['medium', { scope: 'worker' }],
    isolatedSeed: [async ({ seedProfile }, use) => {
        const golden = await resolveGoldenSeedConfig(seedProfile);
        if (golden) {
            await use(golden);
            return;
        }
        // Fallback when running outside playwright.config.js globalSetup.
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'emberdesk-seed-'));
        try {
            await seed(root, seedProfile);
            const config = JSON.parse(await fs.readFile(path.join(root, 'config.jsonc'), 'utf8'));
            await use(config);
        } finally {
            await fs.rm(root, { recursive: true, force: true });
        }
    }, { scope: 'worker' }],
});

/**
 * Returns a Playwright `test` instance backed by a dedicated seeded server and
 * isolated SQLite/data root so parallel workers never share canonical settings
 * or character files.
 *
 * @param {{ scope?: 'worker' | 'test', lazy?: boolean }} [options]
 */
export function createIsolatedServerTest({ scope = 'worker', lazy = false } = {}) {
    return seeded.extend({
        isolatedServer: [async ({ isolatedSeed }, use) => {
            const root = await fs.mkdtemp(path.join(os.tmpdir(), 'emberdesk-isolated-e2e-'));
            const data = path.join(root, 'data');
            const config = path.join(root, 'config.jsonc');
            const portServer = net.createServer();
            let child;
            const previousBase = process.env.PLAYWRIGHT_BASE_URL;
            const previousDataRoot = process.env.PLAYWRIGHT_DATA_ROOT;
            try {
                await new Promise((resolve, reject) => {
                    portServer.once('error', reject);
                    portServer.listen(0, '127.0.0.1', resolve);
                });
                const port = portServer.address().port;
                await new Promise((resolve, reject) => portServer.close(error => error ? reject(error) : resolve()));
                const url = `http://127.0.0.1:${port}`;
                const env = { ...process.env, ...(lazy ? { EMBERDESK_PERFORMANCE_LAZYLOADCHARACTERS: 'true' } : {}) };
                if (isolatedSeed) {
                    cpSync(isolatedSeed.dataRoot, data, { recursive: true, preserveTimestamps: true });
                    await fs.writeFile(config, JSON.stringify({ ...isolatedSeed, dataRoot: data }));
                } else {
                    await seed(root);
                }
                const log = await fs.open(path.join(root, 'server.log'), 'w');
                try {
                    child = spawn(process.execPath, ['server.js', '--configPath', config, '--port', String(port)],
                        { cwd: repoRoot, env, stdio: ['ignore', log.fd, log.fd] });
                } finally {
                    await log.close();
                }
                const deadline = Date.now() + 120_000;
                let ready = false;
                while (Date.now() < deadline) {
                    if (child.exitCode !== null || child.signalCode !== null) {
                        throw new Error(`Isolated server exited: ${await fs.readFile(path.join(root, 'server.log'), 'utf8')}`);
                    }
                    try {
                        ready = (await fetch(url)).status < 500;
                    } catch {
                        // Still starting.
                    }
                    if (ready) break;
                    await delay(50);
                }
                if (!ready) {
                    throw new Error(`Isolated server did not start: ${await fs.readFile(path.join(root, 'server.log'), 'utf8')}`);
                }
                process.env.PLAYWRIGHT_BASE_URL = url;
                process.env.PLAYWRIGHT_DATA_ROOT = data;
                await use(url);
            } finally {
                if (previousBase === undefined) delete process.env.PLAYWRIGHT_BASE_URL;
                else process.env.PLAYWRIGHT_BASE_URL = previousBase;
                if (previousDataRoot === undefined) delete process.env.PLAYWRIGHT_DATA_ROOT;
                else process.env.PLAYWRIGHT_DATA_ROOT = previousDataRoot;
                if (child && child.exitCode === null && child.signalCode === null) {
                    const exited = once(child, 'exit');
                    child.kill();
                    await exited;
                }
                await fs.rm(root, { recursive: true, force: true });
            }
        }, { scope, timeout: 120_000 }],
        baseURL: async ({ isolatedServer }, use) => { await use(isolatedServer); },
    });
}

export const isolatedWorkerServerTest = createIsolatedServerTest({ scope: 'worker' });
export { expect };
