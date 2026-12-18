import { substituteParams } from '/react/login/workspace/prompt-runtime.js';
import {
    createGenerationRecoveryActions,
    generation_started,
    is_send_press,
    setScrollLock,
    stopGeneration,
    sendTextareaMessage,
} from '/react/login/workspace/generation-compat.js';
import { publishWorkspaceMainChat, scheduleMainChatMessageListPanelRefresh } from '/react/login/workspace/main-chat.js';
import { characters, this_chid, getCurrentChatId } from '/react/login/workspace/characters.js';
import { createMainChatScrollWindow } from '/react/login/workspace/chat.js';
import { trimSpaces, copyText } from '../../lib/utils/index.ts';
import { CHAT_TRUNCATION } from '../../lib/constants.ts';
import { getRegexedString, regex_placement } from '/scripts/extensions/regex/engine.js';
import { t, translate } from '../../lib/i18n/runtime.ts';
import toastr from '../../compat/workspace-notifications.js';
import { getWorkspaceBulkDeleteController } from '/react/login/workspace/dialogue.js';
import { updateEditArrowClasses } from '/react/login/workspace/generation-service.js';
import { openWorkspaceShellCharacterLibrary } from '../../lib/characters/character-lifecycle-service.js';
import { chat, chat_metadata, getChatMetadataSession } from '/react/login/workspace/chat-state.js';
import { getComposerSnapshot } from '/scripts/main-chat-composer-service.js';
import { createWorkspacePanelCommandPort } from '/scripts/workspace-panel-host-controller.js';
import {
    WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS,
    createWorkspacePanelFallbackResult,
    createWorkspacePanelMountedResult,
} from '/scripts/workspace-panel-mount-contract.js';
import { getMainChatFailure, showMainChatFailure } from '/scripts/main-chat-failure.js';

import {
    replaceGenerationRecoveryMessage,
    scrollChatToBottom,
} from '/scripts/message-service.js';

import {
    loadEarlierChatMessages,
    deleteLastMessage as deleteLastMessageService,
    deleteMessage as deleteMessageService,
    selectChatGreeting,
} from '../../lib/chat/chat-ops-service.js';
import { buildMainChatBridgeState, ensureMainChatMessageListReactHost, cleanupMainChatMessageListReactHost } from './main-chat-runtime-bridge-state.js';
import { buildMainChatBridgeCommands } from './main-chat-runtime-bridge-commands.js';
import { createMainChatRuntimeViewCommands } from './main-chat-runtime-view-commands.js';
import { createMainChatRuntimeProjection } from './main-chat-runtime-projection.js';
import { installMainChatRuntimeMessageShellContext } from './main-chat-runtime-message-shell-context.js';
import { createMainChatRuntimeMessageCommands } from './main-chat-runtime-message-commands.js';
import { createMainChatRuntimeMessageUi } from './main-chat-runtime-message-ui.js';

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
    getChatElement: () => chatRoot,
    getChatMessageCommands: () => getChatMessageCommands(),
    getMainChatMessageUiState: () => mainChatMessageUiState,
    mountMessageList: (...args) => mountReactMainChatMessageListPanel(...args),
    scrollChatToBottom: (...args) => scrollChatToBottom(...args),
    closeMessageEditor: (...args) => closeMessageEditor(...args),
    isGenerating: () => Boolean(is_send_press),
    substituteParams: (...args) => substituteParams(...args),
    translate: (strings, ...values) => t(strings, ...values),
    updateEditArrowClasses: (...args) => updateEditArrowClasses(...args),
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
        addOneMessage: (...args) => messageOperations.addOneMessage(...args),
        getChatElement: () => chatRoot,
        getGenerationStarted: () => generation_started,
        getMesForShowdownParse: () => mesForShowdownParse,
        setMesForShowdownParse: value => { mesForShowdownParse = value; },
        mountMessageList: (...args) => mountReactMainChatMessageListPanel(...args),
        scheduleRefresh: (...args) => scheduleMainChatMessageListPanelRefresh(...args),
        saveImageToMessage: (...args) => saveImageToMessage(...args),
    });
}

const mainChatScrollWindow = createMainChatScrollWindow({
    getCurrentChatId,
    isReactPanelEnabled: () => Boolean(getWorkspaceReactFeatures()?.reactPanels?.mainChatMessageList),
    chatTruncation: CHAT_TRUNCATION,

});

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

async function runMainChatVisibleGenerationAction({ kind, messageId: _messageId } = {}) {
    switch (kind) {
        case 'submitComposer':
            await sendTextareaMessage();
            break;
        default:
            console.warn('Unknown main-chat visible generation action', kind);
    }
}

async function executeMainChatVisibleGenerationAction({ kind, messageId } = {}) {
    switch (kind) {
        case 'submitComposer':
            return await sendTextareaMessage();
        case 'regenerate':
            return await regenerateLastReply();
        default:
            return await runMainChatVisibleGenerationAction({ kind, messageId });
    }
}

