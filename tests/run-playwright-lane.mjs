import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const testsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const playwrightEntry = path.join(
    testsRoot,
    'node_modules',
    '@playwright',
    'test',
    'cli.js',
);
const cliArgs = process.argv.slice(2).filter(arg => arg !== '--');
const shardArgIndex = cliArgs.findIndex(arg => arg === '--shard' || arg.startsWith('--shard='));
const cliShardSpec = shardArgIndex >= 0
    ? (cliArgs[shardArgIndex].includes('=') ? cliArgs[shardArgIndex].split('=')[1] : cliArgs[shardArgIndex + 1])
    : null;
const shardIndexFromEnv = process.env.PLAYWRIGHT_SHARD_INDEX ?? process.env.CI_NODE_INDEX;
const shardTotalFromEnv = process.env.PLAYWRIGHT_SHARD_TOTAL ?? process.env.CI_NODE_TOTAL;
const rawShardSpec = cliShardSpec ?? (shardIndexFromEnv && shardTotalFromEnv ? `${shardIndexFromEnv}/${shardTotalFromEnv}` : null);
const parsedShard = rawShardSpec ? rawShardSpec.split('/').map(value => Number(value)) : [];
const hasValidShard = parsedShard.length === 2
    && Number.isInteger(parsedShard[0])
    && Number.isInteger(parsedShard[1])
    && parsedShard[1] >= 2
    && parsedShard[0] >= 1
    && parsedShard[0] <= parsedShard[1];
const shard = hasValidShard ? String(parsedShard[0]) : (shardIndexFromEnv ?? '0');

// Measured test-second weights for greedy LPT shard balancing (unknown files default to 15s).
const SHARD_FILE_WEIGHTS = {
    'world-info-workbench.e2e.js': 214,
    'history-panels.e2e.js': 164,
    'chat-recovery-drafts.e2e.js': 142,
    'chat-regenerate.e2e.js': 135,
    'character-library-realtime.e2e.js': 129,
    'chat-message-streaming.e2e.js': 120,
    'auxiliary-surfaces.e2e.js': 117,
    'character-text-replace.e2e.js': 115,
    'chat-message-rendering.e2e.js': 106,
    'character-library-selection-races.e2e.js': 96,
    'regex-rule-list.e2e.js': 71,
    'chat-message-list-walkthrough.e2e.js': 70,
    'phase3-virtualization-and-lazy-panels.e2e.js': 66,
    'workspace-shell-panel-navigation.e2e.js': 65,
    'tool-bindings.e2e.js': 59,
    'message-resource-policy.e2e.js': 55,
    'local-dialogs.e2e.js': 53,
    'chat-message-frontend-frames.e2e.js': 48,
    'phase2-multitab-stability.e2e.js': 48,
    'greeting-ux-regression.e2e.js': 44,
    'prompt-inspector.e2e.js': 40,
    'provider-presets.e2e.js': 36,
    'character-library-tags.e2e.js': 35,
    'frontend/MacroEngine.e2e.js': 35,
};
const DEFAULT_SHARD_FILE_WEIGHT = 15;
const FLAGS_WITH_VALUE = new Set([
    '-c', '--config', '-g', '--grep', '--grep-invert', '-j', '--workers',
    '--max-failures', '--output', '--project', '--repeat-each', '--reporter',
    '--retries', '--timeout', '--global-timeout', '--trace', '--tsconfig',
]);

function stripShardArgs(args) {
    const out = [];
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--shard') {
            i += 1;
            continue;
        }
        if (args[i].startsWith('--shard=')) continue;
        out.push(args[i]);
    }
    return out;
}

function hasPositionalArgs(args) {
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (FLAGS_WITH_VALUE.has(arg)) {
            i += 1;
            continue;
        }
        if (!arg.startsWith('-')) return true;
    }
    return false;
}

async function collectE2eFiles(dir, prefix = '') {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'test-results' || entry.name === 'playwright-report') {
            continue;
        }
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            files.push(...await collectE2eFiles(path.join(dir, entry.name), rel));
        } else if (entry.isFile() && entry.name.endsWith('.e2e.js')) {
            files.push(rel);
        }
    }
    return files;
}

