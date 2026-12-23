import { substituteParams } from '../../lib/generation/prompt-runtime.js';
import {
    createGenerationRecoveryActions,
    generation_started,
    is_send_press,
    setScrollLock,
    stopGeneration,
    sendTextareaMessage,
} from '../../lib/generation/facade.js';
import { publishWorkspaceMainChat, scheduleMainChatMessageListPanelRefresh } from '../../lib/chat/main-chat-store.ts';
import { characters, this_chid, getCurrentChatId } from '../../lib/characters/workspace-characters.ts';
import { createMainChatScrollWindow } from '../../lib/chat/index.js';
import { trimSpaces, copyText } from '../../lib/utils/index.ts';
import { CHAT_TRUNCATION } from '../../lib/constants.ts';
import { getRegexedString, regex_placement } from '../../lib/regex/engine.ts';
import { t, translate } from '../../lib/i18n/runtime.ts';
import toastr from '../../lib/notifications.ts';
import { getWorkspaceBulkDeleteController } from '../../lib/chat/dialogue-store.ts';
import { updateEditArrowClasses } from '../../lib/generation/service.ts';
import { openWorkspaceShellCharacterLibrary } from '../../lib/characters/character-lifecycle-service.js';
import { chat, chat_metadata, getChatMetadataSession } from '../../stores/chat-store.ts';
import { getComposerSnapshot } from '../../stores/composer-store.ts';
import {
    createWorkspacePanelCommandPort,
    WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS,
    createWorkspacePanelFallbackResult,
    createWorkspacePanelMountedResult,
} from '../../lib/workspace/panel-host.ts';
import { getMainChatFailure, showMainChatFailure } from '../../lib/chat/runtime/main-chat-failure.ts';

import {
    replaceGenerationRecoveryMessage,
    scrollChatToBottom,
} from '../../lib/chat/messages/message-service.ts';

import {
    loadEarlierChatMessages,
    deleteLastMessage as deleteLastMessageService,
    deleteMessage as deleteMessageService,
    selectChatGreeting,
} from '../../lib/chat/chat-ops-service.js';
import { createMainChatRuntimeViewCommands } from './main-chat-runtime-view-commands.ts';
import { createMainChatRuntimeProjection, buildMainChatBridgeState, ensureMainChatMessageListReactHost, cleanupMainChatMessageListReactHost } from './main-chat-runtime-projection.ts';
import { installMainChatRuntimeMessageShellContext } from './main-chat-runtime-message-shell-context.ts';
import { createMainChatRuntimeMessageCommands, buildMainChatBridgeCommands } from './main-chat-runtime-message-commands.ts';
import { createMainChatRuntimeMessageUi, type ParsedImage } from './main-chat-runtime-message-ui.ts';

import {
    workspaceGenerationScroll,
    writeWorkspaceGenerationScroll,
    workspaceSendFailureToast,
    writeWorkspaceSendFailureToast,
    workspaceSendViewport,
    getFailedWorkspaceReply,
    generationCaller,
    greetingSelectionPending,
    writeGreetingSelectionPending,
    regenerateLastReply,
    continueLastReply,
} from '../../lib/generation/runtime.js';

const viewCommandsContext = {
    getChatElement: () => getChatRoot(),
    getChatMessageCommands: () => getChatMessageCommands(),
    getMainChatMessageUiState: () => mainChatMessageUiState,
    mountMessageList: (..._args: unknown[]) => mountReactMainChatMessageListPanel(),
    scrollChatToBottom: (...args: unknown[]) => (scrollChatToBottom as (...a: unknown[]) => unknown)(...args),
    closeMessageEditor: (what?: 'message' | 'reasoning' | 'all') => closeMessageEditor(what),
    isGenerating: () => Boolean(is_send_press),
    substituteParams: (...args: unknown[]) => (substituteParams as (...a: unknown[]) => string)(...args),
    translate: (strings: TemplateStringsArray, ...values: unknown[]) => t(strings, ...values),
    updateEditArrowClasses: (...args: unknown[]) => (updateEditArrowClasses as (...a: unknown[]) => unknown)(...args),
};
const viewCommands = createMainChatRuntimeViewCommands(viewCommandsContext);

const {
    messageEditDeleteCommands,
    getChatViewCommands,
    messageOperations,
    closeWorkspaceChildSlotHost,
    installMainChatPresentation,
    getWorkspaceReactFeatures,
} = viewCommands;

