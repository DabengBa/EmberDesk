import { round } from './interaction-performance-report-payload.ts';
import { toSafeString } from './object-utils.ts';

type Sample = { timing?: Record<string, unknown> };
type CharacterIndex = { mode?: unknown; supported?: unknown; open?: unknown; indexedPathObserved?: unknown; schemaVersion?: unknown; resetCount?: unknown; disabledReason?: unknown };
type Scenario = { scenario?: string; pairs?: Array<{ variants?: Array<{ variant?: string; characterIndex?: CharacterIndex }> }> };
function percentile(sortedValues: number[], ratio: number) {
    if (!Array.isArray(sortedValues) || sortedValues.length === 0) {
        return null;
    }

    if (sortedValues.length === 1) {
        return round(sortedValues[0]);
    }

    const clampedRatio = Math.min(1, Math.max(0, ratio));
    const index = Math.ceil(sortedValues.length * clampedRatio) - 1;
    return round(sortedValues[Math.max(0, index)]);
}

function median(sortedValues: number[]) {
    if (!Array.isArray(sortedValues) || sortedValues.length === 0) {
        return null;
    }

    const middle = Math.floor(sortedValues.length / 2);
    if (sortedValues.length % 2 === 1) {
        return round(sortedValues[middle]);
    }

    return round((sortedValues[middle - 1] + sortedValues[middle]) / 2);
}

function collectNumericMetric(samples: Sample[], metricName: string) {
    return (samples
        .map(sample => sample?.timing?.[metricName])
        .filter(value => typeof value === 'number' && Number.isFinite(value)) as number[])
        .sort((left, right) => left - right);
}

function collectBooleanMetric(samples: Sample[], metricName: string) {
    return samples
        .map(sample => sample?.timing?.[metricName])
        .filter(value => typeof value === 'boolean');
}

export function summarizeInteractionSamples(samples: Sample[]) {
    const browserMs = collectNumericMetric(samples, 'browserMs');
    const serverRouteMs = collectNumericMetric(samples, 'serverRouteMs');
    const deleteFlowMs = collectNumericMetric(samples, 'deleteFlowMs');
    const deleteRequestMs = collectNumericMetric(samples, 'deleteRequestMs');
    const preDeleteChatLookupMs = collectNumericMetric(samples, 'preDeleteChatLookupMs');
    const characterPrintMs = collectNumericMetric(samples, 'characterPrintMs');
    const characterPageLoadedLagMs = collectNumericMetric(samples, 'characterPageLoadedLagMs');
    const firstListItemVisibleMs = collectNumericMetric(samples, 'firstListItemVisibleMs');
    const firstListItemClickableMs = collectNumericMetric(samples, 'firstListItemClickableMs');
    const filterInputToPageLoadedMs = collectNumericMetric(samples, 'filterInputToPageLoadedMs');
    const filterInputToBusyClearMs = collectNumericMetric(samples, 'filterInputToBusyClearMs');
    const firstReadableMessageMs = collectNumericMetric(samples, 'firstReadableMessageMs');
    const sendToLocalEchoMs = collectNumericMetric(samples, 'sendToLocalEchoMs');
    const firstTokenMs = collectNumericMetric(samples, 'firstTokenMs');
    const streamStopToUsableMs = collectNumericMetric(samples, 'streamStopToUsableMs');
    const loadMoreToStableMs = collectNumericMetric(samples, 'loadMoreToStableMs');
    const paginationScrollRestored = collectBooleanMetric(samples, 'paginationScrollRestored');

    return {
        sampleCount: samples.length,
        browserMs: summarizeMetric(browserMs),
        serverRouteMs: summarizeMetric(serverRouteMs),
        deleteFlowMs: summarizeMetric(deleteFlowMs),
        deleteRequestMs: summarizeMetric(deleteRequestMs),
        preDeleteChatLookupMs: summarizeMetric(preDeleteChatLookupMs),
        characterPrintMs: summarizeMetric(characterPrintMs),
        characterPageLoadedLagMs: summarizeMetric(characterPageLoadedLagMs),
        firstListItemVisibleMs: summarizeMetric(firstListItemVisibleMs),
        firstListItemClickableMs: summarizeMetric(firstListItemClickableMs),
        filterInputToPageLoadedMs: summarizeMetric(filterInputToPageLoadedMs),
        filterInputToBusyClearMs: summarizeMetric(filterInputToBusyClearMs),
        firstReadableMessageMs: summarizeMetric(firstReadableMessageMs),
        sendToLocalEchoMs: summarizeMetric(sendToLocalEchoMs),
        firstTokenMs: summarizeMetric(firstTokenMs),
        streamStopToUsableMs: summarizeMetric(streamStopToUsableMs),
        loadMoreToStableMs: summarizeMetric(loadMoreToStableMs),
        paginationScrollRestored: summarizeBooleanMetric(paginationScrollRestored),
    };
}