function runMainChatVisibleMessageActionsShellAction({ kind, messageId } = {}) {
    switch (kind) {
        case 'open': {
            if (!Number.isInteger(messageId) || messageId < 0) {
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

const {
    reactMainChatProjectionCleared,
    writeReactMainChatProjectionCleared,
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
        getVisibleWindow: projectedChat => getMainChatReactVisibleWindow(projectedChat),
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
        getVisibleWindow: projected => getMainChatReactVisibleWindow(projected),
        get chat() { return chat; },
        getCurrentChatId,
        getChatMetadataSession,
        get chat_metadata() { return chat_metadata; },
        characters,
        get this_chid() { return this_chid; },
        getWorkspaceBulkDeleteController: (...args) => getWorkspaceBulkDeleteController(...args),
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
    const scroll = workspaceGenerationScroll;
    writeWorkspaceGenerationScroll(null);
    if (scroll) requestAnimationFrame(() => {
        if (scroll.contextKey !== getComposerSnapshot().contextKey || hasMainChatMessageListScrollRestore()) return;
        const container = document.getElementById('chat');
        if (container && !workspaceSendViewport && (scroll.explicit || container.scrollTop >= scroll.top - 2)) scrollChatToBottom();
    });
    return createWorkspacePanelMountedResult(kind);
}

export let mesForShowdownParse;

const chatRoot = document.getElementById('chat');

export const chatElement = chatRoot;

// Compatibility alias: callers that still name load-earlier as showMoreMessages
// resolve to the same implementation and default-argument semantics.
export { loadEarlierChatMessages as showMoreMessages };

const generationRecoveryActions = createGenerationRecoveryActions({
    getChat: () => chat,
    setMessageUiState: (messageId, state) => setMainChatMessageUiState(messageId, state),
    clearMessageUiState: messageId => clearMainChatMessageUiState(messageId),
    scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh(),
    mountMessageList: () => mountReactMainChatMessageListPanel(),
    replaceRecoveryMessage: replaceGenerationRecoveryMessage,
    t,
});

function clearGenerationAutoRecoveryStatus(messageId) {
    return generationRecoveryActions.clearGenerationAutoRecoveryStatus(messageId);
}

function showGenerationAutoRecoveryStatus(messageId, status, recoveryStage = 'primary') {
    return generationRecoveryActions.showGenerationAutoRecoveryStatus(messageId, status, recoveryStage);
}

function clearGenerationAttemptMessage(messageId) {
    return generationRecoveryActions.clearGenerationAttemptMessage(messageId);
}

function isAssistantRecoveryMessageId(messageId) {
    return generationRecoveryActions.isAssistantRecoveryMessageId(messageId);
}

async function replaceAssistantRecoveryMessage(messageId, options) {
    return generationRecoveryActions.replaceAssistantRecoveryMessage(messageId, options);
}

const { getGenerationLifecycleStatusLabels } = generationRecoveryActions;

function showGenerationFailureRecovery(messageId) {
    return generationRecoveryActions.showGenerationFailureRecovery(messageId);
}

/**
 * Visually updates all chat messages including and after index by removing them, then adding them.
 * @param {object} [options] Options
 * @param {ChatMessage[]} [options.targetChat=chat] All messages in chat before startIndex will remain unchanged.
 * @param {Number} [options.startIndex=0] Everything including and after startIndex will be replaced.
 * @param {Boolean} [options.fade=true] Kept for API compatibility; no longer used.
 */
export async function redisplayChat(_options = {}) {
    void mountReactMainChatMessageListPanel();
}

export async function deleteLastMessage() {
    return await deleteLastMessageService();
}

/** Deletes a message, optionally asking for confirmation. */
export async function deleteMessage(id, askConfirmation = false) {
    return await deleteMessageService(id, askConfirmation);
}

const messageCommands = createMainChatRuntimeMessageCommands({
    getRegexedString: (...args) => getRegexedString(...args),
    regexPlacement: regex_placement,
    substituteParams: (...args) => substituteParams(...args),
    trimSpaces: (...args) => trimSpaces(...args),
    isGenerating: () => Boolean(is_send_press),
    isBlocked: () => greetingSelectionPending,
    getUiStates: () => mainChatMessageUiState,
    getUiState: id => mainChatMessageUiState.get(String(id)),
    setUiState: (id, patch) => setMainChatMessageUiState(id, patch),
    scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh(),
    visibleStartIndices: mainChatVisibleStartIndices,
    mountMessageList: (...args) => mountReactMainChatMessageListPanel(...args),
    scrollChatToBottom: (...args) => scrollChatToBottom(...args),
    copyText: (...args) => copyText(...args),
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
    getChatElement: () => chatElement,
    setMainChatMessageUiFlag: (...args) => setMainChatMessageUiFlag(...args),
    setMainChatMessageUiState: (...args) => setMainChatMessageUiState(...args),
});

const {
    flashComposerSendBlocked,
    removeLastMessage,
    setInContextMessages,
    saveImageToMessage,
} = messageUi;

/** Opens a message editor through the shared command boundary. */
export async function messageEdit(messageId) {
    return getChatMessageCommands().startMessageEdit(messageId);
}

export function updateViewMessageIds(startIndex = null) {
    return getChatViewCommands().updateViewMessageIds(startIndex);
}

export function getFirstDisplayedMessageId() {
    return getChatViewCommands().getFirstDisplayedMessageId();
}

/**
 * Closes the message editor.
 * @param {'message'|'reasoning'|'all'} what What to close. Default is 'all'.
 */
export function closeMessageEditor(what = 'all') {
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
    reactMainChatProjectionCleared,
    writeReactMainChatProjectionCleared,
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
    chatRoot,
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
