import { substituteParams, extractMessageBias, name1, getStoppingStrings, converter } from '/react/login/workspace/prompt-runtime.js';
import {
    createMainChatGenerationTransportProjection,
    createGenerationRecoveryActions,
    generation_started,
    streamingProcessor,
    is_send_press,
    setScrollLock,
    findRegenerateTurnStart,
    stopGeneration,
    sendTextareaMessage,
} from '/react/login/workspace/generation-compat.js';
import toastr from '/scripts/notifications.js';
import { getInstalledWorkspaceDrawerService } from '/react/login/workspace/drawer-domain.js';
import { getWorkspaceBulkDeleteController } from '/react/login/workspace/dialogue.js';
import {
    installMainChatPresentationRefresh,
    publishWorkspaceMainChat,
    scheduleMainChatMessageListPanelRefresh,
} from '/react/login/workspace/main-chat.js';
import { characters, this_chid, name2, default_user_avatar, getThumbnailUrl, getCurrentChatId } from '/react/login/workspace/characters.js';
import * as chatDomain from '/scripts/chat-domain.js';
import { createMainChatScrollWindow, createMainChatRowState } from '/react/login/workspace/chat.js';
import { settingsOwner } from '../../lib/settings/runtime.js';
import { moment, DOMPurify, hljs, SVGInject } from '/lib.js';
import { getMessageTimeStamp } from '/scripts/RossAscends-mods.js';
import { collapseNewlines, power_user } from '/scripts/power-user.js';
import { main_api } from '/scripts/openai.js';
import {
    delay,
    trimToEndSentence,
    timestampToMoment,
    isDataURL,
    escapeRegex,
    onlyUnique,
    humanFileSize,
    copyText,
    escapeHtml,
    saveBase64AsFile,
    uuidv4,
    canUseNegativeLookbehind,
    trimSpaces,
} from '/scripts/utils.js';
import { CHAT_TRUNCATION, default_avatar, MEDIA_SOURCE, MEDIA_TYPE, systemUserName, system_avatar } from '/scripts/constants.js';
import { applyCharacterTagsToMessageDivs } from '/scripts/tags.js';
import { getRegexedString, regex_placement } from '/scripts/extensions/regex/engine.js';
import { t, translate } from '/scripts/i18n.js';
import { getTokenCountAsync } from '/scripts/tokenizers.js';
import { decodeStyleTags, encodeStyleTags, normalizeStyleTagsForMarkdown } from '/scripts/chats.js';
import { POPUP_TYPE, Popup, callGenericPopup } from '/scripts/popup.js';
import { buildMainChatRowLifecycleContract, buildMainChatWindowingContract } from '/scripts/chat-message-render-descriptor.js';
import { buildMainChatSnapshotFromLegacyChat } from '/react/login/workspace/chat-render-model.js';
import {
    chat,
    chat_metadata,
    isChatSaving,
    getChatMetadataSession,
    editedMessageId as this_edit_mes_id,
    setEditedMessageId,
} from '/react/login/workspace/chat-state.js';
import { getStreamingControlState } from '/scripts/chat-streaming-control-state.js';
import { getMainChatComposerState } from '/scripts/main-chat-composer-state.js';
import { getComposerValue, getComposerSnapshot } from '/scripts/main-chat-composer-service.js';
import { getMainChatStreamingTransportState } from '/scripts/main-chat-streaming-transport-state.js';
import { buildGreetingOptions, canSwitchGreeting } from '/scripts/main-chat-greetings.js';
import { transitionOpacity } from '/scripts/chat-ui-motion.js';
import { ToolManager } from '/scripts/tool-calling.js';
import { PromptReasoning, updateReasoningUI } from '/scripts/reasoning.js';
import { event_types, eventSource } from '/scripts/events.js';
import { animation_duration } from '/react/login/workspace/motion.js';
import { AudioPlayer } from '/scripts/audio-player.js';
import { createWorkspacePanelCommandPort } from '/scripts/workspace-panel-host-controller.js';
import {
    WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS,
    createWorkspacePanelFallbackResult,
    createWorkspacePanelMountedResult,
} from '/scripts/workspace-panel-mount-contract.js';
import { getMainChatFailure, showMainChatFailure } from '/scripts/main-chat-failure.js';
import { updateEditArrowClasses } from '/react/login/workspace/generation-service.js';
import { openWorkspaceShellCharacterLibrary } from '/scripts/character-lifecycle-service.js';
import {
    formatGenerationTimer,
    getMediaDisplay,
    messageFormatting,
    replaceGenerationRecoveryMessage,
    scrollChatToBottom,
} from '/scripts/message-service.js';
import { registerMessageShellContext } from '/scripts/message-shell-context.js';
import { createChatMessageCommands } from '/scripts/chat-message-commands.js';
import { createChatMessageRowCommands } from '/scripts/chat-message-row-commands.js';
import { isCharacterExternalMediaAllowed } from '/scripts/external-media-policy.js';
import {
    getCurrentChatGenerationTarget,
    loadEarlierChatMessages,
    deleteLastMessage as deleteLastMessageService,
    deleteMessage as deleteMessageService,
    saveChatConditional,
    saveChatDebounced,
    selectChatGreeting,
} from '/scripts/chat-ops-service.js';
import { getChatMemoryDisplayItems } from '/scripts/chat-memory-service.js';

