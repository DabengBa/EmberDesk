import { createMainChatGenerationTransportProjection, streamingProcessor, findRegenerateTurnStart, is_send_press } from '../../lib/generation/facade.js';
import { createMainChatRowState } from '../../lib/chat/index.js';
import { animation_duration } from '../../lib/workspace-motion.ts';
import { chat, chat_metadata, isChatSaving, editedMessageId as this_edit_mes_id, type MainChatSnapshot } from '../../stores/chat-store.ts';
import { getStreamingControlState } from '../../lib/chat/runtime/chat-streaming-control-state.js';
import { getMainChatStreamingTransportState } from '../../lib/chat/runtime/main-chat-streaming-transport-state.js';
import { workspaceGeneration, getWorkspaceSendReplyViewport, getFailedWorkspaceReply, itemizedPrompts } from '../../lib/generation/runtime.js';
import { buildMainChatRowLifecycleContract, buildMainChatWindowingContract } from '../../lib/chat/messages/chat-message-render-descriptor.js';
import { buildMainChatSnapshotFromLegacyChat } from '../../lib/chat/chat-render-model.js';
import { characters, this_chid, name2, default_user_avatar, getThumbnailUrl, getCurrentChatId } from '../../lib/characters/workspace-characters.ts';
import { name1 } from '../../lib/generation/prompt-runtime.js';
import { default_avatar, system_avatar } from '../../lib/constants.ts';
import { getCurrentChatGenerationTarget } from '../../lib/chat/chat-ops-service.js';
import { ToolManager } from '../../lib/generation/tools/tool-calling.js';
import { t } from '../../lib/i18n/runtime.ts';
import { formatLocaleDateTime } from '../../lib/i18n/ui-locale.ts';
import { isCharacterExternalMediaAllowed } from '../../lib/chat/external-media-policy.ts';
import { power_user } from '../../lib/settings/power-user.js';
import { formatGenerationTimer, getMediaDisplay, messageFormatting } from '../../lib/chat/messages/message-service.js';
import { timestampToMoment } from '../../lib/utils/index.ts';
import { buildGreetingOptions, canSwitchGreeting } from '../../lib/chat/greetings.ts';
import { getChatMemoryDisplayItems } from '../../lib/chat/memory/chat-memory-service.js';
import { getComposerValue, getComposerSnapshot } from '../../stores/composer-store.ts';
import { getMainChatComposerState } from '../../lib/chat/runtime/main-chat-composer-state.js';
import { settingsOwner } from '../../lib/settings/runtime.js';

export interface MainChatRuntimeProjectionDeps {
    getMainChatReactVisibleWindow?: (projectedChat: unknown[]) => { visibleMessageIds: string[]; showMoreVisible: boolean };
    getMainChatMessageListScrollRestoreSnapshot?: () => unknown;
    scheduleMainChatMessageListPanelRefresh: () => void;
    t?: typeof t;
}

export interface MainChatBridgeStateDeps {
    getGenerationControlBridgeState: () => { phase: string; activeMessageId: number | null; [key: string]: unknown };
    getStreamingTransportBridgeState: () => {
        phase: string;
        activeMessageId: number | null;
        observedTokenCount: number;
        fromFallbackAttempt?: boolean;
        [key: string]: unknown;
    };
    getQuietTransportBridgeState: () => unknown;
    getMessageUiStateById: () => Record<string | number, Record<string, unknown>>;
    getVisibleWindow: (projectedChat: unknown[]) => { visibleMessageIds: string[]; showMoreVisible: boolean };
    getScrollRestoreSnapshot: () => object | null | undefined;
    isProjectionCleared: () => boolean;
}

interface MainChatComposerBridgeState {
    valueLength: number;
    isEmpty: boolean;
    canSubmit: boolean;
    isFocused: boolean;
    isDisabled: boolean;
    isGenerating: boolean;
    activeContext: string;
    [key: string]: unknown;
}

interface RuntimeDiagnosticsInput {
    generationControl?: { phase?: string };
    composer?: {
        valueLength?: number;
        isEmpty?: boolean;
        canSubmit?: boolean;
        isFocused?: boolean;
        isDisabled?: boolean;
        isGenerating?: boolean;
        activeContext?: string;
    };
    streamingTransport?: {
        phase?: string;
        observedTokenCount?: number;
        activeMessageId?: string | number | null;
        fromFallbackAttempt?: boolean;
    };
}

