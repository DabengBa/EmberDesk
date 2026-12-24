export type StreamingTransportPhase =
    | 'idle'
    | 'connecting'
    | 'streaming'
    | 'finalizing'
    | 'stopped'
    | 'completed'
    | 'error';

const STREAMING_TRANSPORT_PHASES = new Set<string>([
    'idle',
    'connecting',
    'streaming',
    'finalizing',
    'stopped',
    'completed',
    'error',
]);

export interface MainChatStreamingTransportInput {
    phase?: StreamingTransportPhase | (string & {}) | null;
    isGenerating?: boolean;
    hasStreamingProcessor?: boolean;
    isFinalizing?: boolean;
    isStopped?: boolean;
    isFinished?: boolean;
    hasError?: boolean;
    activeMessageId?: number | null;
    observedTokenCount?: number;
    observedChunkCount?: number;
    fromFallbackAttempt?: boolean;
    recoverable?: boolean;
    errorLabel?: string | null;
}

export interface MainChatStreamingTransportState {
    phase: StreamingTransportPhase;
    activeMessageId: number | null;
    hasStreamingProcessor: boolean;
    observedTokenCount: number;
    observedChunkCount: number;
    fromFallbackAttempt: boolean;
    recoverable: boolean;
    errorLabel: string | null;
}

/**
 * Classifies streaming transport observation facts for the React main-chat bridge.
 *
 * This helper deliberately reports bridge metadata only. It must not own provider
 * requests, token append, retry routing, or visible DOM.
 */
export function getMainChatStreamingTransportState({
    phase = null,
    isGenerating = false,
    hasStreamingProcessor = false,
    isFinalizing = false,
    isStopped = false,
    isFinished = false,
    hasError = false,
    activeMessageId = null,
    observedTokenCount = 0,
    observedChunkCount = 0,
    fromFallbackAttempt = false,
    recoverable = false,
    errorLabel = null,
}: MainChatStreamingTransportInput = {}): MainChatStreamingTransportState {
    const normalizedTokenCount = normalizeCount(observedTokenCount);
    const normalizedChunkCount = normalizeCount(observedChunkCount);
    const normalizedPhase = normalizePhase(phase, {
        isGenerating,
        hasStreamingProcessor,
        isFinalizing,
        isStopped,
        isFinished,
        hasError,
        observedTokenCount: normalizedTokenCount,
        observedChunkCount: normalizedChunkCount,
    });

    return {
        phase: normalizedPhase,
        activeMessageId: typeof activeMessageId === 'number' && Number.isInteger(activeMessageId) && activeMessageId >= 0 ? activeMessageId : null,
        hasStreamingProcessor: Boolean(hasStreamingProcessor),
        observedTokenCount: normalizedTokenCount,
        observedChunkCount: normalizedChunkCount,
        fromFallbackAttempt: Boolean(fromFallbackAttempt),
        recoverable: Boolean(recoverable),
        errorLabel: typeof errorLabel === 'string' && errorLabel.trim() ? errorLabel.trim() : null,
    };
}

function normalizePhase(
    phase: string | null,
    {
        isGenerating,
        hasStreamingProcessor,
        isFinalizing,
        isStopped,
        isFinished,
        hasError,
        observedTokenCount,
        observedChunkCount,
    }: {
        isGenerating: boolean;
        hasStreamingProcessor: boolean;
        isFinalizing: boolean;
        isStopped: boolean;
        isFinished: boolean;
        hasError: boolean;
        observedTokenCount: number;
        observedChunkCount: number;
    },
): StreamingTransportPhase {
    if (phase !== null && STREAMING_TRANSPORT_PHASES.has(phase)) {
        return phase as StreamingTransportPhase;
    }

    if (hasError) {
        return 'error';
    }

    if (isStopped) {
        return 'stopped';
    }

    if (isFinalizing) {
        return 'finalizing';
    }

    if (isFinished) {
        return 'completed';
    }

    if (observedTokenCount > 0 || observedChunkCount > 0) {
        return 'streaming';
    }

    if (isGenerating || hasStreamingProcessor) {
        return 'connecting';
    }

    return 'idle';
}

function normalizeCount(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}
