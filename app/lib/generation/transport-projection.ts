// Owns the main-chat streaming/quiet transport snapshots and their derived UI state.
// The composition root supplies live shell facts; this module never reads the DOM.

const STREAMING_TRANSPORT_TERMINAL_PHASES = new Set(['stopped', 'completed', 'error']);

const QUIET_TRANSPORT_STORE_KEY = '__emberDeskMainChatQuietTransportStore';
const STREAMING_TRANSPORT_STORE_KEY = '__emberDeskMainChatStreamingTransportStore';

const IDLE_QUIET_TRANSPORT_STATE = Object.freeze({
    owner: 'legacy',
    kind: '',
    status: '',
    path: '',
    reason: '',
    phase: 'idle',
    error: '',
    autoRecover: false,
    usesStreamingTransport: false,
    bindsVisibleMessageRow: false,
    finalizationStrategy: '',
    rollbackStrategy: '',
});

function storageFrom(ports: any) {
    return ports.storage ?? globalThis;
}

function getStore(storage: any, key: any, initial: any) {
    const current = storage[key];
    if (!current || typeof current !== 'object') {
        storage[key] = { ...initial };
    }
    return storage[key];
}

function getMainChatRecoveryUiState(ports: any) {
    let recovery = null;
    let failure = null;
    for (const [messageId, state] of ports.getMessageUiState().entries()) {
        if (state.recoveryStatus) {
            recovery = {
                messageId: Number(messageId),
                status: state.recoveryStatus,
                stage: state.recoveryStage === 'fallback' ? 'fallback' : 'primary',
            };
        }
        if (state.failureNoticeVisible) {
            failure = { messageId: Number(messageId), noticeVisible: true };
        }
    }
    return { recovery, failure };
}

function getMainChatStreamingTransportStore(ports: any) {
    return getStore(storageFrom(ports), STREAMING_TRANSPORT_STORE_KEY, {
        latestTerminalSnapshot: null,
        preferStoppedTerminal: false,
    });
}

function getMainChatQuietTransportStore(ports: any) {
    return getStore(storageFrom(ports), QUIET_TRANSPORT_STORE_KEY, { latestSnapshot: null });
}

function rememberMainChatQuietTransportSnapshot(ports: any, snapshot: any) {
    if (!snapshot || typeof snapshot !== 'object') {
        return;
    }

    getMainChatQuietTransportStore(ports).latestSnapshot = structuredClone(snapshot);
    ports.scheduleRefresh();
}

function getMainChatQuietTransportBridgeState(ports: any) {
    const snapshot = getMainChatQuietTransportStore(ports).latestSnapshot;
    return snapshot && typeof snapshot === 'object' ? snapshot : IDLE_QUIET_TRANSPORT_STATE;
}

function isMainChatQuietTransportStopException(exception: any) {
    const errorName = typeof exception?.name === 'string' ? exception.name : '';
    const errorMessage = typeof exception?.message === 'string' ? exception.message : String(exception ?? '');
    return errorName === 'AbortError' || /generation was aborted/i.test(errorMessage);
}

function resetMainChatStreamingTransportTerminalSnapshot(ports: any) {
    const store = getMainChatStreamingTransportStore(ports);
    store.latestTerminalSnapshot = null;
    store.preferStoppedTerminal = false;
}

function rememberMainChatStreamingTransportTerminalSnapshot(ports: any, snapshot: any) {
    if (!snapshot || !STREAMING_TRANSPORT_TERMINAL_PHASES.has(snapshot.phase)) {
        return;
    }

    const store = getMainChatStreamingTransportStore(ports);
    store.latestTerminalSnapshot = structuredClone(snapshot);
    store.preferStoppedTerminal = snapshot.phase === 'stopped';
}

function rememberMainChatStreamingTransportProcessorTerminal(ports: any, processor: any, phase: any) {
    if (!processor || !STREAMING_TRANSPORT_TERMINAL_PHASES.has(phase)) {
        return;
    }

    rememberMainChatStreamingTransportTerminalSnapshot(ports, ports.getStreamingTransportState({
        phase,
        activeMessageId: Number.isInteger(processor.messageId) && processor.messageId >= 0 ? processor.messageId : null,
        observedTokenCount: processor.observedTokenCount ?? 0,
        observedChunkCount: processor.observedChunkCount ?? 0,
        fromFallbackAttempt: Boolean(processor.fromFallbackAttempt),
        recoverable: phase !== 'completed',
    }));
}