export function installMessageRuntime() {
    installMainChatRuntimeMessageShellContext({
        getChatMessageCommands: () => getChatMessageCommands(),
        addOneMessage: (...args: unknown[]) => (messageOperations.addOneMessage as (...a: unknown[]) => unknown)(...args),
        getChatElement: () => getChatRoot(),
        getGenerationStarted: () => generation_started,
        getMesForShowdownParse: () => mesForShowdownParse,
        setMesForShowdownParse: (value: unknown) => { mesForShowdownParse = value; },
        mountMessageList: (..._args: unknown[]) => mountReactMainChatMessageListPanel(),
        scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh(),
        saveImageToMessage: (...args: unknown[]) => saveImageToMessage(
            args[0] as ParsedImage,
            args[1] as Record<string, unknown> | null | undefined,
        ),
    });
}

const mainChatScrollWindow = createMainChatScrollWindow({
    getCurrentChatId,
    isReactPanelEnabled: () => Boolean(getWorkspaceReactFeatures()?.reactPanels?.mainChatMessageList),
    chatTruncation: CHAT_TRUNCATION,
} as Parameters<typeof createMainChatScrollWindow>[0]);

const {
    mainChatVisibleStartIndices,
    deleteMainChatMessageListScrollSnapshot,
    queueMainChatMessageListScrollRestore,
    hasMainChatMessageListScrollRestore,
    getMainChatMessageListScrollRestoreSnapshot,
    getMainChatDistanceFromEnd,
    scheduleMainChatMessageListScrollRestore,
    persistMainChatMessageListScrollSnapshotBeforeClear,
    getMainChatReactVisibleWindow,
} = mainChatScrollWindow;

interface MainChatVisibleAction {
    kind?: string;
    messageId?: number;
}

async function runMainChatVisibleGenerationAction({ kind, messageId: _messageId }: MainChatVisibleAction = {}) {
    switch (kind) {
        case 'submitComposer':
            await sendTextareaMessage();
            break;
        default:
            console.warn('Unknown main-chat visible generation action', kind);
    }
}

async function executeMainChatVisibleGenerationAction({ kind, messageId }: MainChatVisibleAction = {}) {
    switch (kind) {
        case 'submitComposer':
            return await sendTextareaMessage();
        case 'regenerate':
            return await regenerateLastReply();
        default:
            return await runMainChatVisibleGenerationAction({ kind, messageId });
    }
}

function runMainChatVisibleMessageActionsShellAction({ kind, messageId }: MainChatVisibleAction = {}) {
    switch (kind) {
        case 'open': {
            if (typeof messageId !== 'number' || !Number.isInteger(messageId) || messageId < 0) {
                return;
            }
            setMainChatMessageActionsExpanded(messageId, true);
            break;
        }
        case 'close':
            setMainChatMessageActionsExpanded(null, false);
            break;
        default:
            console.warn('Unknown main-chat visible message actions shell action', kind);
    }
}

const mainChatRuntimeProjection = createMainChatRuntimeProjection({
    getMainChatReactVisibleWindow,
    getMainChatMessageListScrollRestoreSnapshot,
    scheduleMainChatMessageListPanelRefresh,
    t,
});

export let reactMainChatProjectionCleared = mainChatRuntimeProjection.reactMainChatProjectionCleared;

export function writeReactMainChatProjectionCleared(value: boolean) {
    const result = mainChatRuntimeProjection.writeReactMainChatProjectionCleared(value);
    reactMainChatProjectionCleared = mainChatRuntimeProjection.reactMainChatProjectionCleared;
    return result;
}

const {
    mainChatMessageUiState,
    getMainChatMessageUiStateById,
    setMainChatMessageUiState,
    setMainChatMessageUiFlag,
    clearMainChatMessageUiState,
    setMainChatMessageActionsExpanded,
    mainChatGenerationTransport,
    rememberMainChatQuietTransportSnapshot,
    isMainChatQuietTransportStopException,
    resetMainChatStreamingTransportTerminalSnapshot,
    rememberMainChatStreamingTransportProcessorTerminal,
    rememberMainChatStreamingTransportVisibleTerminal,
    getSlideToggleOptions,
} = mainChatRuntimeProjection;

function bridgeStateDeps() {
    return {
        getGenerationControlBridgeState: () => mainChatGenerationTransport.getGenerationControlBridgeState(),
        getStreamingTransportBridgeState: () => mainChatGenerationTransport.getMainChatStreamingTransportBridgeState(),
        getQuietTransportBridgeState: () => mainChatGenerationTransport.getMainChatQuietTransportBridgeState(),
        getMessageUiStateById: getMainChatMessageUiStateById,
        getVisibleWindow: (projectedChat: unknown[]) => getMainChatReactVisibleWindow(projectedChat),
        getScrollRestoreSnapshot: () => getMainChatMessageListScrollRestoreSnapshot(),
        isProjectionCleared: () => mainChatRuntimeProjection.reactMainChatProjectionCleared,
    };
}