function summarizeMetric(values: number[]) {
    return {
        median: median(values),
        p90: percentile(values, 0.9),
        min: values.length ? round(values[0]) : null,
        max: values.length ? round(values[values.length - 1]) : null,
    };
}

function summarizeBooleanMetric(values: boolean[]) {
    const trueCount = values.filter(Boolean).length;
    const falseCount = values.length - trueCount;

    return {
        sampleCount: values.length,
        trueCount,
        falseCount,
        allTrue: values.length === 0 ? null : falseCount === 0,
    };
}

export function buildVariantComparison(onSamples: Sample[], offSamples: Sample[]) {
    const onSummary = summarizeInteractionSamples(onSamples);
    const offSummary = summarizeInteractionSamples(offSamples);

    return {
        sqliteOn: onSummary,
        sqliteOff: offSummary,
        delta: {
            browserMsMedian: calculateDelta(onSummary.browserMs.median, offSummary.browserMs.median),
            serverRouteMsMedian: calculateDelta(onSummary.serverRouteMs.median, offSummary.serverRouteMs.median),
            deleteFlowMsMedian: calculateDelta(onSummary.deleteFlowMs.median, offSummary.deleteFlowMs.median),
            deleteRequestMsMedian: calculateDelta(onSummary.deleteRequestMs.median, offSummary.deleteRequestMs.median),
            preDeleteChatLookupMsMedian: calculateDelta(onSummary.preDeleteChatLookupMs.median, offSummary.preDeleteChatLookupMs.median),
            characterPrintMsMedian: calculateDelta(onSummary.characterPrintMs.median, offSummary.characterPrintMs.median),
            characterPageLoadedLagMsMedian: calculateDelta(onSummary.characterPageLoadedLagMs.median, offSummary.characterPageLoadedLagMs.median),
            firstListItemVisibleMsMedian: calculateDelta(onSummary.firstListItemVisibleMs.median, offSummary.firstListItemVisibleMs.median),
            firstListItemClickableMsMedian: calculateDelta(onSummary.firstListItemClickableMs.median, offSummary.firstListItemClickableMs.median),
            filterInputToPageLoadedMsMedian: calculateDelta(onSummary.filterInputToPageLoadedMs.median, offSummary.filterInputToPageLoadedMs.median),
            filterInputToBusyClearMsMedian: calculateDelta(onSummary.filterInputToBusyClearMs.median, offSummary.filterInputToBusyClearMs.median),
            firstReadableMessageMsMedian: calculateDelta(onSummary.firstReadableMessageMs.median, offSummary.firstReadableMessageMs.median),
            sendToLocalEchoMsMedian: calculateDelta(onSummary.sendToLocalEchoMs.median, offSummary.sendToLocalEchoMs.median),
            firstTokenMsMedian: calculateDelta(onSummary.firstTokenMs.median, offSummary.firstTokenMs.median),
            streamStopToUsableMsMedian: calculateDelta(onSummary.streamStopToUsableMs.median, offSummary.streamStopToUsableMs.median),
            loadMoreToStableMsMedian: calculateDelta(onSummary.loadMoreToStableMs.median, offSummary.loadMoreToStableMs.median),
        },
    };
}

function sanitizeCharacterIndexStatus(status: CharacterIndex | null | undefined) {
    if (!status || typeof status !== 'object') {
        return null;
    }

    const disabledReason = status.disabledReason ?? null;
    return {
        mode: status.mode ?? null,
        supported: Boolean(status.supported),
        open: Boolean(status.open),
        indexedPathObserved: Boolean(status.indexedPathObserved),
        schemaVersion: typeof status.schemaVersion === 'number' ? status.schemaVersion : null,
        resetCount: typeof status.resetCount === 'number' ? status.resetCount : 0,
        disabledReason,
        fallbackReason: disabledReason ?? (status.supported ? null : 'filesystem_fallback'),
    };
}