import {
    itemizedPrompts,
    workspaceGenerationScroll,
    writeWorkspaceGenerationScroll,
    workspaceSendFailureToast,
    writeWorkspaceSendFailureToast,
    workspaceSendViewport,
    getWorkspaceSendReplyViewport,
    getFailedWorkspaceReply,
    workspaceGeneration,
    generationCaller,
    greetingSelectionPending,
    writeGreetingSelectionPending,
    regenerateLastReply,
    continueLastReply,
    removeMacros,
    getGeneratingApi,
    getGeneratingModel,
} from '../../lib/generation/runtime.js';

const messageEditDeleteCommands = chatDomain.createMessageEditDeleteCommands({
    getChat: () => chat,
    regexPlacement: regex_placement,
    regexEdit: (text, placement, options) => getRegexedString(text, placement, options),
    extractMessageBias,
    substitute: text => substituteParams(text),
    removeMacros: (...args) => removeMacros(...args),
    closeMessageEditor: (...args) => closeMessageEditor(...args),
    isGenerating: () => Boolean(is_send_press),
    getBulkDeleteController: getWorkspaceBulkDeleteController,
    translate: (strings, ...values) => t(strings, ...values),
    getMetadata: () => chat_metadata,
});

const chatViewState = {
    get this_edit_mes_id() { return this_edit_mes_id; },
    get mainChatMessageUiState() { return mainChatMessageUiState; },
};

let chatViewCommands;

function getChatViewCommands() {
    chatViewCommands ??= chatDomain.createChatViewCommands({
        document,
        getChatElement: () => chatRoot,
        getFirstDisplayedMessageId: () => getFirstDisplayedMessageId(),
        updateEditArrowClasses: (...args) => updateEditArrowClasses(...args),
        getChatMessageCommands: () => getChatMessageCommands(),
        state: chatViewState,
        saveChatConditional: (...args) => saveChatConditional(...args),
    });
    return chatViewCommands;
}

const messageOperations = chatDomain.createMessageOperations({
    mountReactMainChatMessageListPanel: (...args) => mountReactMainChatMessageListPanel(...args),
    scrollChatToBottom: (...args) => scrollChatToBottom(...args),
});

export function getWorkspaceReactFeatures() {
    return {
        reactPages: {
            settings: true,
        },
        reactPanels: {
            mainChatMessageList: true,
            worldInfo: true,
            characterAuthoring: true,
        },
    };
}

