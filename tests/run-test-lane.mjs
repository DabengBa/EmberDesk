import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
    classifyTestSource,
    discoverTestFiles,
} from '../scripts/test-inventory.mjs';

const testsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const repoRoot = path.resolve(testsRoot, '..');
const vitestEntry = path.join(testsRoot, 'node_modules', 'vitest', 'vitest.mjs');
const lane = process.argv[2] ?? 'unit';
const requestedArgs = process.argv.slice(3).filter(argument => argument !== '--');
const knownLayers = new Set(['unit', 'component', 'integration', 'all']);
const laneBudgets = {
    unit: 10_000,
    component: 15_000,
    integration: 30_000,
    all: 120_000,
};

if (!knownLayers.has(lane)) {
    throw new Error(`Unknown test lane: ${lane}`);
}

const files = await discoverTestFiles(testsRoot);
const isTestFileArg = argument => /\.(?:test|e2e)\.(?:js|jsx|mjs|ts|tsx)$/.test(argument);
const requestedFiles = requestedArgs
    .filter(isTestFileArg)
    .map(argument => argument.replaceAll('\\', '/').replace(/^\.?\//, ''));
const vitestOptions = requestedArgs
    .filter(argument => !isTestFileArg(argument))
    .map(argument => (argument === '--runInBand' ? '--no-file-parallelism' : argument));

const selectedFiles = requestedFiles.length > 0
    ? files.filter(file => requestedFiles.some(requested => (
        file.relativePath === requested
        || file.relativePath.endsWith(`/${requested}`)
        || path.basename(file.relativePath) === path.basename(requested)
    )))
    : files.filter(file => {
        const classified = classifyTestSource(file);
        if (lane === 'all') {
            return classified.runner === 'vitest' && classified.layer !== 'component';
        }
        return classified.layer === lane;
    });

if (requestedFiles.length > 0 && selectedFiles.length !== requestedFiles.length) {
    const selectedNames = new Set(selectedFiles.map(file => path.basename(file.relativePath)));
    const missing = requestedFiles.filter(file => !selectedNames.has(path.basename(file)));
    throw new Error(`Requested test files were not found: ${missing.join(', ')}`);
}

const runRoot = process.env.EMBERDESK_TEST_ROOT
    ? path.resolve(process.env.EMBERDESK_TEST_ROOT, lane)
    : await fs.mkdtemp(path.join(os.tmpdir(), `emberdesk-test-${lane}-`));
const dataRoot = path.join(runRoot, 'data');
const tempRoot = path.join(runRoot, 'tmp');
await fs.mkdir(dataRoot, { recursive: true });
await fs.mkdir(tempRoot, { recursive: true });
const startedAt = performance.now();

const environment = {
    ...process.env,
    EMBERDESK_TEST_LANE: lane,
    DATA_DIR: dataRoot,
    DATA_ROOT: dataRoot,
    TMPDIR: tempRoot,
};

function runVitestLane(configPath, targetFiles, extraOptions = []) {
    if (targetFiles.length === 0) {
        return 0;
    }
    const vitestArgs = [
        vitestEntry,
        'run',
        '--config',
        configPath,
        ...extraOptions,
        ...targetFiles.map(file => path.join(repoRoot, file.relativePath)),
    ];
    const result = spawnSync(process.execPath, vitestArgs, {
        cwd: testsRoot,
        env: environment,
        stdio: 'inherit',
    });
    return result.status ?? 1;
}

const isBrowserComponentFile = file => /\.component\.test\.(?:js|jsx|mjs|ts|tsx)$/.test(file.relativePath)
    || /^import\s+[^\n;]*\sfrom\s+['"]vitest\/browser['"]/m.test(file.source);

const nodeFiles = selectedFiles.filter(file => !isBrowserComponentFile(file));
const browserComponentFiles = selectedFiles.filter(isBrowserComponentFile);

let status = 0;
if (nodeFiles.length > 0) {
    status = runVitestLane(
        path.join(testsRoot, 'vitest.config.mjs'),
        nodeFiles,
        vitestOptions,
    );
}
if (status === 0 && browserComponentFiles.length > 0) {
    status = runVitestLane(
        path.join(testsRoot, 'vitest.component.config.mjs'),
        browserComponentFiles,
        vitestOptions,
    );
}
if (status === 0 && lane === 'all' && requestedFiles.length === 0) {
    const extraBrowserFiles = files.filter(file => (
        classifyTestSource(file).layer === 'component'
        && isBrowserComponentFile(file)
        && !browserComponentFiles.includes(file)
    ));
    if (extraBrowserFiles.length > 0) {
        status = runVitestLane(
            path.join(testsRoot, 'vitest.component.config.mjs'),
            extraBrowserFiles,
            vitestOptions,
        );
    }
}

const elapsedMs = Math.round(performance.now() - startedAt);
process.stderr.write(`test_lane=${lane}\n`);
process.stderr.write(`test_run_root=${runRoot}\n`);
process.stderr.write(`test_files=${selectedFiles.length}\n`);
process.stderr.write(`test_elapsed_ms=${elapsedMs}\n`);
process.stderr.write(`test_budget_ms=${laneBudgets[lane]}\n`);
if (elapsedMs > laneBudgets[lane]) {
    process.stderr.write('test_budget_status=exceeded\n');
}
process.exitCode = status;