export function buildDerivedCacheObservabilitySummary(scenarios: Scenario[]) {
    const summary: Record<string, Array<NonNullable<ReturnType<typeof sanitizeCharacterIndexStatus>> & { scenario: string | null }>> = {};

    for (const scenario of scenarios ?? []) {
        for (const pair of scenario?.pairs ?? []) {
            for (const variant of pair?.variants ?? []) {
                const sanitizedStatus = sanitizeCharacterIndexStatus(variant.characterIndex);
                if (!sanitizedStatus) {
                    continue;
                }

                const variantName = variant.variant ?? 'unknown';
                summary[variantName] ??= [];
                summary[variantName].push({
                    scenario: scenario.scenario ?? null,
                    ...sanitizedStatus,
                });
            }
        }
    }

    return summary;
}

export function renderDerivedCacheObservabilityMarkdown(summary: ReturnType<typeof buildDerivedCacheObservabilitySummary>) {
    const lines = ['## Derived Cache Observability', ''];
    const variantNames = Object.keys(summary ?? {}).sort();

    if (variantNames.length === 0) {
        return [...lines, '- No character-index sidecar status was recorded.'].join('\n');
    }

    for (const variantName of variantNames) {
        for (const status of summary[variantName] ?? []) {
            const details = [
                `mode=${toSafeString(status.mode ?? 'unknown')}`,
                `supported=${status.supported}`,
                `open=${status.open}`,
                `indexedPathObserved=${status.indexedPathObserved}`,
                `schema=${status.schemaVersion ?? 'n/a'}`,
                `resets=${status.resetCount ?? 0}`,
                `fallback=${toSafeString(status.fallbackReason ?? 'none')}`,
            ].join(', ');
            lines.push(`- ${variantName} / ${status.scenario ?? 'unknown'}: ${details}`);
        }
    }

    return lines.join('\n');
}

function calculateDelta(onValue: number | null, offValue: number | null) {
    if (typeof onValue !== 'number' || typeof offValue !== 'number') {
        return null;
    }

    return {
        absoluteMs: round(onValue - offValue),
        relativePct: offValue === 0 ? null : round(((onValue - offValue) / offValue) * 100),
    };
}

export { compareScenarioPayloads, summarizeScenarioPayload } from './interaction-performance-report-payload.ts';

export function validateInteractionPath(scenarioName: string, variant: string, observedPath: string | null) {
    const expectations: Record<string, Record<string, string | null>> = {
        characters_all_first_build: {
            sqlite_on: 'characters_all:canonical',
            sqlite_off: 'characters_all:canonical',
        },
        characters_all_warm_repeat: {
            sqlite_on: 'characters_all:canonical',
            sqlite_off: 'characters_all:canonical',
        },
        characters_get_warm_repeat: {
            sqlite_on: 'characters_get:canonical',
            sqlite_off: 'characters_get:canonical',
        },
        characters_all_after_chat_dirty: {
            sqlite_on: 'characters_all:canonical',
            sqlite_off: 'characters_all:canonical',
        },
        character_delete_refresh_ui: {
            sqlite_on: null,
            sqlite_off: null,
        },
        character_library_first_interactive: {
            sqlite_on: null,
            sqlite_off: null,
        },
        character_library_filter_response: {
            sqlite_on: null,
            sqlite_off: null,
        },
        character_library_pagination_scroll: {
            sqlite_on: null,
            sqlite_off: null,
        },
        main_chat_warm_open_first_readable: {
            sqlite_on: null,
            sqlite_off: null,
        },
        main_chat_send_local_echo: {
            sqlite_on: null,
            sqlite_off: null,
        },
        main_chat_stream_first_token: {
            sqlite_on: null,
            sqlite_off: null,
        },
        main_chat_stream_stop_to_usable: {
            sqlite_on: null,
            sqlite_off: null,
        },
        main_chat_long_load_more: {
            sqlite_on: null,
            sqlite_off: null,
        },
    };

    const expectedPath = expectations[scenarioName]?.[variant] ?? null;

    return {
        expectedPath,
        matches: expectedPath === null ? true : expectedPath === observedPath,
    };
}
