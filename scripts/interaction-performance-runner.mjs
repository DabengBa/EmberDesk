import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { captureScenarioMeasurements } from './interaction-performance-runner-capture.mjs';

import { DEFAULT_USER } from '../src/constants.ts';
import {
    buildDerivedCacheObservabilitySummary,
    buildVariantComparison,
    renderDerivedCacheObservabilityMarkdown,
    summarizeScenarioPayload,
} from '../src/interaction-performance-report.ts';

import { parseCliOptions, resolveScenarios } from './interaction-performance-runner-options.mjs';
import { seedBaselineDataset, chooseTargetAvatar, startServer, waitForServerReady, stopServer, cloneDirectory } from './interaction-performance-runner-environment.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const outputRoot = path.join(repoRoot, 'artifacts', 'interaction-perf');
const defaultPort = Number(process.env.EMBERDESK_PERF_PORT ?? 8133);
const cliOptions = parseCliOptions(process.argv.slice(2));
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const runDir = path.join(outputRoot, timestamp);
const baselineRoot = path.join(runDir, 'baseline');
const reportPath = path.join(runDir, 'report.json');
const markdownPath = path.join(runDir, 'report.md');
const samplesPath = path.join(runDir, 'samples.json');
const configSnapshotPath = path.join(runDir, 'config.json');
const screenshotRoot = path.join(runDir, 'screenshots');
const profile = cliOptions.profile ?? 'medium';
const scenarioSelection = cliOptions.scenario ?? 'suite';
const measuredRepeats = cliOptions.repeats ?? 4;
const pairCount = cliOptions.pairs ?? 3;
const variantSelection = cliOptions.variant ?? 'sqlite_on_only';
if (variantSelection !== 'sqlite_on_only') {
    throw new Error('Only sqlite_on_only is supported: the legacy index on/off backend has been retired.');
}
const scenarios = resolveScenarios(scenarioSelection);
const datasetProfiles = {
    small: { characters: 12, chatFilesPerCharacter: 2, chatMessagesPerFile: 8, mainChatMessagesPerFile: 50 },
    medium: { characters: 60, chatFilesPerCharacter: 4, chatMessagesPerFile: 24, mainChatMessagesPerFile: 500 },
    large: { characters: 180, chatFilesPerCharacter: 6, chatMessagesPerFile: 40, mainChatMessagesPerFile: 5000 },
};
const datasetProfile = datasetProfiles[profile];
const defaultAvatarBuffer = fs.readFileSync(new URL('../public/img/ai4.png', import.meta.url));

if (cliOptions.listScenarios) {
    process.stdout.write(`${JSON.stringify({
        defaultSelection: 'suite',
        variantSelection,
        scenarioGroups: {
            characterRoute: [
                'characters_all_first_build',
                'characters_all_warm_repeat',
                'characters_get_warm_repeat',
                'characters_all_after_chat_dirty',
                'character_delete_refresh_ui',
            ],
            characterLibrary: [
                'character_library_first_interactive',
                'character_library_filter_response',
                'character_library_pagination_scroll',
            ],
            mainChat: [
                'main_chat_warm_open_first_readable',
                'main_chat_send_local_echo',
                'main_chat_stream_first_token',
                'main_chat_stream_stop_to_usable',
                'main_chat_long_load_more',
            ],
        },
        selectedScenarios: scenarios,
    }, null, 2)}\n`);
    process.exit(0);
}

if (!datasetProfile) {
    throw new Error(`Unknown dataset profile: ${profile}`);
}

await fs.promises.mkdir(runDir, { recursive: true });
await fs.promises.mkdir(screenshotRoot, { recursive: true });
await fs.promises.mkdir(baselineRoot, { recursive: true });

await seedBaselineDataset({
    baselineRoot,
    datasetProfile,
    defaultAvatarBuffer,
    defaultPort,
});

const runConfig = {
    generatedAt: new Date().toISOString(),
    profile,
    datasetProfile,
    scenarioSelection,
    variantSelection,
    scenarios,
    measuredRepeats,
    pairCount,
    output: {
        runDir,
        baselineRoot,
        reportPath,
        markdownPath,
        samplesPath,
        configSnapshotPath,
        screenshotRoot,
    },
};

fs.writeFileSync(configSnapshotPath, JSON.stringify(runConfig, null, 2), 'utf8');

const scenarioResults = [];
const rawSamples = [];

for (const scenarioName of scenarios) {
    const scenarioResult = await runScenarioPairs({
        runDir,
        baselineRoot,
        scenarioName,
        measuredRepeats,
        pairCount,
        screenshotRoot,
    });

    scenarioResults.push(scenarioResult.summary);
    rawSamples.push(...scenarioResult.samples);
}