function rememberMainChatStreamingTransportVisibleTerminal(ports: any, phase: any, {
    activeMessageId,
    observedTokenCount,
    observedChunkCount,
}: Record<string, any> = {}) {
    if (!STREAMING_TRANSPORT_TERMINAL_PHASES.has(phase)) {
        return;
    }

    const chat = ports.getChat();
    const messageId = chat.findLastIndex((message: any) => !message?.is_user && !message?.is_system);
    const messageText = String(chat[messageId]?.mes ?? '').trim();
    const normalizedMessageId = activeMessageId === null
        ? null
        : Number.isInteger(activeMessageId) && activeMessageId >= 0
            ? activeMessageId
            : Number.isInteger(messageId) && messageId >= 0
                ? messageId
                : null;
    const hasVisibleText = Boolean(messageText && messageText !== '...');
    const normalizedObservedTokenCount = Number.isInteger(observedTokenCount) && observedTokenCount >= 0
        ? observedTokenCount
        : hasVisibleText ? 1 : 0;
    const normalizedObservedChunkCount = Number.isInteger(observedChunkCount) && observedChunkCount >= 0
        ? observedChunkCount
        : hasVisibleText ? 1 : 0;

    rememberMainChatStreamingTransportTerminalSnapshot(ports, ports.getStreamingTransportState({
        phase,
        activeMessageId: normalizedMessageId,
        observedTokenCount: normalizedObservedTokenCount,
        observedChunkCount: normalizedObservedChunkCount,
        recoverable: phase !== 'completed',
    }));
}

function getActiveStreamingProcessor(ports: any) {
    const processor = ports.getStreamingProcessor();
    return processor && !processor.isStopped && !processor.isFinished ? processor : null;
}

function shouldPreferStoppedMainChatTerminalSnapshot(ports: any, currentPhase: string | null = null) {
    const store = getMainChatStreamingTransportStore(ports);
    const latestTerminalSnapshot = store.latestTerminalSnapshot;

    if (store.preferStoppedTerminal !== true || latestTerminalSnapshot?.phase !== 'stopped') {
        return false;
    }
    if (getActiveStreamingProcessor(ports)) {
        return false;
    }
    return currentPhase === 'error' || currentPhase === 'stopped' || currentPhase === null;
}

function getWorkspaceReplyMessageId(ports: any, runView: any) {
    const chat = ports.getChat();
    if (runView?.kind === 'continue') return chat.length - 1;
    const start = runView?.kind === 'regenerate' ? ports.findRegenerateTurnStart(chat) : chat.length;
    const hasOptimisticUser = runView?.kind === 'send' && !runView.discovered;
    return start + Number(hasOptimisticUser) + Number(Boolean(runView?.invocations?.length));
}

function getMainChatStreamingTransportBridgeState(ports: any) {
    const recoveryUi = ports.getRecoveryUiState() ?? {};
    const hasFailure = recoveryUi?.failure?.noticeVisible === true;
    const processor = ports.getStreamingProcessor();
    const workspaceGeneration = ports.getWorkspaceGeneration?.();
    const runView = workspaceGeneration?.display?.();
    const serviceOwnedStream = Boolean(workspaceGeneration?.busy?.() && !runView?.reconciling);
    const activeMessageId = recoveryUi?.recovery?.messageId
        ?? recoveryUi?.failure?.messageId
        ?? (Number.isInteger(processor?.messageId) && processor.messageId >= 0
            ? processor.messageId
            : serviceOwnedStream ? getWorkspaceReplyMessageId(ports, runView) : null);
    const hasActiveStreamingProcessor = Boolean(getActiveStreamingProcessor(ports)) || serviceOwnedStream;
    const observedTokenCount = processor?.observedTokenCount
        ?? (serviceOwnedStream && String(runView?.text ?? '').trim() ? 1 : 0);
    const observedChunkCount = processor?.observedChunkCount
        ?? (serviceOwnedStream && String(runView?.text ?? '').trim() ? 1 : 0);
    const snapshot = ports.getStreamingTransportState({
        isGenerating: ports.isGenerating() || serviceOwnedStream,
        hasStreamingProcessor: hasActiveStreamingProcessor,
        isFinalizing: Boolean(processor?.isFinalizing),
        isStopped: Boolean(processor?.isStopped),
        isFinished: Boolean(processor?.isFinished),
        hasError: hasFailure,
        activeMessageId,
        observedTokenCount,
        observedChunkCount,
        fromFallbackAttempt: Boolean(processor?.fromFallbackAttempt || recoveryUi?.recovery?.stage === 'fallback'),
        recoverable: hasFailure || Boolean(recoveryUi?.recovery),
        errorLabel: null,
    });
    const store = getMainChatStreamingTransportStore(ports);
    const shouldPreferStoppedTerminal = shouldPreferStoppedMainChatTerminalSnapshot(ports, snapshot.phase);

    if (shouldPreferStoppedTerminal) {
        return store.latestTerminalSnapshot ?? snapshot;
    }
    if (snapshot.phase === 'stopped' && store.preferStoppedTerminal !== true) {
        return snapshot;
    }
    if (STREAMING_TRANSPORT_TERMINAL_PHASES.has(snapshot.phase)) {
        rememberMainChatStreamingTransportTerminalSnapshot(ports, snapshot);
        return snapshot;
    }
    if (snapshot.phase === 'idle' || (snapshot.phase === 'connecting' && !hasActiveStreamingProcessor)) {
        return store.latestTerminalSnapshot ?? snapshot;
    }

    resetMainChatStreamingTransportTerminalSnapshot(ports);
    return snapshot;
}

