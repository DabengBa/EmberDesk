/* global fetch */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

import { captureBrowserProfile, round } from './startup-performance-runner-browser.mjs';

import { applyCanonicalPragmas } from '../src/canonical-sqlite.ts';
import { runCanonicalMigrations } from '../src/canonical-sqlite-migrations.ts';
import { DEFAULT_USER } from '../src/constants.ts';
import { upsertCanonicalSettingsDocument } from '../src/endpoints/settings-store.ts';
import { summarizeStartupPerformance } from '../src/performance-report.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const outputRoot = path.join(repoRoot, 'artifacts', 'startup-performance');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = path.join(outputRoot, timestamp);
const dataRoot = path.join(runDir, 'data');
const configPath = path.join(runDir, 'config.jsonc');
const serverProfilePath = path.join(runDir, 'server-startup-profile.json');
const reportPath = path.join(runDir, 'report.json');
const markdownPath = path.join(runDir, 'report.md');
const screenshotPath = path.join(runDir, 'page.png');
const port = Number(process.env.EMBERDESK_PERF_PORT ?? 8123);
const cliOptions = parseCliOptions(process.argv.slice(2));
const targetUrlOverride = cliOptions.url ?? process.env.EMBERDESK_PERF_URL ?? '';
const useExistingServer = typeof targetUrlOverride === 'string' && targetUrlOverride.length > 0;
const url = normalizeTargetUrl(useExistingServer ? targetUrlOverride : `http://127.0.0.1:${port}/`);

await fs.promises.mkdir(runDir, { recursive: true });

if (!useExistingServer) {
    await fs.promises.mkdir(dataRoot, { recursive: true });
    await writeConfig(configPath);
    await seedSettings(dataRoot);
}

const server = useExistingServer ? null : startServer({
    configPath,
    dataRoot,
    serverProfilePath,
    port,
});

try {
    const serverReady = useExistingServer ? null : await waitForServerReady(server, url);
    const browserResult = await captureBrowserProfile(url, screenshotPath);
    const serverProfile = useExistingServer ? null : readJsonIfExists(serverProfilePath);
    const serverListeningMs = useExistingServer
        ? null
        : (getServerListeningMs(serverProfile) ?? round(serverReady?.serverAcceptedAtMs));

    const timings = {
        serverReadyMs: serverListeningMs,
        navigationToLoadMs: browserResult.timings.loadEventEndMs,
        navigationToDomContentLoadedMs: browserResult.timings.domContentLoadedMs,
        navigationToAppReadyMs: browserResult.timings.appReadyMs,
        serverAcceptedAtMs: round(serverReady?.serverAcceptedAtMs),
    };

    const report = {
        generatedAt: new Date().toISOString(),
        mode: useExistingServer ? 'existing_server_browser_only' : 'spawn_local_server',
        url,
        paths: {
            runDir,
            configPath: useExistingServer ? null : configPath,
            dataRoot: useExistingServer ? null : dataRoot,
            screenshotPath,
            serverProfilePath: useExistingServer ? null : serverProfilePath,
        },
        timings,
        navigation: browserResult.navigation,
        resources: browserResult.resources,
        longTasks: browserResult.longTasks,
        appStages: browserResult.appStages,
        appMarks: browserResult.appMarks,
        serverStartup: serverProfile,
        consoleMessages: browserResult.consoleMessages,
        pageErrors: browserResult.pageErrors,
    };

    report.summary = summarizeStartupPerformance(report);

    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    fs.writeFileSync(markdownPath, renderMarkdownReport(report), 'utf8');

    process.stdout.write(`${markdownPath}\n`);
} finally {
    await stopServer(server);
}

async function writeConfig(targetPath) {
    const config = {
        dataRoot,
        listen: false,
        port,
        browserLaunch: { enabled: false },
        whitelistMode: false,
        enableUserAccounts: false,
        extensions: { enabled: true, autoUpdate: false },
        skipContentCheck: false,
        logging: { minLogLevel: 0 },
    };

    fs.writeFileSync(targetPath, `${JSON.stringify(config, null, 4)}\n`, 'utf8');
}

async function seedSettings(targetDataRoot) {
    const sourcePath = path.join(repoRoot, 'default', 'templates', 'settings-defaults.json');
    const dbPath = path.join(targetDataRoot, DEFAULT_USER.handle, 'storage', 'emberdesk.sqlite');

    const settings = JSON.parse(await fs.promises.readFile(sourcePath, 'utf8'));

    await fs.promises.mkdir(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    try {
        applyCanonicalPragmas(db);
        runCanonicalMigrations(db);
        upsertCanonicalSettingsDocument(db, {
            userId: DEFAULT_USER.handle,
            payload: settings,
            expectedRevision: 0,
        });
    } finally {
        db.close();
    }
}

function parseCliOptions(args) {
    const options = {};

    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === '--url') {
            options.url = args[index + 1] ?? '';
            index++;
        }
    }

    return options;
}

