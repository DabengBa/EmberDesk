export interface StreamingControlInput {
    isGenerating?: boolean;
    hasStreamingProcessor?: boolean;
    isStopped?: boolean;
    isFinished?: boolean;
    hasError?: boolean;
    isRecovering?: boolean;
    recoveryStage?: 'primary' | 'fallback' | (string & {});
    activeMessageId?: number | null;
    recoveryStatusLabel?: string | null;
    failureNoticeVisible?: boolean;
}

export interface StreamingControlMetadata {
    activeMessageId: number | null;
    recoveryStatusLabel: string | null;
    failureNoticeVisible: boolean;
}

export interface StreamingControlState extends StreamingControlMetadata {
    state: 'recovering' | 'error' | 'stopped' | 'completed' | 'streaming' | 'idle';
    phase: 'recoveringFallback' | 'recoveringPrimary' | 'error' | 'stopped' | 'completed' | 'streaming' | 'idle';
    composerDisabled: boolean;
    sendVisible: boolean;
    stopVisible: boolean;
    canRecoverInput: boolean;
}

/**
 * Classifies generation controls without owning token append, row creation, or provider retry.
 *
 * Priority is intentionally fail-closed for the bridge: recovery wins over
 * final failure UI, then error, stopped, completed, streaming, and idle.
 */
export function getStreamingControlState({
    isGenerating = false,
    hasStreamingProcessor = false,
    isStopped = false,
    isFinished = false,
    hasError = false,
    isRecovering = false,
    recoveryStage = 'primary',
    activeMessageId = null,
    recoveryStatusLabel = null,
    failureNoticeVisible = false,
}: StreamingControlInput = {}): StreamingControlState {
    const metadata: StreamingControlMetadata = {
        activeMessageId: typeof activeMessageId === 'number' && Number.isInteger(activeMessageId) && activeMessageId >= 0 ? activeMessageId : null,
        recoveryStatusLabel: typeof recoveryStatusLabel === 'string' && recoveryStatusLabel ? recoveryStatusLabel : null,
        failureNoticeVisible: Boolean(failureNoticeVisible),
    };

    if (isRecovering) {
        return {
            state: 'recovering',
            phase: recoveryStage === 'fallback' ? 'recoveringFallback' : 'recoveringPrimary',
            composerDisabled: true,
            sendVisible: false,
            stopVisible: Boolean(isGenerating || hasStreamingProcessor),
            canRecoverInput: false,
            ...metadata,
            failureNoticeVisible: false,
        };
    }

    if (hasError) {
        return createRecoverableState('error', metadata);
    }

    if (isStopped) {
        return createRecoverableState('stopped', metadata);
    }

    if (isFinished) {
        return createRecoverableState('completed', metadata);
    }

    if (isGenerating || hasStreamingProcessor) {
        return {
            state: 'streaming',
            phase: 'streaming',
            composerDisabled: true,
            sendVisible: false,
            stopVisible: true,
            canRecoverInput: false,
            ...metadata,
        };
    }

    return {
        state: 'idle',
        phase: 'idle',
        composerDisabled: false,
        sendVisible: true,
        stopVisible: false,
        canRecoverInput: true,
        ...metadata,
    };
}

function createRecoverableState(
    state: 'error' | 'stopped' | 'completed',
    metadata: StreamingControlMetadata,
): StreamingControlState {
    return {
        state,
        phase: state,
        composerDisabled: false,
        sendVisible: true,
        stopVisible: false,
        canRecoverInput: true,
        ...metadata,
    };
}