function getMainChatGenerationControlBridgeState(ports: any, workspaceGeneration: any) {
    const runView = workspaceGeneration.display();
    if (workspaceGeneration.busy() && !runView?.reconciling) {
        return ports.getStreamingControlState({
            isGenerating: true,
            hasStreamingProcessor: true,
            activeMessageId: getWorkspaceReplyMessageId(ports, runView),
        });
    }

    const recoveryUi = ports.getRecoveryUiState() ?? {};
    const recoveryStatusText = recoveryUi?.recovery?.status ?? '';
    const hasFailure = recoveryUi?.failure?.noticeVisible === true;
    const processor = ports.getStreamingProcessor();
    const shouldPreferStoppedTerminal = shouldPreferStoppedMainChatTerminalSnapshot(
        ports,
        hasFailure ? 'error' : processor?.isStopped ? 'stopped' : null,
    );
    const activeMessageId = recoveryUi?.recovery?.messageId
        ?? recoveryUi?.failure?.messageId
        ?? (Number.isInteger(processor?.messageId) && processor.messageId >= 0 ? processor.messageId : null);

    return {
        ...ports.getStreamingControlState({
            isGenerating: ports.isGenerating(),
            hasStreamingProcessor: Boolean(getActiveStreamingProcessor(ports)),
            isStopped: shouldPreferStoppedTerminal || Boolean(processor?.isStopped),
            isFinished: Boolean(processor?.isFinished),
            hasError: !shouldPreferStoppedTerminal && hasFailure,
            isRecovering: Boolean(recoveryUi?.recovery),
            recoveryStage: recoveryUi?.recovery?.stage ?? 'primary',
            activeMessageId,
            recoveryStatusLabel: recoveryStatusText || null,
            failureNoticeVisible: hasFailure,
        }),
    };
}

export function createMainChatGenerationTransportProjection(ports: any) {
    return {
        STREAMING_TRANSPORT_TERMINAL_PHASES,
        getMainChatRecoveryUiState: () => getMainChatRecoveryUiState(ports),
        getMainChatStreamingTransportStore: () => getMainChatStreamingTransportStore(ports),
        getMainChatQuietTransportStore: () => getMainChatQuietTransportStore(ports),
        rememberMainChatQuietTransportSnapshot: (snapshot: any) => rememberMainChatQuietTransportSnapshot(ports, snapshot),
        getMainChatQuietTransportBridgeState: () => getMainChatQuietTransportBridgeState(ports),
        isMainChatQuietTransportStopException,
        resetMainChatStreamingTransportTerminalSnapshot: () => resetMainChatStreamingTransportTerminalSnapshot(ports),
        rememberMainChatStreamingTransportTerminalSnapshot: (snapshot: any) => rememberMainChatStreamingTransportTerminalSnapshot(ports, snapshot),
        rememberMainChatStreamingTransportProcessorTerminal: (processor: any, phase: any) => rememberMainChatStreamingTransportProcessorTerminal(ports, processor, phase),
        rememberMainChatStreamingTransportVisibleTerminal: (phase: any, options: any) => rememberMainChatStreamingTransportVisibleTerminal(ports, phase, options),
        shouldPreferStoppedMainChatTerminalSnapshot: (phase: any) => shouldPreferStoppedMainChatTerminalSnapshot(ports, phase),
        getMainChatStreamingTransportBridgeState: () => getMainChatStreamingTransportBridgeState(ports),
        getMainChatGenerationControlBridgeState: (workspaceGeneration: any) => getMainChatGenerationControlBridgeState(ports, workspaceGeneration),
        getGenerationControlBridgeState: () => getMainChatGenerationControlBridgeState(ports, ports.getWorkspaceGeneration()),
    };
}