function bridgeCommandsDeps() {
    return {
        getChatMessageCommands,
        trackMainChatEdit,
        executeMainChatVisibleGenerationAction,
        runMainChatVisibleMessageActionsShellAction,
        setScrollLock,
        greetingDeps: () => ({ greetingSelectionPending, generationCaller }),
        writeGreetingSelectionPending,
        selectChatGreeting,
        loadEarlierChatMessages,
        isProjectionCleared: () => mainChatRuntimeProjection.reactMainChatProjectionCleared,
        getVisibleWindow: (projected: unknown[]) => getMainChatReactVisibleWindow(projected),
        get chat() { return chat; },
        getCurrentChatId,
        getChatMetadataSession,
        get chat_metadata() { return chat_metadata; },
        characters,
        get this_chid() { return this_chid; },
        getWorkspaceBulkDeleteController: () => getWorkspaceBulkDeleteController(),
        openWorkspaceShellCharacterLibrary,
        getFailedWorkspaceReply,
        get workspaceSendFailureToast() { return workspaceSendFailureToast; },
        toastr,
        writeWorkspaceSendFailureToast,
        continueLastReply,
        sendTextareaMessage,
        getComposerSnapshot,
        stopGeneration,
        createWorkspacePanelCommandPort,
        mount: () => mountReactMainChatMessageListPanel(),
        t,
    };
}

async function mountReactMainChatMessageListPanel() {
    const kind = 'mainChatMessageList';
    if (!getWorkspaceReactFeatures().reactPanels[kind]) {
        cleanupMainChatMessageListReactHost();
        return createWorkspacePanelFallbackResult(kind, WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS.FEATURE_DISABLED);
    }
    const host = ensureMainChatMessageListReactHost();
    if (!host) return createWorkspacePanelFallbackResult(kind, WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS.MISSING_CONTAINER);
    const failure = getMainChatFailure(host);
    try {
        publishWorkspaceMainChat(buildMainChatBridgeState(bridgeStateDeps()), buildMainChatBridgeCommands(bridgeCommandsDeps()), failure);
    } catch (error) {
        console.warn('React main chat snapshot failed.', error);
        showMainChatFailure(host, translate('Could not load chat data. Try reloading the page.'));
        return createWorkspacePanelFallbackResult(kind, WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS.MOUNT_FAILED);
    }
    scheduleMainChatMessageListScrollRestore();
    const scroll = workspaceGenerationScroll as { contextKey?: unknown; explicit?: boolean; top: number } | null;
    writeWorkspaceGenerationScroll(null);
    if (scroll) requestAnimationFrame(() => {
        if (scroll.contextKey !== getComposerSnapshot().contextKey || hasMainChatMessageListScrollRestore()) return;
        const container = document.getElementById('chat');
        if (container && !workspaceSendViewport && (scroll.explicit || container.scrollTop >= scroll.top - 2)) scrollChatToBottom();
    });
    return createWorkspacePanelMountedResult(kind);
}

export let mesForShowdownParse: unknown;

export function getChatRoot() {
    return document.getElementById('chat');
}

// Compatibility alias: callers that still name load-earlier as showMoreMessages
// resolve to the same implementation and default-argument semantics.
export { loadEarlierChatMessages as showMoreMessages };

const generationRecoveryActions = createGenerationRecoveryActions({
    getChat: () => chat,
    setMessageUiState: (messageId: number, state: Record<string, unknown>) => setMainChatMessageUiState(messageId, state),
    clearMessageUiState: (messageId: number) => clearMainChatMessageUiState(messageId),
    scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh(),
    mountMessageList: () => mountReactMainChatMessageListPanel(),
    replaceRecoveryMessage: replaceGenerationRecoveryMessage,
    t,
});

function clearGenerationAutoRecoveryStatus(messageId: number) {
    return generationRecoveryActions.clearGenerationAutoRecoveryStatus(messageId);
}

function showGenerationAutoRecoveryStatus(messageId: number, status: unknown, recoveryStage = 'primary') {
    return generationRecoveryActions.showGenerationAutoRecoveryStatus(messageId, status, recoveryStage);
}

function clearGenerationAttemptMessage(messageId: number) {
    return generationRecoveryActions.clearGenerationAttemptMessage(messageId);
}

function isAssistantRecoveryMessageId(messageId: number) {
    return generationRecoveryActions.isAssistantRecoveryMessageId(messageId);
}

