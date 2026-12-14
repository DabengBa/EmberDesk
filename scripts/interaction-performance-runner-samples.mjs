import { summarizeScenarioPayload } from '../src/interaction-performance-report.ts';

export function collectVariantWarnings(existingWarnings, pathCheck, sample) {
    const warnings = [...existingWarnings];
    if (!pathCheck.matches) {
        warnings.push(`Observed path ${sample.path ?? 'null'} but expected ${pathCheck.expectedPath ?? 'n/a'}`);
    }

    if (sample.serverTiming !== null && (typeof sample.serverTiming !== 'string' || !sample.serverTiming.includes('route;dur='))) {
        warnings.push('Missing or malformed Server-Timing header');
    }

    return warnings;
}

export function collectCharacterLibraryWarnings(existingWarnings, scenarioName, variant, sample) {
    const warnings = [...existingWarnings];
    const payload = sample.payload ?? {};

    if (!payload.pageLoaded) {
        warnings.push(`[${scenarioName}] ${variant}: CHARACTER_PAGE_LOADED was not observed`);
    }

    if (scenarioName === 'character_library_first_interactive' && !payload.firstListItemClickable) {
        warnings.push(`[${scenarioName}] ${variant}: first character-library row did not receive a click`);
    }

    if (scenarioName === 'character_library_filter_response' && !payload.busyCleared) {
        warnings.push(`[${scenarioName}] ${variant}: character search aria-busy did not clear`);
    }

    if (scenarioName === 'character_library_pagination_scroll' && payload.paginationScrollRestored !== true) {
        warnings.push(`[${scenarioName}] ${variant}: character-list scrollTop was not restored`);
    }

    return warnings;
}

export function collectMainChatWarnings(existingWarnings, scenarioName, variant, sample) {
    const warnings = [...existingWarnings];
    const payload = sample.payload ?? {};

    if (!payload.firstReadableMessageText) {
        warnings.push(`[${scenarioName}] ${variant}: first readable message text was empty`);
    }

    if (scenarioName === 'main_chat_send_local_echo' && !payload.localEchoPresent) {
        warnings.push(`[${scenarioName}] ${variant}: local echo message did not render`);
    }

    if (scenarioName === 'main_chat_stream_first_token' && !payload.firstTokenPresent) {
        warnings.push(`[${scenarioName}] ${variant}: first streamed token did not render`);
    }

    if (scenarioName === 'main_chat_stream_first_token' && typeof payload.metrics?.firstTokenMs !== 'number') {
        warnings.push(`[${scenarioName}] ${variant}: first streamed token timing was not recorded`);
    }

    if (scenarioName === 'main_chat_stream_stop_to_usable' && !payload.stopRestoredUsable) {
        warnings.push(`[${scenarioName}] ${variant}: stop did not restore a usable composer`);
    }

    if (scenarioName === 'main_chat_long_load_more' && !(payload.loadMoreAfterMesid < payload.loadMoreBeforeMesid)) {
        warnings.push(`[${scenarioName}] ${variant}: load-more did not expose older messages`);
    }

    return warnings;
}

export function normalizeSample(scenarioName, variant, sample, sampleIndex, sampleCount) {
    const metrics = sample.payload?.metrics ?? {};

    return {
        scenario: scenarioName,
        variant,
        sampleIndex,
        sampleCount,
        path: sample.path ?? null,
        characterIndexStatus: parseCharacterIndexStatus(sample.characterIndexStatus),
        timing: {
            browserMs: round(sample.browserMs),
            serverRouteMs: parseServerTiming(sample.serverTiming),
            deleteFlowMs: round(sample.payload?.metrics?.deleteFlowMs),
            deleteRequestMs: round(sample.payload?.metrics?.deleteRequestMs),
            preDeleteChatLookupMs: round(sample.payload?.metrics?.preDeleteChatLookupMs),
            characterPrintMs: round(sample.payload?.metrics?.characterPrintMs),
            characterPageLoadedLagMs: round(metrics.characterPageLoadedLagMs),
            firstListItemVisibleMs: round(metrics.firstListItemVisibleMs),
            firstListItemClickableMs: round(metrics.firstListItemClickableMs),
            filterInputToPageLoadedMs: round(metrics.filterInputToPageLoadedMs),
            filterInputToBusyClearMs: round(metrics.filterInputToBusyClearMs),
            firstReadableMessageMs: round(metrics.firstReadableMessageMs),
            sendToLocalEchoMs: round(metrics.sendToLocalEchoMs),
            firstTokenMs: round(metrics.firstTokenMs),
            streamStopToUsableMs: round(metrics.streamStopToUsableMs),
            loadMoreToStableMs: round(metrics.loadMoreToStableMs),
            paginationScrollRestored: typeof metrics.paginationScrollRestored === 'boolean'
                ? metrics.paginationScrollRestored
                : null,
        },
        payloadSummary: summarizeScenarioPayload(scenarioName, sample.payload),
    };
}

function parseCharacterIndexStatus(headerValue) {
    if (typeof headerValue !== 'string' || headerValue.length === 0) {
        return null;
    }

    try {
        const status = JSON.parse(headerValue);
        if (!status || typeof status !== 'object') {
            return null;
        }

        return {
            mode: status.mode ?? null,
            supported: Boolean(status.supported),
            open: Boolean(status.open),
            schemaVersion: typeof status.schemaVersion === 'number' ? status.schemaVersion : null,
            resetCount: typeof status.resetCount === 'number' ? status.resetCount : 0,
            disabledReason: status.disabledReason ?? null,
        };
    } catch {
        return null;
    }
}

function parseServerTiming(headerValue) {
    if (typeof headerValue !== 'string') {
        return null;
    }

    const match = /route;dur=([0-9.]+)/i.exec(headerValue);
    return match ? round(Number(match[1])) : null;
}

function round(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return null;
    }

    return Math.round(value * 100) / 100;
}