function normalizeTargetUrl(targetUrl) {
    const parsedUrl = new URL(targetUrl);
    if (!parsedUrl.pathname) {
        parsedUrl.pathname = '/';
    }
    return parsedUrl.toString();
}

function startServer({ configPath, dataRoot, serverProfilePath, port }) {
    const env = {
        ...process.env,
        EMBERDESK_STARTUP_PROFILE: serverProfilePath,
    };

    return spawn(process.execPath, [
        'server.js',
        '--configPath', configPath,
        '--dataRoot', dataRoot,
        '--port', String(port),
        '--browserLaunchEnabled', 'false',
        '--listen', 'false',
    ], {
        cwd: repoRoot,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
}

async function waitForServerReady(server, targetUrl) {
    const startedAt = performance.now();
    let stdout = '';
    let stderr = '';

    server.stdout.setEncoding('utf8');
    server.stderr.setEncoding('utf8');
    server.stdout.on('data', chunk => {
        stdout += chunk;
    });
    server.stderr.on('data', chunk => {
        stderr += chunk;
    });

    while (performance.now() - startedAt < 120000) {
        if (server.exitCode !== null) {
            throw new Error(`Server exited early.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
        }

        try {
            const response = await fetch(targetUrl, { method: 'GET' });
            if (response.ok) {
                return {
                    stdout,
                    stderr,
                    serverAcceptedAtMs: performance.now() - startedAt,
                };
            }
        } catch {
            // Retry until timeout.
        }

        await delay(250);
    }

    throw new Error(`Timed out waiting for server.\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`);
}

async function stopServer(server) {
    if (!server || server.exitCode !== null) {
        return;
    }

    if (os.platform() === 'win32') {
        server.kill();
    } else {
        server.kill('SIGTERM');
    }

    const exitedCleanly = await new Promise(resolve => {
        server.once('exit', resolve);
        setTimeout(() => resolve(false), 5000);
    });

    if (exitedCleanly !== false || server.exitCode !== null) {
        return;
    }

    server.kill('SIGKILL');
    await new Promise(resolve => {
        server.once('exit', resolve);
        setTimeout(resolve, 2000);
    });
}

function readJsonIfExists(targetPath) {
    if (!fs.existsSync(targetPath)) {
        return null;
    }

    return JSON.parse(fs.readFileSync(targetPath, 'utf8'));
}

function renderMarkdownReport(report) {
    const summary = report.summary;
    const topResources = summary.resources.topResources.slice(0, 5)
        .map(resource => `- ${resource.type || 'other'} ${resource.transferKb} KB ${resource.name}`)
        .join('\n');
    const stageRows = summary.stageBreakdown
        .map(stage => `- ${stage.name}: ${stage.durationMs ?? 'n/a'} ms`)
        .join('\n');
    const causes = summary.likelyCauses.map(cause => `- ${cause}`).join('\n');

    return [
        '# Startup Performance Report',
        '',
        `- URL: ${report.url}`,
        `- Output JSON: ${reportPath}`,
        `- Screenshot: ${screenshotPath}`,
        '',
        '## Totals',
        '',
        `- Server ready: ${summary.totals.serverReadyMs ?? 'n/a'} ms`,
        `- Navigation to load: ${summary.totals.navigationToLoadMs ?? 'n/a'} ms`,
        `- Navigation to APP_READY: ${summary.totals.navigationToAppReadyMs ?? 'n/a'} ms`,
        `- Post-load app init: ${summary.totals.appInitAfterLoadMs ?? 'n/a'} ms`,
        `- Total transfer: ${summary.totals.totalTransferKb ?? 'n/a'} KB`,
        `- Script transfer: ${summary.totals.scriptTransferKb ?? 'n/a'} KB`,
        `- CSS transfer: ${summary.totals.styleTransferKb ?? 'n/a'} KB`,
        `- Long-task blocking: ${summary.totals.totalBlockingTimeMs ?? 'n/a'} ms`,
        '',
        '## Dominant Bucket',
        '',
        summary.dominantBucket
            ? `- ${summary.dominantBucket.bucket}: ${summary.dominantBucket.durationMs} ms`
            : '- none',
        summary.dominantBucket
            ? `- Reason: ${summary.dominantBucket.reason}`
            : '',
        '',
        '## Top Resources',
        '',
        topResources || '- none',
        '',
        '## App Stages',
        '',
        stageRows || '- none',
        '',
        '## Likely Causes',
        '',
        causes || '- none',
        '',
    ].filter(Boolean).join('\n');
}

function getServerListeningMs(serverProfile) {
    const listeningEvent = Array.isArray(serverProfile?.events)
        ? serverProfile.events.find(event => event?.name === 'server:listening')
        : null;

    return round(listeningEvent?.timeMs ?? null);
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