function selectBalancedShardFiles(allFiles, shardIndex, shardTotal) {
    const sorted = [...allFiles].sort((a, b) => {
        const weightDiff = (SHARD_FILE_WEIGHTS[b] ?? DEFAULT_SHARD_FILE_WEIGHT) - (SHARD_FILE_WEIGHTS[a] ?? DEFAULT_SHARD_FILE_WEIGHT);
        return weightDiff !== 0 ? weightDiff : a.localeCompare(b);
    });
    const buckets = Array.from({ length: shardTotal }, () => ({ weight: 0, files: [] }));
    for (const file of sorted) {
        let lightest = buckets[0];
        for (let i = 1; i < buckets.length; i++) {
            if (buckets[i].weight < lightest.weight) lightest = buckets[i];
        }
        lightest.files.push(file);
        lightest.weight += SHARD_FILE_WEIGHTS[file] ?? DEFAULT_SHARD_FILE_WEIGHT;
    }
    return buckets[shardIndex - 1].files.sort((a, b) => a.localeCompare(b));
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const argsWithoutShard = stripShardArgs(cliArgs);
let forwardedArgs;
if (hasValidShard && !hasPositionalArgs(argsWithoutShard)) {
    const allFiles = await collectE2eFiles(testsRoot);
    const shardFiles = selectBalancedShardFiles(allFiles, parsedShard[0], parsedShard[1]);
    const testsRootPosix = testsRoot.split(path.sep).join('/');
    forwardedArgs = [...argsWithoutShard, ...shardFiles.map(file => `^${escapeRegExp(`${testsRootPosix}/${file}`)}$`)];
} else if (shardArgIndex < 0 && hasValidShard) {
    forwardedArgs = [`--shard=${parsedShard[0]}/${parsedShard[1]}`, ...cliArgs];
} else {
    forwardedArgs = cliArgs;
}
const budgetMs = 300_000;

async function getAvailablePort() {
    const server = net.createServer();
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    const port = server.address().port;
    await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
    });
    return port;
}

const runRoot = process.env.EMBERDESK_TEST_ROOT
    ? path.resolve(process.env.EMBERDESK_TEST_ROOT, `e2e-shard-${shard}`)
    : await fs.mkdtemp(path.join(os.tmpdir(), `emberdesk-e2e-shard-${shard}-`));
const dataRoot = path.join(runRoot, 'data');
const tempRoot = path.join(runRoot, 'tmp');
const configPath = path.join(runRoot, 'config.jsonc');
const repoRoot = path.resolve(testsRoot, '..');
const compileCacheDir = path.join(repoRoot, '.tmp', 'node-compile-cache');
const goldenSeedsDir = path.join(runRoot, 'golden-seeds');
const storageStatePath = path.join(runRoot, 'storage-state.json');
await fs.mkdir(dataRoot, { recursive: true });
await fs.mkdir(tempRoot, { recursive: true });
await fs.mkdir(compileCacheDir, { recursive: true });
const startedAt = performance.now();

const environment = {
    ...process.env,
    EMBERDESK_TEST_LANE: 'e2e',
    NODE_COMPILE_CACHE: process.env.NODE_COMPILE_CACHE ?? compileCacheDir,
    PLAYWRIGHT_DATA_ROOT: dataRoot,
    PLAYWRIGHT_CONFIG_PATH: configPath,
    PLAYWRIGHT_GOLDEN_SEEDS_DIR: process.env.PLAYWRIGHT_GOLDEN_SEEDS_DIR ?? goldenSeedsDir,
    PLAYWRIGHT_STORAGE_STATE_PATH: process.env.PLAYWRIGHT_STORAGE_STATE_PATH ?? storageStatePath,
    PLAYWRIGHT_PORT: process.env.PLAYWRIGHT_PORT ?? String(await getAvailablePort()),
    PLAYWRIGHT_REUSE_SERVER: process.env.PLAYWRIGHT_REUSE_SERVER ?? '0',
    TMPDIR: tempRoot,
};
const result = spawnSync(
    process.execPath,
    [playwrightEntry, 'test', ...forwardedArgs],
    {
        cwd: testsRoot,
        env: environment,
        stdio: 'inherit',
    },
);

const elapsedMs = Math.round(performance.now() - startedAt);
process.stderr.write(`e2e_shard=${shard}\n`);
process.stderr.write(`e2e_run_root=${runRoot}\n`);
process.stderr.write(`e2e_port=${environment.PLAYWRIGHT_PORT}\n`);
process.stderr.write(`e2e_elapsed_ms=${elapsedMs}\n`);
process.stderr.write(`e2e_budget_ms=${budgetMs}\n`);
if (elapsedMs > budgetMs) {
    process.stderr.write('e2e_budget_status=exceeded\n');
}
process.exitCode = result.status ?? 1;