const report = {
    generatedAt: new Date().toISOString(),
    profile,
    datasetProfile,
    measuredRepeats,
    pairCount,
    variantSelection,
    scenarios: scenarioResults,
    derivedCache: buildDerivedCacheObservabilitySummary(scenarioResults),
    warnings: scenarioResults.flatMap(result => result.warnings ?? []),
    runtime: {
        node: process.versions.node,
        platform: process.platform,
        arch: process.arch,
        browser: 'chromium',
        cacheState: 'fresh cloned data root per scenario variant',
    },
};

fs.writeFileSync(samplesPath, JSON.stringify(rawSamples, null, 2), 'utf8');
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
fs.writeFileSync(markdownPath, renderMarkdownReport(report), 'utf8');

process.stdout.write(`${markdownPath}\n`);

async function runScenarioPairs({ runDir, baselineRoot, scenarioName, measuredRepeats, pairCount, screenshotRoot }) {
    const pairResults = [];
    const warnings = [];

    for (let pairIndex = 0; pairIndex < pairCount; pairIndex++) {
        const pairRunRoot = path.join(runDir, scenarioName, `pair-${String(pairIndex + 1).padStart(2, '0')}`);
        const sqliteOnRoot = path.join(pairRunRoot, 'sqlite-on');
        await cloneDirectory(baselineRoot, sqliteOnRoot);
        const order = ['sqlite_on'];
        const pairVariantResults = [];

        for (const variant of order) {
            const variantRoot = sqliteOnRoot;
            const port = defaultPort + (pairIndex * 2);
            const variantResult = await runScenarioVariant({
                scenarioName,
                variant,
                variantRoot,
                port,
                measuredRepeats,
                screenshotRoot,
            });
            pairVariantResults.push(variantResult);
        }

        const sqliteOnResult = pairVariantResults.find(result => result.variant === 'sqlite_on');
        const variantWarnings = pairVariantResults.flatMap(result => result.warnings ?? []);
        warnings.push(...variantWarnings);
        const semanticValid = Boolean(sqliteOnResult?.valid);

        pairResults.push({
            pairIndex: pairIndex + 1,
            order,
            semanticValid,
            mismatchDetail: null,
            payloadSummary: {
                sqliteOn: summarizeScenarioPayload(scenarioName, sqliteOnResult?.payloadReference ?? null),
                sqliteOff: null,
            },
            variants: pairVariantResults,
        });
    }

    const sqliteOnSamples = pairResults
        .flatMap(pair => pair.variants.filter(variant => variant.variant === 'sqlite_on' && pair.semanticValid))
        .flatMap(variant => variant.samples);
    const sqliteOffSamples = pairResults
        .flatMap(pair => pair.variants.filter(variant => variant.variant === 'sqlite_off' && pair.semanticValid))
        .flatMap(variant => variant.samples);

    return {
        samples: pairResults.flatMap(pair => pair.variants.flatMap(variant => variant.samples)),
        summary: {
            scenario: scenarioName,
            pairCount,
            measuredRepeats,
            validPairCount: pairResults.filter(pair => pair.semanticValid).length,
            invalidPairCount: pairResults.filter(pair => !pair.semanticValid).length,
            comparison: buildVariantComparison(sqliteOnSamples, sqliteOffSamples),
            warnings,
            pairs: pairResults.map(pair => ({
                pairIndex: pair.pairIndex,
                order: pair.order,
                semanticValid: pair.semanticValid,
                mismatchDetail: pair.mismatchDetail,
                payloadSummary: pair.payloadSummary,
                variants: pair.variants.map(variant => ({
                    variant: variant.variant,
                    valid: variant.valid,
                    warnings: variant.warnings,
                    sampleCount: variant.samples.length,
                    payloadPath: variant.payloadPath,
                    characterIndex: variant.characterIndex,
                })),
            })),
        },
    };
}

async function runScenarioVariant({ scenarioName, variant, variantRoot, port, measuredRepeats, screenshotRoot }) {
    const dataRoot = variantRoot;
    const configPath = path.join(variantRoot, 'config.jsonc');
    const userRoot = path.join(variantRoot, DEFAULT_USER.handle);
    const url = new URL(`http://127.0.0.1:${port}/perf-harness.html`).toString();
    const targetAvatar = chooseTargetAvatar(variantRoot);
    const env = {
        ...process.env,
        EMBERDESK_INTERACTION_PERF_MODE: '1',
        EMBERDESK_INTERACTION_PERF_CHAT_MTIME_MS: String(Date.parse('2026-05-10T00:00:00.000Z')),
    };

    const server = startServer({
        configPath,
        dataRoot,
        port,
        env,
    });

    try {
        await waitForServerReady(server, url);
        const result = await captureScenarioMeasurements({
            scenarioName,
            variant,
            url,
            screenshotRoot,
            measuredRepeats,
            targetAvatar,
            profile,
        });
        return {
            ...result,
            characterIndex: collectCharacterIndexStatus({
                userRoot,
                variant,
                samples: result.samples,
            }),
        };
    } finally {
        await stopServer(server);
    }
}