async function replaceAssistantRecoveryMessage(messageId: number, options?: Record<string, unknown>) {
    return generationRecoveryActions.replaceAssistantRecoveryMessage(messageId, options);
}

const { getGenerationLifecycleStatusLabels } = generationRecoveryActions;

function showGenerationFailureRecovery(messageId: number) {
    return generationRecoveryActions.showGenerationFailureRecovery(messageId);
}

/**
 * Visually updates all chat messages including and after index by removing them, then adding them.
 */
export async function redisplayChat(_options: Record<string, unknown> = {}) {
    void mountReactMainChatMessageListPanel();
}

export async function deleteLastMessage() {
    return await deleteLastMessageService();
}

/** Deletes a message, optionally asking for confirmation. */
export async function deleteMessage(id: number, askConfirmation = false) {
    return await deleteMessageService(id, askConfirmation);
}

const messageCommands = createMainChatRuntimeMessageCommands({
    getRegexedString: (text, placement, options) => getRegexedString(text, placement, options),
    regexPlacement: regex_placement,
    substituteParams: (text) => substituteParams(text),
    trimSpaces: (text) => trimSpaces(text),
    isGenerating: () => Boolean(is_send_press),
    isBlocked: () => greetingSelectionPending,
    getUiStates: () => mainChatMessageUiState,
    getUiState: id => mainChatMessageUiState.get(String(id)),
    setUiState: (id, patch) => setMainChatMessageUiState(id, patch),
    scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh(),
    visibleStartIndices: mainChatVisibleStartIndices,
    mountMessageList: (..._args: unknown[]) => mountReactMainChatMessageListPanel(),
    scrollChatToBottom: (...args: unknown[]) => (scrollChatToBottom as (...a: unknown[]) => unknown)(...args),
    copyText: (text) => copyText(text),
    toastr,
    messageEditDeleteCommands,
    applyMessageEditText: (id, text) => messageEditDeleteCommands.applyMessageEditText(id, text),
});

const {
    pendingMainChatEdits,
    trackMainChatEdit,
    getChatMessageCommands,
    openMessageDelete,
} = messageCommands;

const messageUi = createMainChatRuntimeMessageUi({
    getChatElement: () => getChatRoot(),
    setMainChatMessageUiFlag: (flag, value) => setMainChatMessageUiFlag(flag, value),
    setMainChatMessageUiState: (messageId, patch) => setMainChatMessageUiState(messageId, patch),
});

const {
    flashComposerSendBlocked,
    removeLastMessage,
    setInContextMessages,
    saveImageToMessage,
} = messageUi;

/** Opens a message editor through the shared command boundary. */
export async function messageEdit(messageId: number) {
    return getChatMessageCommands().startMessageEdit(messageId);
}

export function updateViewMessageIds(startIndex: number | null = null) {
    return getChatViewCommands().updateViewMessageIds(startIndex as null | undefined);
}

export function getFirstDisplayedMessageId() {
    return getChatViewCommands().getFirstDisplayedMessageId();
}

/**
 * Closes the message editor.
 */
export function closeMessageEditor(what: 'message' | 'reasoning' | 'all' = 'all') {
    return getChatViewCommands().closeMessageEditor(what);
}

export {
    mainChatVisibleStartIndices,
    deleteMainChatMessageListScrollSnapshot,
    queueMainChatMessageListScrollRestore,
    hasMainChatMessageListScrollRestore,
    getMainChatDistanceFromEnd,
    persistMainChatMessageListScrollSnapshotBeforeClear,
    getMainChatReactVisibleWindow,
    getSlideToggleOptions,
    getWorkspaceReactFeatures,
    closeWorkspaceChildSlotHost,
    installMainChatPresentation,
    mainChatMessageUiState,
    setMainChatMessageUiFlag,
    clearMainChatMessageUiState,
    rememberMainChatQuietTransportSnapshot,
    isMainChatQuietTransportStopException,
    resetMainChatStreamingTransportTerminalSnapshot,
    rememberMainChatStreamingTransportProcessorTerminal,
    rememberMainChatStreamingTransportVisibleTerminal,
    mountReactMainChatMessageListPanel,
    clearGenerationAutoRecoveryStatus,
    showGenerationAutoRecoveryStatus,
    clearGenerationAttemptMessage,
    isAssistantRecoveryMessageId,
    replaceAssistantRecoveryMessage,
    getGenerationLifecycleStatusLabels,
    showGenerationFailureRecovery,
    flashComposerSendBlocked,
    removeLastMessage,
    setInContextMessages,
    openMessageDelete,
    pendingMainChatEdits,
    getChatMessageCommands,
};