function getActiveCharacter() {
    if (this_chid === undefined) return undefined;
    return characters[Number(this_chid)];
}

export function createMainChatRuntimeProjection(deps: MainChatRuntimeProjectionDeps) {
    let reactMainChatProjectionCleared = false;

    const {
        mainChatMessageUiState,
        getMainChatMessageUiStateById,
        setMainChatMessageUiState,
        setMainChatMessageUiFlag,
        clearMainChatMessageUiState,
        setMainChatMessageActionsExpanded,
    } = createMainChatRowState(deps.scheduleMainChatMessageListPanelRefresh);

    let mainChatGenerationTransport: ReturnType<typeof createMainChatGenerationTransportProjection>;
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

    function writeReactMainChatProjectionCleared(value: boolean) {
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

function getMainChatComposerActiveContext() {
    if (this_chid !== undefined) {
        return 'character';
    }
    return typeof name2 === 'string' && name2.trim() ? 'assistant' : 'none';
}

function getMainChatComposerBridgeState(): MainChatComposerBridgeState {
    const textarea = document.getElementById('send_textarea') as HTMLTextAreaElement | null;
    const sendButton = document.getElementById('send_but') as HTMLButtonElement | null;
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
        activeContext,
    }) as MainChatComposerBridgeState;
}

export function ensureMainChatMessageListReactHost() {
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

export function cleanupMainChatMessageListReactHost() {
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

function syncMainChatRuntimeDiagnostics(chatContainer: HTMLElement | null, { generationControl, composer, streamingTransport }: RuntimeDiagnosticsInput = {}) {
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

function projectMainChatChat(deps: MainChatBridgeStateDeps) {
    const chatContainer = document.getElementById('chat');
    const generationControl = deps.getGenerationControlBridgeState();
    const composer = getMainChatComposerBridgeState();
    const streamingTransport = deps.getStreamingTransportBridgeState();
    let runView = workspaceGeneration.display();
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
    const projectedChat = deps.isProjectionCleared() ? [] : runView ? [
        ...keptMessages,
        ...(runView.kind === 'send' && !runView.discovered ? [runView.userRow ??= { name: name1, mes: runView.pendingText, is_user: true, extra: {} }] : []),
        ...(!continuing && runView.invocations?.length ? [ToolManager.createToolInvocationMessage(runView.invocations)] : []),
        ...(assistant ? [assistant] : []),
    ] : failedReply && failedReply.kind !== 'continue' ? [...chat, { name: name2, mes: '', is_user: false, extra: {} }] : chat;
    const messageUiById = deps.getMessageUiStateById();
    if (runView || failedReply) {
        for (let i = keptMessages.length; i < projectedChat.length; i++) messageUiById[i] = {};
        const last = messageUiById[projectedChat.length - 1];
        if (assistant && last) {
            if (regenerating && (!runView.reconciling || !runView.text)) last.regenerationStatus = t`Regenerating…`;
            else if (waiting) last.regenerationStatus = t`Waiting for reply…`;
        }
        if (failedReply && projectedChat.length) (messageUiById[projectedChat.length - 1] ??= {}).replyRetryAvailable = true;
    }
    const visibleWindow = deps.getVisibleWindow(projectedChat);
    const visibleMessageIds = visibleWindow.visibleMessageIds;
    const replyViewport = getWorkspaceSendReplyViewport(runView, assistant);
    return { chatContainer, generationControl, composer, streamingTransport, runView, regenerating, keptMessages, projectedChat, messageUiById, visibleWindow, visibleMessageIds, replyViewport };
}

function buildGreetingSnapshot(runView: { kind?: string } | null | undefined) {
    const options = buildGreetingOptions(getActiveCharacter());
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
}

function buildMainChatSnapshot(deps: MainChatBridgeStateDeps, proj: ReturnType<typeof projectMainChatChat>): MainChatSnapshot {
    const { chatContainer, generationControl, composer, streamingTransport, runView, regenerating, keptMessages, projectedChat, messageUiById, visibleWindow, visibleMessageIds, replyViewport } = proj;
    const activeCharacter = getActiveCharacter();
    const promptsList = itemizedPrompts as Array<{ mesId?: number | string }>;
    return buildMainChatSnapshotFromLegacyChat({
        chatId: getCurrentChatId(),
        chat: projectedChat,
        allowExternalMedia: isCharacterExternalMediaAllowed(
            power_user as Parameters<typeof isCharacterExternalMediaAllowed>[0],
            activeCharacter?.avatar,
            activeCharacter?.canonical_id,
        ),
        formatMessage: messageFormatting,
        timestampForMessage: (message: { send_date?: unknown } | null | undefined) => {
            const momentDate = timestampToMoment(message?.send_date as string | number | undefined);
            return momentDate.isValid() ? formatLocaleDateTime(momentDate.toDate()) : '';
        },
        avatarUrlForMessage: (message: { is_user?: boolean; force_avatar?: string } | null | undefined) => {
            if (message?.is_user) {
                return default_user_avatar;
            }
            if (message?.force_avatar) {
                return message.force_avatar;
            }
            if (this_chid === undefined) {
                return system_avatar;
            }
            const character = getActiveCharacter();
            return character?.avatar && character.avatar !== 'none'
                ? getThumbnailUrl('avatar', character.avatar)
                : default_avatar;
        },
        timestampTitleForMessage: (message: { extra?: { api?: string; model?: string } } | null | undefined) => `${message?.extra?.api ? `${message.extra.api} - ` : ''}${message?.extra?.model ?? ''}`,
        timerForMessage: (message: {
            gen_started?: Parameters<typeof formatGenerationTimer>[0];
            gen_finished?: Parameters<typeof formatGenerationTimer>[1];
            extra?: {
                token_count?: Parameters<typeof formatGenerationTimer>[2];
                reasoning_duration?: Parameters<typeof formatGenerationTimer>[3];
                time_to_first_token?: Parameters<typeof formatGenerationTimer>[4];
            };
        } | null | undefined) => formatGenerationTimer(
            message?.gen_started as Parameters<typeof formatGenerationTimer>[0],
            message?.gen_finished as Parameters<typeof formatGenerationTimer>[1],
            message?.extra?.token_count as Parameters<typeof formatGenerationTimer>[2],
            message?.extra?.reasoning_duration as Parameters<typeof formatGenerationTimer>[3],
            message?.extra?.time_to_first_token as Parameters<typeof formatGenerationTimer>[4],
        ),
        mediaDisplayForMessage: (message: Parameters<typeof getMediaDisplay>[0]) => getMediaDisplay(message),
        hasItemizedPromptForMessage: (_message: unknown, messageId: number | string) => Array.isArray(promptsList)
            && (!regenerating || Number(messageId) < keptMessages.length)
            && promptsList.some(prompt => Number(prompt?.mesId) === Number(messageId)),
        visibleMessageIds,
        composer: {
            value: getComposerValue(),
            activeContext: composer.activeContext,
            focused: composer.isFocused,
            disabled: composer.isDisabled,
        },
        generation: {
            phase: generationControl.phase,
            activeMessageId: generationControl.activeMessageId === null ? null : String(generationControl.activeMessageId),
        },
        streaming: {
            phase: streamingTransport.phase,
            activeMessageId: streamingTransport.activeMessageId === null ? null : String(streamingTransport.activeMessageId),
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
            scrollRestore: deps.getScrollRestoreSnapshot(),
            replyViewport,
        },
        turnSummaries: getChatMemoryDisplayItems(),
        greetings: buildGreetingSnapshot(runView),
    } as Parameters<typeof buildMainChatSnapshotFromLegacyChat>[0]) as MainChatSnapshot;
}

export function buildMainChatBridgeState(deps: MainChatBridgeStateDeps) {
    const proj = projectMainChatChat(deps);
    const { chatContainer, generationControl, composer, streamingTransport, projectedChat, visibleWindow, visibleMessageIds } = proj;
    syncMainChatRuntimeDiagnostics(chatContainer, { generationControl, composer, streamingTransport });
    const mainChatSnapshot = buildMainChatSnapshot(deps, proj);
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
        quietTransport: deps.getQuietTransportBridgeState(),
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
