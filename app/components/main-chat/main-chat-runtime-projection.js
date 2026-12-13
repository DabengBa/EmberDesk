import { createMainChatGenerationTransportProjection, streamingProcessor, findRegenerateTurnStart } from '/react/login/workspace/generation-compat.js';
import { createMainChatRowState } from '/react/login/workspace/chat.js';
import { animation_duration } from '/react/login/workspace/motion.js';
import { chat } from '/react/login/workspace/chat-state.js';
import { getStreamingControlState } from '/scripts/chat-streaming-control-state.js';
import { getMainChatStreamingTransportState } from '/scripts/main-chat-streaming-transport-state.js';
import { workspaceGeneration } from '../../lib/generation/runtime.js';

export function createMainChatRuntimeProjection(deps) {
    let reactMainChatProjectionCleared = false;

    const {
        mainChatMessageUiState,
        getMainChatMessageUiStateById,
        setMainChatMessageUiState,
        setMainChatMessageUiFlag,
        clearMainChatMessageUiState,
        setMainChatMessageActionsExpanded,
    } = createMainChatRowState(deps.scheduleMainChatMessageListPanelRefresh);

    let mainChatGenerationTransport;
    mainChatGenerationTransport = createMainChatGenerationTransportProjection({
        storage: globalThis,
        getMessageUiState: () => mainChatMessageUiState,
        getRecoveryUiState: () => mainChatGenerationTransport.getMainChatRecoveryUiState(),
        getStreamingProcessor: () => streamingProcessor,
        getChat: () => chat,
        isGenerating: () => document.body.dataset.generating === 'true',
        getWorkspaceGeneration: () => workspaceGeneration,
        findRegenerateTurnStart,
        getStreamingControlState,
        getStreamingTransportState: getMainChatStreamingTransportState,
        scheduleRefresh: () => deps.scheduleMainChatMessageListPanelRefresh(),
    });

    function writeReactMainChatProjectionCleared(value) {
        reactMainChatProjectionCleared = value;
    }

    function getSlideToggleOptions() {
        return {
            miliseconds: animation_duration * 1.5,
            transitionFunction: animation_duration > 0 ? 'ease-in-out' : 'step-start',
        };
    }

    return {
        get reactMainChatProjectionCleared() { return reactMainChatProjectionCleared; },
        writeReactMainChatProjectionCleared,
        mainChatMessageUiState,
        getMainChatMessageUiStateById,
        setMainChatMessageUiState,
        setMainChatMessageUiFlag,
        clearMainChatMessageUiState,
        setMainChatMessageActionsExpanded,
        mainChatGenerationTransport,
        rememberMainChatQuietTransportSnapshot: mainChatGenerationTransport.rememberMainChatQuietTransportSnapshot,
        isMainChatQuietTransportStopException: mainChatGenerationTransport.isMainChatQuietTransportStopException,
        resetMainChatStreamingTransportTerminalSnapshot: mainChatGenerationTransport.resetMainChatStreamingTransportTerminalSnapshot,
        rememberMainChatStreamingTransportProcessorTerminal: mainChatGenerationTransport.rememberMainChatStreamingTransportProcessorTerminal,
        rememberMainChatStreamingTransportVisibleTerminal: mainChatGenerationTransport.rememberMainChatStreamingTransportVisibleTerminal,
        getSlideToggleOptions,
    };
}