export function installMessageRuntime() {
    registerMessageShellContext({
        getChatMessageCommands: () => getChatMessageCommands(),
        addOneMessage: (...args) => messageOperations.addOneMessage(...args),
        saveChatDebounced: (...args) => saveChatDebounced(...args),
        state: {
            get chat() { return chat; },
            get chat_metadata() { return chat_metadata; },
            get characters() { return characters; },
            get chatElement() { return chatRoot; },
            get converter() { return converter; },
            get default_avatar() { return default_avatar; },
            get default_user_avatar() { return default_user_avatar; },
            get generation_started() { return generation_started; },
            get main_api() { return main_api; },
            get mesForShowdownParse() { return mesForShowdownParse; },
            set mesForShowdownParse(value) { mesForShowdownParse = value; },

            get name1() { return name1; },
            get name2() { return name2; },
            get systemUserName() { return systemUserName; },
            get system_avatar() { return system_avatar; },
            get this_chid() { return this_chid; },
            get itemizedPrompts() { return itemizedPrompts; },
            get power_user() { return power_user; },

            get PromptReasoning() { return PromptReasoning; },
            get DOMPurify() { return DOMPurify; },
            get SVGInject() { return SVGInject; },
            get hljs() { return hljs; },
            get moment() { return moment; },
            get AudioPlayer() { return AudioPlayer; },
            get regex_placement() { return regex_placement; },
        },
        getRegexedString: (...args) => getRegexedString(...args),
        t: (strings, ...values) => t(strings, ...values),
        applyCharacterTagsToMessageDivs: (...args) => applyCharacterTagsToMessageDivs(...args),
        canUseNegativeLookbehind: (...args) => canUseNegativeLookbehind(...args),
        collapseNewlines: (...args) => collapseNewlines(...args),
        copyText: (...args) => copyText(...args),
        decodeStyleTags: (...args) => decodeStyleTags(...args),
        delay: (...args) => delay(...args),
        encodeStyleTags: (...args) => encodeStyleTags(...args),
        normalizeStyleTagsForMarkdown: (...args) => normalizeStyleTagsForMarkdown(...args),
        escapeHtml: (...args) => escapeHtml(...args),
        escapeRegex: (...args) => escapeRegex(...args),
        getGeneratingApi: (...args) => getGeneratingApi(...args),
        getGeneratingModel: (...args) => getGeneratingModel(...args),
        getMessageTimeStamp: (...args) => getMessageTimeStamp(...args),
        getStoppingStrings: (...args) => getStoppingStrings(...args),
        getThumbnailUrl: (...args) => getThumbnailUrl(...args),
        getTokenCountAsync: (...args) => getTokenCountAsync(...args),
        humanFileSize: (...args) => humanFileSize(...args),
        isDataURL: (...args) => isDataURL(...args),

        mountReactMainChatMessageListPanel: (...args) => mountReactMainChatMessageListPanel(...args),
        onlyUnique: (...args) => onlyUnique(...args),
        saveBase64AsFile: (...args) => saveBase64AsFile(...args),
        saveImageToMessage: (...args) => saveImageToMessage(...args),
        scheduleMainChatMessageListPanelRefresh: (...args) => scheduleMainChatMessageListPanelRefresh(...args),
        substituteParams: (...args) => substituteParams(...args),
        timestampToMoment: (...args) => timestampToMoment(...args),
        trimToEndSentence: (...args) => trimToEndSentence(...args),
        updateEditArrowClasses: (...args) => updateEditArrowClasses(...args),
        updateReasoningUI: (...args) => updateReasoningUI(...args),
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
    getMainChatRenderableMessageRows,
    getMainChatDistanceFromEnd,
    scheduleMainChatMessageListScrollRestore,
    persistMainChatMessageListScrollSnapshotBeforeClear,
    getMainChatReactVisibleWindow,
} = mainChatScrollWindow;

let reactMainChatProjectionCleared = false;

const { mainChatMessageUiState, getMainChatMessageUiStateById, setMainChatMessageUiState, setMainChatMessageUiFlag, clearMainChatMessageUiState, setMainChatMessageActionsExpanded } = createMainChatRowState(scheduleMainChatMessageListPanelRefresh);

const workspaceDrawerService = getInstalledWorkspaceDrawerService();

export function closeWorkspaceChildSlotHost(hostId, { force = false } = {}) {
    return workspaceDrawerService.close(hostId, { force });
}

function getMainChatMessageListScrollSnapshotStore() {
    if (!(globalThis.__emberDeskMainChatMessageListScrollSnapshots instanceof Map)) {
        globalThis.__emberDeskMainChatMessageListScrollSnapshots = new Map();
    }

    return globalThis.__emberDeskMainChatMessageListScrollSnapshots;
}

export function installMainChatPresentation() {
    installMainChatPresentationRefresh(mountReactMainChatMessageListPanel);
}

const mainChatGenerationTransport = createMainChatGenerationTransportProjection({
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
    scheduleRefresh: () => scheduleMainChatMessageListPanelRefresh(),
});

function getMainChatRecoveryUiState() {
    return mainChatGenerationTransport.getMainChatRecoveryUiState();
}

function getMainChatGenerationControlBridgeState() {
    return mainChatGenerationTransport.getGenerationControlBridgeState();
}

function getMainChatStreamingTransportStore() {
    return mainChatGenerationTransport.getMainChatStreamingTransportStore();
}

function getMainChatQuietTransportStore() {
    return mainChatGenerationTransport.getMainChatQuietTransportStore();
}

function rememberMainChatQuietTransportSnapshot(snapshot) {
    return mainChatGenerationTransport.rememberMainChatQuietTransportSnapshot(snapshot);
}

function getMainChatQuietTransportBridgeState() {
    return mainChatGenerationTransport.getMainChatQuietTransportBridgeState();
}

function isMainChatQuietTransportStopException(exception) {
    return mainChatGenerationTransport.isMainChatQuietTransportStopException(exception);
}

function resetMainChatStreamingTransportTerminalSnapshot() {
    return mainChatGenerationTransport.resetMainChatStreamingTransportTerminalSnapshot();
}

function rememberMainChatStreamingTransportTerminalSnapshot(snapshot) {
    return mainChatGenerationTransport.rememberMainChatStreamingTransportTerminalSnapshot(snapshot);
}

function rememberMainChatStreamingTransportProcessorTerminal(processor, phase) {
    return mainChatGenerationTransport.rememberMainChatStreamingTransportProcessorTerminal(processor, phase);
}

function rememberMainChatStreamingTransportVisibleTerminal(phase, options = {}) {
    return mainChatGenerationTransport.rememberMainChatStreamingTransportVisibleTerminal(phase, options);
}

function shouldPreferStoppedMainChatTerminalSnapshot(currentPhase = null) {
    return mainChatGenerationTransport.shouldPreferStoppedMainChatTerminalSnapshot(currentPhase);
}

function getMainChatStreamingTransportBridgeState() {
    return mainChatGenerationTransport.getMainChatStreamingTransportBridgeState();
}

function getMainChatComposerActiveContext() {
    if (this_chid !== undefined) {
        return 'character';
    }

    return typeof name2 === 'string' && name2.trim() ? 'assistant' : 'none';
}

function getMainChatComposerBridgeState() {
    const textarea = document.getElementById('send_textarea');
    const sendButton = document.getElementById('send_but');
    const activeContext = getMainChatComposerActiveContext();
    const composer = getComposerSnapshot();
    const valueLength = composer.value.length;
    const hasBackendConnection = settingsOwner.getOnlineStatus() !== 'no_connection';
    const isGenerating = workspaceGeneration.busy() || document.body.dataset.generating === 'true';
    const isDisabled = textarea?.disabled === true || sendButton?.disabled === true || !hasBackendConnection;

    return getMainChatComposerState({
        valueLength: valueLength,
        hasValue: valueLength > 0,
        canSubmit: valueLength > 0 && hasBackendConnection && !isDisabled && !isGenerating && activeContext !== 'none',
        isFocused: composer.focused,
        isDisabled: isDisabled,
        isGenerating: isGenerating,
        activeContext: getMainChatComposerActiveContext(),
    });
}

function ensureMainChatMessageListReactHost() {
    const chatContainer = document.getElementById('chat');
    if (!chatContainer) {
        return null;
    }

    chatContainer.dataset.reactMainChatOwner = 'react';
    const sendForm = document.getElementById('send_form');
    const nonQrFormItems = document.getElementById('nonQRFormItems');
    if (sendForm instanceof HTMLElement) {
        sendForm.dataset.mainChatComposerOwner = 'react';
    }
    if (nonQrFormItems instanceof HTMLElement) {
        nonQrFormItems.dataset.mainChatComposerOwner = 'react';
    }
    return chatContainer;
}

function cleanupMainChatMessageListReactHost() {
    const chatContainer = document.getElementById('chat');
    if (chatContainer) {
        delete chatContainer.dataset.reactMainChatOwner;
        for (const key of [
            'mainChatStreamingTransportPhase',
            'mainChatStreamingTransportTokens',
            'mainChatStreamingTransportMessageId',
            'mainChatStreamingTransportFallback',
            'mainChatGenerationControlPhase',
            'mainChatComposerLength',
            'mainChatComposerEmpty',
            'mainChatComposerCanSubmit',
            'mainChatComposerFocused',
            'mainChatComposerDisabled',
            'mainChatComposerGenerating',
            'mainChatComposerContext',
        ]) {
            delete chatContainer.dataset[key];
        }
    }
    document.getElementById('send_form')?.removeAttribute('data-main-chat-composer-owner');
    document.getElementById('nonQRFormItems')?.removeAttribute('data-main-chat-composer-owner');
}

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

function syncMainChatRuntimeDiagnostics(chatContainer, {
    generationControl,
    composer,
    streamingTransport,
} = {}) {
    if (!(chatContainer instanceof HTMLElement)) {
        return;
    }

    const diagnostics = {
        mainChatStreamingTransportPhase: streamingTransport?.phase ?? 'idle',
        mainChatStreamingTransportTokens: streamingTransport?.observedTokenCount ?? 0,
        mainChatStreamingTransportMessageId: streamingTransport?.activeMessageId ?? '',
        mainChatStreamingTransportFallback: streamingTransport?.fromFallbackAttempt === true,
        mainChatGenerationControlPhase: generationControl?.phase ?? 'idle',
        mainChatComposerLength: composer?.valueLength ?? 0,
        mainChatComposerEmpty: composer?.isEmpty === true,
        mainChatComposerCanSubmit: composer?.canSubmit === true,
        mainChatComposerFocused: composer?.isFocused === true,
        mainChatComposerDisabled: composer?.isDisabled === true,
        mainChatComposerGenerating: composer?.isGenerating === true,
        mainChatComposerContext: composer?.activeContext ?? 'none',
    };

    for (const [key, value] of Object.entries(diagnostics)) {
        chatContainer.dataset[key] = String(value);
    }
}

function getMainChatMessageListReactBridgeState() {
    const chatContainer = document.getElementById('chat');
    const generationControl = getMainChatGenerationControlBridgeState();
    const composer = getMainChatComposerBridgeState();
    const streamingTransport = getMainChatStreamingTransportBridgeState();
    let runView = workspaceGeneration.display();
    // Once reconciliation has installed the saved turn, do not project its optimistic copy.
    if (runView?.reconciling && getCurrentChatGenerationTarget()?.version === runView.run.version) {
        runView = null;
    }
    const regenerating = runView?.kind === 'regenerate';
    const continuing = runView?.kind === 'continue';
    const continuedReply = continuing ? chat.at(-1) : null;
    const keptMessages = regenerating ? chat.slice(0, findRegenerateTurnStart(chat)) : continuing ? chat.slice(0, -1) : chat;
    const failedReply = !runView && getFailedWorkspaceReply();
    const waiting = runView?.waiting && !runView.text;
    const showAssistant = regenerating || waiting || runView?.text || continuing;
    const assistant = runView && showAssistant ? (runView.assistantRow ??= continuedReply ? { ...continuedReply } : { name: name2, mes: '', is_user: false, extra: {} }) : null;
    if (assistant) assistant.mes = (continuedReply?.mes ?? '') + runView.text;
    const projectedChat = reactMainChatProjectionCleared ? [] : runView ? [
        ...keptMessages,
        ...(runView.kind === 'send' && !runView.discovered ? [runView.userRow ??= { name: name1, mes: runView.pendingText, is_user: true, extra: {} }] : []),
        ...(!continuing && runView.invocations?.length ? [ToolManager.createToolInvocationMessage(runView.invocations)] : []),
        ...(assistant ? [assistant] : []),
    ] : failedReply && failedReply.kind !== 'continue' ? [...chat, { name: name2, mes: '', is_user: false, extra: {} }] : chat;
    const messageUiById = getMainChatMessageUiStateById();
    if (runView || failedReply) {
        // The synthetic rows reuse the old tail's numeric positions, not its UI state.
        for (let i = keptMessages.length; i < projectedChat.length; i++) messageUiById[i] = {};
        const last = messageUiById[projectedChat.length - 1];
        if (assistant && last) {
            if (regenerating && (!runView.reconciling || !runView.text)) last.regenerationStatus = t`Regenerating…`;
            else if (waiting) last.regenerationStatus = t`Waiting for reply…`;
        }
        if (failedReply && projectedChat.length) (messageUiById[projectedChat.length - 1] ??= {}).replyRetryAvailable = true;
    }
    const visibleWindow = getMainChatReactVisibleWindow(projectedChat);
    const visibleMessageIds = visibleWindow.visibleMessageIds;
    const replyViewport = getWorkspaceSendReplyViewport(runView, assistant);
    syncMainChatRuntimeDiagnostics(chatContainer, {
        generationControl,
        composer,
        streamingTransport,
    });
    const mainChatSnapshot = buildMainChatSnapshotFromLegacyChat({
        chatId: getCurrentChatId(),
        chat: projectedChat,
        allowExternalMedia: isCharacterExternalMediaAllowed(power_user, characters[this_chid]?.avatar, characters[this_chid]?.canonical_id),
        formatMessage: messageFormatting,
        timestampForMessage: message => {
            const momentDate = timestampToMoment(message?.send_date);
            return momentDate.isValid() ? momentDate.format('LL LT') : '';
        },
        avatarUrlForMessage: message => {
            if (message?.is_user) {
                return default_user_avatar;
            }
            if (message?.force_avatar) {
                return message.force_avatar;
            }
            if (this_chid === undefined) {
                return system_avatar;
            }
            const character = characters[this_chid];
            return character?.avatar && character.avatar !== 'none'
                ? getThumbnailUrl('avatar', character.avatar)
                : default_avatar;
        },
        timestampTitleForMessage: message => `${message?.extra?.api ? `${message.extra.api} - ` : ''}${message?.extra?.model ?? ''}`,
        timerForMessage: message => formatGenerationTimer(
            message?.gen_started,
            message?.gen_finished,
            message?.extra?.token_count,
            message?.extra?.reasoning_duration,
            message?.extra?.time_to_first_token,
        ),
        mediaDisplayForMessage: message => getMediaDisplay(message),
        hasItemizedPromptForMessage: (message, messageId) => Array.isArray(itemizedPrompts)
            && (!regenerating || messageId < keptMessages.length)
            && itemizedPrompts.some(prompt => Number(prompt?.mesId) === Number(messageId)),
        visibleMessageIds,
        composer: {
            value: getComposerValue(),
            activeContext: composer.activeContext,
            focused: composer.isFocused,
            disabled: composer.isDisabled,
        },
        generation: {
            phase: generationControl.phase,
            activeMessageId: generationControl.activeMessageId === null
                ? null
                : String(generationControl.activeMessageId),
        },
        streaming: {
            phase: streamingTransport.phase,
            activeMessageId: streamingTransport.activeMessageId === null
                ? null
                : String(streamingTransport.activeMessageId),
            observedTokenCount: streamingTransport.observedTokenCount,
        },
        messageUiById,
        window: {
            visibleMessageIds,
            anchorMessageId: visibleMessageIds[0] ?? null,
            showMoreVisible: visibleWindow.showMoreVisible,
            scrollTop: chatContainer?.scrollTop ?? 0,
            scrollHeight: chatContainer?.scrollHeight ?? 0,
            clientHeight: chatContainer?.clientHeight ?? 0,
            scrollRestore: getMainChatMessageListScrollRestoreSnapshot(),
            replyViewport,
        },
        turnSummaries: getChatMemoryDisplayItems(),
        greetings: (() => {
            const options = buildGreetingOptions(characters[this_chid]);
            // Only trust creation-time identity while the generated message is unchanged.
            const identity = chat.length === 1 ? chat[0]?.extra?.greeting_identity : undefined;
            const current = chat_metadata.greeting ?? (identity?.rendered === chat[0]?.mes ? identity : undefined);
            const selectedIndex = typeof current?.text === 'string'
                ? (options.find(option => option.index === current.index && option.text === current.text)
                    ?? options.find(option => option.text === current.text))?.index ?? null
                : chat.length === 1
                    ? options.find(option => option.text === chat[0]?.mes)?.index ?? null
                    : null;
            const editable = chat.length === 0
                ? chat_metadata.tainted !== true
                : canSwitchGreeting({
                    characterId: this_chid,
                    chat,
                    metadata: chat_metadata,
                    isGenerating: is_send_press,
                    isChatSaving,
                    isEditing: this_edit_mes_id !== undefined,
                });
            return {
                options,
                selectedIndex,
                canSelect: runView?.kind !== 'send' && this_chid !== undefined && options.length > 1 && editable && !chat_metadata.tainted,
                characterId: this_chid === undefined ? null : String(this_chid),
                chatId: getCurrentChatId(),
            };
        })(),
    });
    return {
        chatId: getCurrentChatId(),
        hasChatContainer: Boolean(chatContainer),
        messageCount: mainChatSnapshot.orderedMessageIds.length,
        firstMessageId: visibleMessageIds[0] ?? '',
        lastMessageId: visibleMessageIds.at(-1) ?? '',
        showMoreVisible: visibleWindow.showMoreVisible,
        visibleMessageIds,
        scrollTop: chatContainer?.scrollTop ?? 0,
        scrollHeight: chatContainer?.scrollHeight ?? 0,
        clientHeight: chatContainer?.clientHeight ?? 0,
        generationControl,
        composer,
        streamingTransport,
        quietTransport: getMainChatQuietTransportBridgeState(),
        windowingContract: buildMainChatWindowingContract({
            renderedMessageIds: visibleMessageIds,
            totalMessageCount: Array.isArray(projectedChat) ? projectedChat.length : 0,
            showMoreVisible: visibleWindow.showMoreVisible,
            anchorMessageId: visibleMessageIds[0] ?? null,
            scrollTop: chatContainer?.scrollTop ?? 0,
        }),
        rowLifecycleContract: buildMainChatRowLifecycleContract({
            hasEditingRows: mainChatSnapshot.orderedMessageIds.some(messageId => mainChatSnapshot.messagesById[messageId]?.state === 'editing'),
            hasStreamingRows: mainChatSnapshot.orderedMessageIds.some(messageId => mainChatSnapshot.messagesById[messageId]?.state === 'streaming'),
            hasUnsafeRows: false,
        }),
        mainChatSnapshot,
    };
}

function getMainChatMessageListReactCommands() {
    const identity = { character: characters[this_chid]?.avatar, chat: getCurrentChatId(), session: getChatMetadataSession(chat_metadata) };
    const rowCommands = createChatMessageRowCommands({
        commands: getChatMessageCommands(),
        getChat: () => chat,
        isCurrentChat: () => characters[this_chid]?.avatar === identity.character && getCurrentChatId() === identity.chat && getChatMetadataSession(chat_metadata) === identity.session,
    });
    return createWorkspacePanelCommandPort({
        commands: {
            setScrollLock: locked => { setScrollLock(locked); return false; },
            selectBulkMessage: index => {
                const count = chat.length - index;
                getWorkspaceBulkDeleteController().select(index, t`Delete ${count} messages, from message ${index + 1} through the end of this chat.`, t`Delete ${count} messages`);
                return false;
            },
            openCharacterLibrary: async () => {
                await openWorkspaceShellCharacterLibrary();
                return true;
            },
            loadMoreMessages: messagesToLoad => loadEarlierChatMessages(
                Number.isInteger(Number(messagesToLoad)) ? Number(messagesToLoad) : null,
            ),
            selectGreeting: async (index, characterId, chatId) => {
                if (greetingSelectionPending || generationCaller.generationEntryPending || generationCaller.regenerateRequestInFlight) return false;
                writeGreetingSelectionPending(true);
                try {
                    return await selectChatGreeting({ index, characterId, chatId });
                } finally {
                    writeGreetingSelectionPending(false);
                }
            },
            loadMoreUntilMessage: async anchorMessageId => {
                if (!anchorMessageId) {
                    return true;
                }

                let visibleWindow = getMainChatReactVisibleWindow(reactMainChatProjectionCleared ? [] : chat);
                while (
                    !visibleWindow.visibleMessageIds.includes(String(anchorMessageId))
                    && visibleWindow.showMoreVisible
                ) {
                    await loadEarlierChatMessages();
                    visibleWindow = getMainChatReactVisibleWindow(reactMainChatProjectionCleared ? [] : chat);
                }
                return true;
            },
            ...getChatMessageCommands(),
            ...rowCommands,
            commitMessageEdit: uid => trackMainChatEdit(rowCommands.commitMessageEdit(uid)),
            commitMessageReasoningEdit: uid => trackMainChatEdit(rowCommands.commitMessageReasoningEdit(uid)),
            triggerVisibleGeneration: command => {
                const kind = String(command?.kind ?? '');
                if (kind === 'submitComposer') {
                    return sendTextareaMessage(command.composerSubmission ?? getComposerSnapshot());
                }
                if (kind === 'retryReply') {
                    const failedReply = getFailedWorkspaceReply();
                    if (!failedReply) return false;
                    if (failedReply.id === workspaceSendFailureToast?.id) {
                        toastr.clear(workspaceSendFailureToast.toast, { force: true });
                        writeWorkspaceSendFailureToast(null);
                    }
                    if (failedReply.kind === 'continue') return continueLastReply();
                }

                return executeMainChatVisibleGenerationAction({
                    kind: kind === 'retryReply' ? 'regenerate' : kind,
                    messageId: Number.isInteger(command?.messageId) && command.messageId >= 0 ? command.messageId : undefined,
                });
            },
            stopVisibleGeneration: () => {
                stopGeneration();
                return true;
            },
            toggleMessageActionsShell: command => {
                const messageId = command?.kind === 'open' ? rowCommands.resolveMessageUid(command.messageId) : undefined;
                if (command?.kind === 'open' && messageId < 0) return false;
                runMainChatVisibleMessageActionsShellAction({
                    kind: String(command?.kind ?? ''),
                    messageId,
                });
                return false;
            },
        },
        shouldRemount(actionResult, commandName) {
            return actionResult !== false
                && !['copyMessage', 'duplicateMessage', 'deleteMessage', 'updateMessageEdit'].includes(commandName);
        },
        remount: () => {
            void mountReactMainChatMessageListPanel();
        },
    });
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
        publishWorkspaceMainChat(getMainChatMessageListReactBridgeState(), getMainChatMessageListReactCommands(), failure);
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

export function getSlideToggleOptions() {
    return {
        miliseconds: animation_duration * 1.5,
        transitionFunction: animation_duration > 0 ? 'ease-in-out' : 'step-start',
    };
}

/**
 * Compatibility alias for callers that still name load-earlier as showMoreMessages.
 * React windowing owns the policy; this delegates to loadEarlierChatMessages.
 * @param {number|null} [messagesToLoad=null]
 * @returns {Promise<void>}
 */
export async function showMoreMessages(messagesToLoad = null) {
    return loadEarlierChatMessages(messagesToLoad);
}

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

function getGenerationLifecycleStatusLabels() {
    return generationRecoveryActions.getGenerationLifecycleStatusLabels();
}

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

/**
 * Briefly flashes the composer border to signal a rejected send attempt.
 */
function flashComposerSendBlocked() {
    const sendForm = document.getElementById('send_form');
    if (!sendForm) {
        return;
    }
    sendForm.classList.remove('composer-send-blocked');
    void sendForm.offsetWidth;
    sendForm.classList.add('composer-send-blocked');
}

/**
 * Removes last message from the chat DOM.
 * @returns {Promise<void>} Resolves when the message is removed.
 */
function removeLastMessage() {
    return new Promise((resolve) => {
        const lastMes = Array.from(chatElement?.children ?? []).filter(element => element.matches('.mes')).at(-1);
        if (!lastMes) {
            return resolve();
        }
        transitionOpacity(lastMes, {
            opacity: 0,
            duration: animation_duration,
            complete: () => lastMes.remove(),
            settled: resolve,
        });
    });
}

function setInContextMessages(msgInContextCount, _type) {
    const lastMessageId = Math.max(0, chat.length - msgInContextCount);
    chat_metadata.lastInContextMessageId = lastMessageId;
    setMainChatMessageUiFlag('lastInContext', false);
    setMainChatMessageUiState(lastMessageId, { lastInContext: true });
}

/**
 * Saves the image to the message object.
 * @param {ParsedImage} img Image object
 * @param {ChatMessage} mes Chat message object
 * @typedef {{ image?: string, title?: string, inline?: boolean }} ParsedImage
 */
function saveImageToMessage(img, mes) {
    if (mes && img.image) {
        if (!mes.extra || typeof mes.extra !== 'object') {
            mes.extra = {};
        }
        if (!Array.isArray(mes.extra.media)) {
            mes.extra.media = [];
        }
        mes.extra.media.push({ url: img.image, type: MEDIA_TYPE.IMAGE, title: img.title, source: MEDIA_SOURCE.API });
        mes.extra.inline_image = img.inline;
    }
}

function applyMessageEditText(messageId, inputText) {
    return messageEditDeleteCommands.applyMessageEditText(messageId, inputText);
}

function openMessageDelete() {
    return messageEditDeleteCommands.openMessageDelete();
}

let chatMessageCommands;

const pendingMainChatEdits = new Set();

async function trackMainChatEdit(result) {
    // The temporary assistant generates from its in-memory history, not a saved version.
    if (this_chid === undefined) return result;
    const edit = { session: getChatMetadataSession(chat_metadata), result };
    pendingMainChatEdits.add(edit);
    try {
        return await result;
    } finally {
        pendingMainChatEdits.delete(edit);
    }
}

function getChatMessageCommands() {
    return chatMessageCommands ??= createChatMessageCommands({
        getChat: () => chat,
        getChatId: () => JSON.stringify([characters[this_chid]?.avatar ?? null, getCurrentChatId()]),
        getUiStates: () => mainChatMessageUiState,
        getUiState: id => mainChatMessageUiState.get(String(id)),
        setUiState: (id, patch) => setMainChatMessageUiState(id, patch),
        getEditingId: () => this_edit_mes_id,
        setEditingId: setEditedMessageId,
        isBlocked: () => greetingSelectionPending,
        isGenerating: () => is_send_press,
        prepareEdit: text => trimSpaces(text),
        applyEdit: (id, text) => applyMessageEditText(id, text),
        processReasoning: text => getRegexedString(substituteParams(text), regex_placement.REASONING, { isEdit: true }),
        save: () => saveChatConditional(),
        saveDebounced: () => saveChatDebounced(),
        emit: (event, id) => eventSource.emit(event_types[event], id),
        refresh: () => scheduleMainChatMessageListPanelRefresh(),
        resetWindow: () => mainChatVisibleStartIndices.delete(getCurrentChatId()),
        prepareBulkWindow: start => {
            const chatId = getCurrentChatId();
            const visibleStart = mainChatVisibleStartIndices.get(chatId);
            if (Number.isInteger(visibleStart) && visibleStart >= start) {
                mainChatVisibleStartIndices.set(chatId, Math.max(start - CHAT_TRUNCATION, 0));
            }
        },
        getBulkRefresh: () => {
            const identity = { character: characters[this_chid]?.avatar, chat: getCurrentChatId(), metadata: chat_metadata };
            const isCurrent = () => characters[this_chid]?.avatar === identity.character && getCurrentChatId() === identity.chat && chat_metadata === identity.metadata;
            return async () => {
                if (!isCurrent()) return;
                await mountReactMainChatMessageListPanel();
                requestAnimationFrame(() => { if (isCurrent()) scrollChatToBottom(); });
            };
        },
        taint: () => { chat_metadata.tainted = true; },
        copyText: text => copyText(text),
        notifyCopied: () => toastr.info('Copied!', '', { timeOut: 2000 }),
        createId: () => uuidv4(),
        confirmDelete: () => callGenericPopup(t`Are you sure you want to delete this message?`, POPUP_TYPE.CONFIRM, null, {
            okButton: t`Delete Message`, cancelButton: 'Cancel',
        }),
        confirmReasoningDelete: () => Popup.show.confirm(
            'Remove Reasoning',
            'Are you sure you want to clear the reasoning?<br />Visible message contents will stay intact.',
        ),
    });
}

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

export function writeReactMainChatProjectionCleared(value) {
    reactMainChatProjectionCleared = value;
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