function collectCharacterIndexStatus({ userRoot, variant, samples }) {
    void userRoot;
    void variant;

    const observedIndexedPath = samples.some(sample => String(sample.path ?? '').includes(':indexed'));
    const sampledStatus = samples.find(sample => sample.characterIndexStatus)?.characterIndexStatus ?? null;
    if (!sampledStatus) {
        return null;
    }

    return {
        ...sampledStatus,
        indexedPathObserved: observedIndexedPath,
    };
}

function renderMarkdownReport(report) {
    const scenarioLines = report.scenarios.map(scenario => {
        const extraLines = scenario.scenario === 'character_delete_refresh_ui'
            ? [
                `- Delete flow median: ${scenario.comparison.sqliteOn.deleteFlowMs.median ?? 'n/a'} ms`,
                `- Delete request median: ${scenario.comparison.sqliteOn.deleteRequestMs.median ?? 'n/a'} ms`,
                `- Pre-delete chat lookup median: ${scenario.comparison.sqliteOn.preDeleteChatLookupMs.median ?? 'n/a'} ms`,
                `- Character print median: ${scenario.comparison.sqliteOn.characterPrintMs.median ?? 'n/a'} ms`,
            ]
            : scenario.scenario.startsWith('character_library_')
                ? buildCharacterLibraryMetricLines(scenario.comparison.sqliteOn)
                : scenario.scenario.startsWith('main_chat_')
                    ? buildMainChatMetricLines(scenario.comparison.sqliteOn)
                    : [];

        return [
            `## ${scenario.scenario}`,
            '',
            `- Valid pairs: ${scenario.validPairCount}/${scenario.pairCount}`,
            `- Canonical browser median: ${scenario.comparison.sqliteOn.browserMs.median ?? 'n/a'} ms`,
            `- Canonical server median: ${scenario.comparison.sqliteOn.serverRouteMs.median ?? 'n/a'} ms`,
            ...extraLines,
            ...(scenario.warnings.length ? ['', 'Warnings:', ...scenario.warnings.map(warning => `- ${warning}`)] : []),
            '',
        ].join('\n');
    }).join('\n');

    return [
        '# Interaction Performance Report',
        '',
        `- Generated at: ${report.generatedAt}`,
        `- Profile: ${report.profile}`,
        '- Variant: canonical only (`sqlite_on_only` is a legacy label; no on/off comparison)',
        '- Fixture: chat memory disabled; no summarization provider is configured',
        `- Pair count: ${report.pairCount}`,
        `- Measured repeats: ${report.measuredRepeats}`,
        `- JSON: ${reportPath}`,
        `- Samples: ${samplesPath}`,
        '',
        renderDerivedCacheObservabilityMarkdown(report.derivedCache),
        '',
        scenarioLines,
    ].join('\n');
}

function buildCharacterLibraryMetricLines(summary) {
    return [
        `- First list item visible median: ${summary.firstListItemVisibleMs.median ?? 'n/a'} ms`,
        `- First list item clickable median: ${summary.firstListItemClickableMs.median ?? 'n/a'} ms`,
        `- Character page loaded lag median: ${summary.characterPageLoadedLagMs.median ?? 'n/a'} ms`,
        `- Filter input to page loaded median: ${summary.filterInputToPageLoadedMs.median ?? 'n/a'} ms`,
        `- Filter input to busy clear median: ${summary.filterInputToBusyClearMs.median ?? 'n/a'} ms`,
        `- Pagination scroll restored: ${formatBooleanSummary(summary.paginationScrollRestored)}`,
    ];
}

function buildMainChatMetricLines(summary) {
    return [
        `- First readable message median: ${summary.firstReadableMessageMs.median ?? 'n/a'} ms`,
        `- Send to local echo median: ${summary.sendToLocalEchoMs.median ?? 'n/a'} ms`,
        `- First streamed token median: ${summary.firstTokenMs.median ?? 'n/a'} ms`,
        `- Stream stop to usable median: ${summary.streamStopToUsableMs.median ?? 'n/a'} ms`,
        `- Long-chat load-more to stable median: ${summary.loadMoreToStableMs.median ?? 'n/a'} ms`,
    ];
}

function formatBooleanSummary(summary) {
    if (!summary || summary.sampleCount === 0) {
        return 'n/a';
    }

    return `${summary.trueCount}/${summary.sampleCount} true`;
}
