import {
    parseMesExamples,
    substituteParams,
    extractMessageBias,
    name1,
    extension_prompt_types,
    extension_prompt_roles,
    getMaxPromptTokens,
    getExtensionPrompt,
    getExtensionPromptByName,
    getExtensionPromptRoleByName,
    setExtensionPrompt,
    removeDepthPrompts,
    getStoppingStrings,
    baseChatReplace,
    getCharacterCardFields,
    extractMessageFromData,
    extractJsonFromData,
    doChatInject,
    flushWIInjections,
    getAllExtensionPrompts,
    extractTitleFromData,
    extractImagesFromData,
} from '/react/login/workspace/prompt-runtime.js';
import {
    createGenerationCallerService,
    createGenerationDispatch,
    captureWorkspaceWorldRuntime as captureWorkspaceWorldRuntimeWithPorts,
    createWorkspaceGeneration,
    createWorkspaceGenerationPreparation,
    createWorkspaceGenerationRequest,
    getWorkspaceGenerationTargetSnapshot,
    subscribeWorkspaceGenerationEvents,
    generation_started,
    generatingAttemptModel,
    scrollLock,
    streamingProcessor,
    is_send_press,
    abortController,
    extension_prompts,
    setGenerationStarted,
    setGeneratingAttemptModel,
    setScrollLock,
    setStreamingProcessor,
    setSending,
    setAbortController,
    findRegenerateTurnStart,
    createGenerationControls,
    buildRawGenerationPrompt,
    Generate,
    sendGenerationRequest,
    sendStreamingRequest,
    installGenerationCompatFacade,
} from '/react/login/workspace/generation-compat.js';
import toastr from '/scripts/notifications.js';
import { updateOptionsMenuState } from '/react/login/workspace/options-menu-state.js';
import { scheduleMainChatMessageListPanelRefresh } from '/react/login/workspace/main-chat.js';
import { characters, this_chid, name2, getCurrentChatId } from '/react/login/workspace/characters.js';
import { MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX } from '/react/login/workspace/chat.js';
import {
    chatPublicationAccessors,
    neutralCharacterName,
    cancelDebouncedChatSave,
    reloadCurrentChat,
    sendMessageAsUser,
    addChatsSeparator,
    newAssistantChat,
} from '../chat/session-runtime.js';
import { settingsOwner, pingServer, settingsLifecycle } from '../settings/runtime.js';
import { WorldInfoBuffer } from '/scripts/world-info-service.js';
import { collapseNewlines, power_user, renderStoryString, flushEphemeralStoppingStrings } from '/scripts/power-user.js';
import {
    setOpenAIMessages,
    prepareOpenAIMessages,
    sendOpenAIRequest,
    buildChatCompletionRequest,
    oai_settings,
    openai_messages_count,
    chat_completion_sources,
    getChatCompletionModel,
    amount_gen,
    main_api,
    setAmountGen,
} from '/scripts/openai.js';
import {
    delay,
    trimToEndSentence,
    countOccurrences,
    isOdd,
    Stopwatch,
    shiftUpByOne,
    shiftDownByOne,
    clamp,
    shakeElement,
    createTimeout,
} from '/scripts/utils.js';
import { feature_settings } from '/scripts/feature-settings.js';
import { secret_state, SECRET_KEYS } from '/scripts/secrets.js';
import { createQuietGenerationLifecycleContract } from '/scripts/chat-generation-lifecycle.js';
import { createGenerationCommand, createGenerationRequestEnvelope, installGenerationAttemptExecutor } from '/scripts/chat-generation-command-service.js';
import { endPipelineRun } from '/scripts/reply-pipeline.js';
import { createToolAction } from '/scripts/tool-bindings-core.js';
import { getRegexedString, regex_placement } from '/scripts/extensions/regex/engine.js';
import { t } from '/scripts/i18n.js';
import { getFriendlyTokenizerName, getTokenCountAsync } from '/scripts/tokenizers.js';
import { appendFileContent, hasPendingFileAttachment, populateFileAttachment } from '/scripts/chats.js';
import { getPresetManager } from '/scripts/preset-manager.js';
import { Popup } from '/scripts/popup.js';
import { INTERACTABLE_CONTROL_CLASS } from '/scripts/keyboard.js';
import { chat, chat_metadata, getChatMetadataSession, editedMessageId as this_edit_mes_id, setEditedMessageId } from '/react/login/workspace/chat-state.js';
import { getComposerValue, setComposerValue, getComposerSnapshot } from '/scripts/main-chat-composer-service.js';
import { ToolManager } from '/scripts/tool-calling.js';
import {
    extractReasoningFromData,
    extractReasoningSignatureFromData,
    PromptReasoning,
    ReasoningHandler,
    removeReasoningFromString,
    updateReasoningUI,
} from '/scripts/reasoning.js';
import { sendSystemMessage, system_message_types } from '/scripts/system-messages.js';
import { event_types, eventSource } from '/scripts/events.js';
import { animation_duration } from '/react/login/workspace/motion.js';
import { executeGenerationRequestInShell, getCurrentGenerationContextIdentity, isUserStoppedGeneration } from '/react/login/workspace/generation-service.js';
import { unshallowCharacter } from '/scripts/character-lifecycle-service.js';
import {
    addCopyToCodeBlocks,
    addOneMessage,
    appendMediaToMessage,
    cleanUpMessage,
    formatGenerationTimer,
    messageFormatting,
    processImageAttachment,
    saveReply,
    scrollChatToBottom,
} from '/scripts/message-service.js';
import { createGenerationRuntimeControls, getGenerationLifecycleService, registerGenerationShellContext } from '/scripts/generation-shell-context.js';
import { readStoredUiLocale } from '/scripts/ui-locale.js';
import { getChat, getCurrentChatGenerationTarget, saveChatConditional, saveChatDebounced } from '/scripts/chat-ops-service.js';
import { withWorkspaceTabHeader } from '/scripts/workspace-realtime.js';
import { fetchWithCsrfRecovery, getRequestHeaders } from '/scripts/request-context.js';
import {
    mainChatVisibleStartIndices,
    getMainChatDistanceFromEnd,
    reactMainChatProjectionCleared,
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
    redisplayChat,
    deleteLastMessage,
    flashComposerSendBlocked,
    removeLastMessage,
    setInContextMessages,
    pendingMainChatEdits,
    closeMessageEditor,
} from '../../components/main-chat/main-chat-runtime.js';
import { depth_prompt_depth_default, depth_prompt_role_default } from '../characters/lifecycle-ports.js';
import { syncWorkspaceConnectivityBanner, workspaceConnectivity } from '../workspace-connectivity-runtime.js';

export function installGenerationContext() {
    registerGenerationShellContext({
        emitGenerationEvent: (type, ...args) => eventSource.emit(event_types[type], ...args),
        state: {
            get generatingAttemptModel() { return generatingAttemptModel; },
            set generatingAttemptModel(value) { setGeneratingAttemptModel(value); },
            get INTERACTABLE_CONTROL_CLASS() { return INTERACTABLE_CONTROL_CLASS; },
            get chat() { return chat; },
            get chat_metadata() { return chat_metadata; },
            get characters() { return characters; },
            get chatElement() { return chatRoot; },
            get this_chid() { return this_chid; },
            get main_api() { return main_api; },
            get name1() { return name1; },
            get name2() { return name2; },
            get online_status() { return settingsOwner.getOnlineStatus(); },
            get settings() { return settingsOwner.getSettings(); },
            get extension_prompt_roles() { return extension_prompt_roles; },
            get extension_prompt_types() { return extension_prompt_types; },
            get extension_prompts() { return extension_prompts; },
            get depth_prompt_depth_default() { return depth_prompt_depth_default; },
            get depth_prompt_role_default() { return depth_prompt_role_default; },
            get power_user() { return power_user; },
            get oai_settings() { return oai_settings; },
            get openai_messages_count() { return openai_messages_count; },
            get feature_settings() { return feature_settings; },
            get itemizedPrompts() { return itemizedPrompts; },
            get secret_state() { return secret_state; },
            get regex_placement() { return regex_placement; },
            get system_message_types() { return system_message_types; },
            get SECRET_KEYS() { return SECRET_KEYS; },
            get ToolManager() { return ToolManager; },
            get PromptReasoning() { return PromptReasoning; },
            get ReasoningHandler() { return ReasoningHandler; },
            get Stopwatch() { return Stopwatch; },
            get abortController() { return abortController; },
            set abortController(value) { setAbortController(value); },
            get scrollLock() { return scrollLock; },
            set scrollLock(value) { setScrollLock(value); },
            get streamingProcessor() { return streamingProcessor; },
            set streamingProcessor(value) { setStreamingProcessor(value); },
            get is_send_press() { return is_send_press; },
            set is_send_press(value) { setSending(value); },
            get generation_started() { return generation_started; },
            set generation_started(value) { setGenerationStarted(value); },
            get animation_duration() { return animation_duration; },
            get Popup() { return Popup; },
            get this_edit_mes_id() { return this_edit_mes_id; },
        },
        addChatsSeparator: (...args) => addChatsSeparator(...args),
        baseChatReplace: (...args) => baseChatReplace(...args),
        cleanUpMessage: (...args) => cleanUpMessage(...args),
        clearGenerationAttemptMessage: (...args) => clearGenerationAttemptMessage(...args),
        clearGenerationAutoRecoveryStatus: (...args) => clearGenerationAutoRecoveryStatus(...args),
        activateSendButtons: (...args) => activateSendButtons(...args),
        deactivateSendButtons: (...args) => deactivateSendButtons(...args),
        deleteLastMessage: (...args) => deleteLastMessage(...args),
        doChatInject: (...args) => doChatInject(...args),
        extractImagesFromData: (...args) => extractImagesFromData(...args),
        extractJsonFromData: (...args) => extractJsonFromData(...args),
        extractMessageFromData: (...args) => extractMessageFromData(...args),
        extractTitleFromData: (...args) => extractTitleFromData(...args),
        flushWIInjections: (...args) => flushWIInjections(...args),

        getAllExtensionPrompts: (...args) => getAllExtensionPrompts(...args),
        getBiasStrings: (...args) => getBiasStrings(...args),
        getCharacterCardFields: (...args) => getCharacterCardFields(...args),
        getExtensionPrompt: (...args) => getExtensionPrompt(...args),
        getExtensionPromptRoleByName: (...args) => getExtensionPromptRoleByName(...args),
        getGenerationLifecycleStatusLabels: (...args) => getGenerationLifecycleStatusLabels(...args),
        getMaxPromptTokens: (...args) => getMaxPromptTokens(...args),
        getNextMessageId: (...args) => getNextMessageId(...args),
        isAssistantRecoveryMessageId: (...args) => isAssistantRecoveryMessageId(...args),
        isStreamingEnabled: (...args) => isStreamingEnabled(...args),
        parseMesExamples: (...args) => parseMesExamples(...args),
        pingServer: (...args) => pingServer(...args),
        rememberMainChatStreamingTransportProcessorTerminal: (...args) => rememberMainChatStreamingTransportProcessorTerminal(...args),
        removeDepthPrompts: (...args) => removeDepthPrompts(...args),
        removeLastMessage: (...args) => removeLastMessage(...args),
        removeMacros: (...args) => removeMacros(...args),
        removeRegenerateTurnTail: (...args) => removeRegenerateTurnTail(...args),
        restoreRegenerateTurnTail: (...args) => restoreRegenerateTurnTail(...args),
        replaceAssistantRecoveryMessage: (...args) => replaceAssistantRecoveryMessage(...args),
        saveChatConditional: (...args) => saveChatConditional(...args),
        saveReply: (...args) => saveReply(...args),
        ensureGenerationRuntime: () => generationRuntimeControls.ensureRuntime(),
        scheduleMainChatMessageListPanelRefresh: (...args) => scheduleMainChatMessageListPanelRefresh(...args),
        sendGenerationRequest: (...args) => sendGenerationRequest(...args),
        sendMessageAsUser: (...args) => sendMessageAsUser(...args),
        buildUserMessage: (...args) => chatPublicationAccessors.buildUserMessage(...args),
        buildChatCompletionRequest: (...args) => buildChatCompletionRequest(...args),
        sendStreamingRequest: (...args) => sendStreamingRequest(...args),
        setExtensionPrompt: (...args) => setExtensionPrompt(...args),
        setGenerationProgress: (...args) => setGenerationProgress(...args),
        setInContextMessages: (...args) => setInContextMessages(...args),
        showGenerationAutoRecoveryStatus: (...args) => showGenerationAutoRecoveryStatus(...args),
        showGenerationFailureRecovery: (...args) => showGenerationFailureRecovery(...args),
        showStopButton: (...args) => showStopButton(...args),
        substituteParams: (...args) => substituteParams(...args),
        unblockGeneration: (...args) => unblockGeneration(...args),
        unshallowCharacter: (...args) => unshallowCharacter(...args),
        addCopyToCodeBlocks: (...args) => addCopyToCodeBlocks(...args),
        appendMediaToMessage: (...args) => appendMediaToMessage(...args),
        formatGenerationTimer: (...args) => formatGenerationTimer(...args),
        getStoppingStrings: (...args) => getStoppingStrings(...args),

        messageFormatting: (...args) => messageFormatting(...args),
        mountReactMainChatMessageListPanel: (...args) => mountReactMainChatMessageListPanel(...args),
        processImageAttachment: (...args) => processImageAttachment(...args),
        scrollChatToBottom: (...args) => scrollChatToBottom(...args),
        appendFileContent: (...args) => appendFileContent(...args),
        extractReasoningFromData: (...args) => extractReasoningFromData(...args),
        extractReasoningSignatureFromData: (...args) => extractReasoningSignatureFromData(...args),
        getFriendlyTokenizerName: (...args) => getFriendlyTokenizerName(...args),
        getPresetManager: (...args) => getPresetManager(...args),
        getRegexedString: (...args) => getRegexedString(...args),
        getTokenCountAsync: (...args) => getTokenCountAsync(...args),
        hasPendingFileAttachment: (...args) => hasPendingFileAttachment(...args),
        sendSystemMessage: (...args) => sendSystemMessage(...args),
        collapseNewlines: (...args) => collapseNewlines(...args),

        prepareOpenAIMessages: (...args) => prepareOpenAIMessages(...args),
        renderStoryString: (...args) => renderStoryString(...args),

        setOpenAIMessages: (...args) => setOpenAIMessages(...args),
        shiftDownByOne: (...args) => shiftDownByOne(...args),
        shiftUpByOne: (...args) => shiftUpByOne(...args),

        countOccurrences: (...args) => countOccurrences(...args),
        isOdd: (...args) => isOdd(...args),
        delay: (...args) => delay(...args),
        Generate: (...args) => Generate(...args),
        addOneMessage: (...args) => addOneMessage(...args),
        cancelDebouncedChatSave: (...args) => cancelDebouncedChatSave(...args),
        closeMessageEditor: (...args) => closeMessageEditor(...args),
        isGenerating: (...args) => isGenerating(...args),
        redisplayChat: (...args) => redisplayChat(...args),
        reloadCurrentChat: (...args) => reloadCurrentChat(...args),
        saveChatDebounced: (...args) => saveChatDebounced(...args),
        clamp: (...args) => clamp(...args),
        createTimeout: (...args) => createTimeout(...args),
        shakeElement: (...args) => shakeElement(...args),
        updateReasoningUI: (...args) => updateReasoningUI(...args),
        get t() { return t; },
        setMainChatMessageUiFlag: (...args) => setMainChatMessageUiFlag(...args),
    });
}

const itemizedPrompts = [];

export const isGenerating = () => is_send_press;

/**
 * Background generation based on the provided prompt.
 * @typedef {object} GenerateQuietPromptParams
 * @prop {string} [quietPrompt] Instruction prompt for the AI
 * @prop {boolean} [quietToLoud] Whether the message should be sent in a foreground (loud) or background (quiet) mode
 * @prop {boolean} [skipWIAN] Whether to skip addition of World Info and Author's Note into the prompt
 * @prop {string} [quietImage] Image to use for the quiet prompt
 * @prop {string} [quietName] Name to use for the quiet prompt (defaults to "System:")
 * @prop {number} [responseLength] Maximum response length. If unset, the global default value is used.
 * @prop {object} [jsonSchema] JSON schema to use for the structured generation. Usually requires a special instruction.
 * @prop {boolean} [backgroundGeneration] Whether this quiet request is acting as a background helper flow.
 * @prop {boolean} [removeReasoning] Parses and removes the reasoning block according to reasoning format preferences
 * @prop {boolean} [trimToSentence] Whether to trim the response to the last complete sentence
 * @prop {(result: string, ownsRun: () => boolean) => Promise<void>} [onOwnedCompletion] Internal publication hook while the generation lease is live.
 * @param {GenerateQuietPromptParams} params Parameters for the quiet prompt generation
 * @returns {Promise<string>} Generated text. If using structured output, will contain a serialized JSON object.
 */
export function isStreamingEnabled() {
    return (
        main_api == 'openai' &&
        oai_settings.stream_openai &&
        !(oai_settings.chat_completion_source == chat_completion_sources.OPENAI && ['o1-2024-12-17', 'o1'].includes(oai_settings.openai_model))
    );
}

const { showStopButton, hideStopButton, activateSendButtons, deactivateSendButtons } = createGenerationControls({
    document,
    resetTerminal: () => resetMainChatStreamingTransportTerminalSnapshot(),
    emitEnded: () => eventSource.emit(event_types.GENERATION_ENDED, chat.length),
    mountMessageList: () => mountReactMainChatMessageListPanel(),
});

/**
 * Constructs a prompt to be used for either Text Completion or Chat Completion. Input is format-agnostic.
 * @param {string | object[]} prompt Input prompt. Can be a string or an array of chat-style messages, i.e. [{role: '', content: ''}, ...]
 * @param {string} api API to use.
 * @param {boolean} instructOverride Deprecated no-op kept for positional-call compatibility (instruct mode retired).
 * @param {boolean} quietToLoud true to generate a message in system mode, false to generate a message in character mode
 * @param {string} [systemPrompt] System prompt to use.
 * @param {string} [prefill] Prefill for the prompt.
 * @returns {string | object[]} Prompt ready for use in generation. If using TC, this will be a string. If using CC, this will be an array of chat-style messages.
 */
export function createRawPrompt(prompt, api, instructOverride, quietToLoud, systemPrompt, prefill) {
    return buildRawGenerationPrompt(prompt, systemPrompt, prefill, substituteParams);
}

/**
 * MARK:Generate()
 * Runs a generation using the current chat context.
 * @param {string} type Generation type
 * @param {GenerateOptions} options Generation options
 * @param {boolean} dryRun Whether to actually generate a message or just assemble the prompt
 * @returns {Promise<any>} Returns a promise that resolves when the text is done generating.
 */
function usesWorkspaceGeneration() {
    return main_api === 'openai' && oai_settings.chat_completion_source === chat_completion_sources.OPENAI;
}

function getWorkspaceGenerationTarget({ preview = false } = {}) {
    return getWorkspaceGenerationTargetSnapshot({
        characterSelected: this_chid !== undefined, characterName: name2, neutralName: neutralCharacterName, preview,
        hasDraft: () => Boolean(getComposerValue().trim() || hasPendingFileAttachment()), history: chat, current: getCurrentChatGenerationTarget,
    });
}

const workspaceGenerationRequest = createWorkspaceGenerationRequest(() => withWorkspaceTabHeader(getRequestHeaders()), fetchWithCsrfRecovery);

let workspaceGenerationScroll = null;

let workspaceSendFailureToast = null;

let workspaceSendViewport = null;

function getWorkspaceSendReplyViewport(view, assistant) {
    const send = workspaceSendViewport;
    if (!send || reactMainChatProjectionCleared || send.contextKey !== getComposerSnapshot().contextKey) return null;
    const optimistic = view?.requestId === send.requestId;
    const versionMatched = Boolean(send.completed
        && (send.completed.temporary || send.reconciled || getCurrentChatGenerationTarget()?.version === send.completed.version));
    if (versionMatched) send.reconciled = true;
    const validTurn = send.questionIndex === send.replyStart
        ? chat.length > send.replyStart
        : chat[send.questionIndex]?.is_user === true && chat.length > send.replyStart;
    const finished = !optimistic && versionMatched && validTurn;
    if (!optimistic && !finished) return null;
    return {
        requestId: send.requestId,
        questionId: String(send.questionIndex),
        replyId: finished ? String(chat.length - 1) : assistant
            ? String(send.replyStart + Number(Boolean(view.invocations?.length))) : null,
        finished: Boolean(finished),
    };
}

function queueWorkspaceGenerationScroll(explicit = false) {
    const container = document.getElementById('chat');
    if (!container || (!explicit && (workspaceGenerationScroll || getMainChatDistanceFromEnd(container) > MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX))) return;
    workspaceGenerationScroll = { explicit, top: container.scrollTop, contextKey: getComposerSnapshot().contextKey };
}

function getFailedWorkspaceReply() {
    const run = workspaceGeneration.failedReply();
    if (!run || !usesWorkspaceGeneration() || (run.kind === 'continue' ? !hasContinuableReply() : chat.at(-1)?.is_user !== true)) return;
    const target = getWorkspaceGenerationTarget();
    if (target && (run.temporary ? target.temporary : target.version === run.version)) return run;
}

const workspaceGeneration = createWorkspaceGeneration({
    request: workspaceGenerationRequest,
    subscribe(id, listener) {
        return subscribeWorkspaceGenerationEvents(id, listener, {
            open: url => new EventSource(url),
            notifyDisconnect: () => workspaceConnectivity.notifyDisconnect(),
            closedState: EventSource.CLOSED,
        });
    },
    changed() {
        document.body.toggleAttribute('data-workspace-generation-running', workspaceGeneration.canStop());
        syncWorkspaceConnectivityBanner();
        const view = workspaceGeneration.display();
        if (workspaceSendViewport && (view || !workspaceSendViewport.completed) && view?.requestId !== workspaceSendViewport.requestId) {
            workspaceSendViewport = null;
        }
        if ((view && !workspaceSendViewport) || getFailedWorkspaceReply()) queueWorkspaceGenerationScroll();
        scheduleMainChatMessageListPanelRefresh();
        if (document.getElementById('options_button')?.getAttribute('aria-expanded') === 'true') {
            syncOptionsMenuContinueAvailability();
            setOptionsMenuRegenerateAvailability(canRegenerateLastReply());
        }
    },
    lockStep: (id, run) => navigator.locks?.request(`emberdesk-generation-step:${id}`, run) ?? run(),
    async executeStep({ actionBody, args }) {
        const result = await createToolAction(actionBody)(args);
        return typeof result === 'string' ? result : JSON.stringify(result) ?? '';
    },
    stepFailed(error) {
        toastr.error(error.message);
    },
    finished(run, { discovered = false, reconciledChatVersion } = {}) {
        if (!discovered && workspaceSendViewport?.requestId === run.requestId) {
            if (run.status === 'completed') workspaceSendViewport.completed = run;
            else workspaceSendViewport = null;
        }
        const showFailure = () => {
            if (run.kind === 'regenerate') {
                console.warn('Regeneration failed:', run.error ?? run.status);
                toastr.error(t`Regeneration failed. Please try again.`);
            } else {
                const toast = toastr.error(run.error ?? run.status);
                if (toast && run.kind === 'send' && run.status === 'failed') workspaceSendFailureToast = { id: run.id, toast };
            }
        };
        if (run.temporary) {
            if (run.user) chat.push(run.user);
            if (run.assistant) {
                const start = run.kind === 'regenerate' ? findRegenerateTurnStart(chat)
                    : run.kind === 'continue' ? chat.length - 1 : chat.length;
                const original = run.kind === 'continue' ? chat[start] : null;
                const invocations = run.assistant.extra?.tool_invocations;
                const replacement = original ? { ...original, mes: run.assistant.mes,
                    ...(Array.isArray(invocations) ? { extra: { ...original.extra, tool_invocations: invocations } } : {}),
                } : run.assistant;
                chat.splice(start, chat.length - start, replacement);
            }
            if (run.status === 'interrupted' || (run.status === 'failed' && (run.kind === 'send' || !getFailedWorkspaceReply()))) showFailure();
            return;
        }
        const current = getCurrentChatGenerationTarget();
        // A historical run version does not describe the current chat returned by /find.
        const version = discovered ? run.chatVersion : run.version;
        // Do not retry the same version if the reconciliation read also came back stale.
        if ((!discovered && run.status === 'failed' && (run.kind === 'send' || !getFailedWorkspaceReply())) || (run.status === 'interrupted' && reconciledChatVersion === undefined)) {
            showFailure();
        }
        if (current && typeof version === 'string' && current.version !== version && version !== reconciledChatVersion) {
            return getChat({ strictReload: true, reconciledChatVersion: version }).catch(error => toastr.error(error.message));
        }
    },
});

export function installGenerationEvents() {
    eventSource.on(event_types.CHAT_CHANGED, (_chatId, reconciledChatVersion) => {
        workspaceGenerationScroll = null;
        if (reconciledChatVersion !== undefined && workspaceSendViewport?.completed?.version === reconciledChatVersion) {
            workspaceSendViewport.reconciled = true;
        } else {
            workspaceSendViewport = null;
        }
        workspaceGeneration.close();
    });
    window.addEventListener('pagehide', () => workspaceGeneration.leaveTemporary());
    eventSource.on(event_types.CHAT_LOADED, event => {
        if (usesWorkspaceGeneration()) {
            void workspaceGeneration.select(getCurrentChatGenerationTarget(), event?.detail?.reconciledChatVersion).catch(error => toastr.error(error.message));
        }
    });
}

const captureWorkspaceWorldRuntime = activations => captureWorkspaceWorldRuntimeWithPorts(activations, extension_prompts, getExtensionPromptByName);

function ownsWorkspaceComposer(snapshot) {
    const current = getComposerSnapshot();
    return current.contextKey === snapshot.contextKey && current.contextRevision === snapshot.contextRevision;
}

function flushWorkspaceGenerationSettings() {
    return settingsLifecycle.flushSettings();
}

const workspacePreparation = createWorkspaceGenerationPreparation({
    generation: workspaceGeneration,
    target: getWorkspaceGenerationTarget,
    snapshot: getComposerSnapshot,
    ownsComposer: ownsWorkspaceComposer,
    text: getComposerValue,
    requestId: () => crypto.randomUUID(),
    activations: () => WorldInfoBuffer.snapshotExternalActivations(),
    captureWorld: captureWorkspaceWorldRuntime,
    consumeActivations: activations => WorldInfoBuffer.consumeExternalActivations(activations),
    hasAttachments: hasPendingFileAttachment,
    async captureAttachments(ownsPreparation, isCurrent) {
        const input = document.getElementById('file_form_input');
        const selected = Array.from(input.files);
        const message = { extra: {} };
        await populateFileAttachment(message, 'file_form_input', { isCurrent: ownsPreparation, reset: false });
        if (!ownsPreparation()) return null;
        const attachments = message.extra;
        if ((attachments.files?.length ?? 0) + (attachments.media?.length ?? 0) !== selected.length) return null;
        return { attachments, clearFiles() {
            if (isCurrent() && selected.length === input.files.length && selected.every((file, index) => file === input.files[index])) {
                document.getElementById('file_form')?.reset();
            }
        } };
    },
    async stageAttachments(isCurrent) {
        const files = [];
        await populateFileAttachment({ extra: {} }, 'file_form_input', {
            reset: false, isCurrent, stageFile: file => String(files.push(file)),
        });
        return files;
    },
    flushSettings: flushWorkspaceGenerationSettings,
    locale: readStoredUiLocale,
    preview: body => workspaceGenerationRequest('/preview', body),
    userName: () => name1,
    clearViewport: () => { workspaceSendViewport = null; },
    beginViewport(action, requestId, composer) {
        if (action === 'send') {
            workspaceSendViewport = {
                requestId,
                contextKey: composer.contextKey,
                questionIndex: chat.length,
                replyStart: chat.length + 1,
                completed: null,
                reconciled: false,
            };
        } else if (action === 'regenerate') {
            const replyStart = findRegenerateTurnStart(chat);
            const questionIndex = replyStart > 0 && chat[replyStart - 1]?.is_user === true
                ? replyStart - 1
                : replyStart;
            workspaceSendViewport = {
                requestId,
                contextKey: composer.contextKey,
                questionIndex,
                replyStart,
                completed: null,
                reconciled: false,
            };
        } else {
            workspaceSendViewport = null;
        }
        if (workspaceSendViewport) workspaceGenerationScroll = null;
    },
    scrollForPreparation: () => {
        if (!workspaceSendViewport) queueWorkspaceGenerationScroll(true);
    },
    missingTarget: () => toastr.warning('Load or finish saving this chat before generating.'),
    error: error => toastr.error(error.message),
});

const startWorkspaceGeneration = workspacePreparation.start;

const previewWorkspaceGeneration = workspacePreparation.preview;

const generationRuntimeControls = createGenerationRuntimeControls({
    load: () => import('/react/login/workspace/generation-attempt.js'),
    readIdentity: getCurrentGenerationContextIdentity,

    installAttempt: installGenerationAttemptExecutor,
});

const generationCaller = createGenerationCallerService({
    events: event_types,
    greetingPending: () => greetingSelectionPending,
    getComposerSnapshot: () => getComposerSnapshot(),
    createEnvelope: (...args) => createGenerationRequestEnvelope(...args),
    ...generationRuntimeControls,
    getIdentity: () => getCurrentGenerationContextIdentity(),

    execute: (...args) => executeGenerationRequestInShell(...args),
    isUserStopped: (...args) => isUserStoppedGeneration(...args),
    reportRestore: restored => {
        if (restored) toastr.warning(t`Regeneration failed — the previous reply was restored.`, t`Regenerate`);
        else toastr.error(t`Regeneration failed — the previous reply could not be restored.`, t`Regenerate`);
    },
    endPipeline: (...args) => endPipelineRun(...args),
    unblock: (...args) => unblockGeneration(...args),
    getMainApi: () => main_api,
    createCommand: (...args) => createGenerationCommand(...args),
    createQuietContract: (...args) => createQuietGenerationLifecycleContract(...args),
    rememberQuiet: (...args) => rememberMainChatQuietTransportSnapshot(...args),
    trim: (...args) => trimToEndSentence(...args),
    removeReasoning: (...args) => removeReasoningFromString(...args),
    isQuietStopped: (...args) => isMainChatQuietTransportStopException(...args),
    getResponseLength: api => api === 'openai' ? oai_settings.openai_max_tokens : amount_gen,
    setResponseLength: (api, length) => { if (api === 'openai') oai_settings.openai_max_tokens = length; else setAmountGen(length); },
    onceEvent: (...args) => eventSource.once(...args),
    onEvent: (...args) => eventSource.on(...args),
    removeEventListener: (...args) => eventSource.removeListener(...args),
    emitEvent: (...args) => eventSource.emit(...args),
    getChatId: () => getCurrentChatId(),
    getCharacterName: () => name2,
    createRawPrompt: (prompt, _api, _instruct, _quiet, systemPrompt, prefill) => buildRawGenerationPrompt(prompt, systemPrompt, prefill, substituteParams),
    sendOpenAIRequest: (...args) => sendOpenAIRequest(...args),
    extractJson: (...args) => extractJsonFromData(...args),
    extractMessage: (...args) => extractMessageFromData(...args),
    cleanMessage: (...args) => cleanUpMessage(...args),
    getChat: () => chat,
    getNarratorType: () => system_message_types.NARRATOR,
    getLifecycle: () => getGenerationLifecycleService(),
    getAbortController: () => abortController,

    clearMessageUi: index => clearMainChatMessageUiState(index),
    clearVisibleStart: chatId => mainChatVisibleStartIndices.delete(chatId),
    getEditId: () => this_edit_mes_id,
    clearEditId: () => { setEditedMessageId(undefined); },
    markTainted: () => { chat_metadata.tainted = true; },
    saveDebounced: ownsChat => saveChatDebounced(ownsChat),
    saveConditional: ownsRestore => saveChatConditional(ownsRestore),
    redisplay: (...args) => redisplayChat(...args),
    scrollToBottom: (...args) => scrollChatToBottom(...args),
    isSending: () => is_send_press,
    isConnected: () => settingsOwner.getOnlineStatus() !== 'no_connection',
    hasCharacter: () => this_chid !== undefined || Boolean(String(name2 ?? '').trim()),

    getStreamingProcessor: () => streamingProcessor,
    rememberProcessorTerminal: (...args) => rememberMainChatStreamingTransportProcessorTerminal(...args),
    hideStopButton: () => hideStopButton(),
    rememberVisibleTerminal: (...args) => rememberMainChatStreamingTransportVisibleTerminal(...args),
    mountMessageList: () => mountReactMainChatMessageListPanel(),
});

const generationDispatch = createGenerationDispatch({
    caller: generationCaller,
    workspace: workspaceGeneration,
    greetingPending: () => greetingSelectionPending,
    isSending: () => is_send_press,
    hasAttachment: () => hasPendingFileAttachment(),
    usesWorkspace: () => usesWorkspaceGeneration(),
    sendIfEmpty: () => oai_settings.send_if_empty,
    composerSnapshot: () => getComposerSnapshot(),
    connected: () => settingsOwner.getOnlineStatus() !== 'no_connection',
    blocked: () => { flashComposerSendBlocked(); toastr.warning(t`Not connected to API!`, '', { preventDuplicates: true }); },
    characterSelected: () => this_chid !== undefined,
    neutralCharacter: () => name2 === neutralCharacterName,
    newAssistantChat: () => newAssistantChat({ temporary: false }),
    startWorkspace: (...args) => startWorkspaceGeneration(...args),
    clearComposer: expected => setComposerValue('', { expected }),
    target: () => getWorkspaceGenerationTarget(),
    session: () => getChatMetadataSession(chat_metadata),
    pendingEdits: () => pendingMainChatEdits,
    chat: () => chat,
    cancelError: error => toastr.error(error.message),
});

export function installGenerationFacade() {
    installGenerationCompatFacade(generationCaller, generationDispatch, {
        composerSnapshot: getComposerSnapshot,
        usesWorkspaceGeneration,
        getWorkspaceGenerationTarget,
        previewWorkspaceGeneration,
        mainApi: () => main_api,
        abortController: () => abortController,
        streamingProcessor: () => streamingProcessor,
        getGeneratingApi,
        getGeneratingModel,
        sendOpenAIRequest: (...args) => sendOpenAIRequest(...args),
    });
}

/**
 * Removes the generated tail of the current turn for a regenerate, returning a
 * snapshot that can restore it when the new generation fails. The generated
 * tail is the trailing run of generated artifacts — assistant replies,
 * tool/pipeline cards, recovery rows — ending at the last user message;
 * user-authored rows (narrator notes, slash-command messages, plain system
 * notices) stop the scan and are never removed.
 * @param {AbortSignal} [signal] External cancellation for this generation.
 * @returns {{chatId: string|null, insertIndex: number, messages: object[], ownsRestore: () => boolean}|null}
 *          null when there is no generated tail (e.g. the last message is a
 *          user message — regenerate then fills in the missing reply).
 */
export function removeRegenerateTurnTail(signal) {
    return generationCaller.removeRegenerateTurnTail(...arguments);
}

/**
 * Restores a regenerate snapshot after a failed regeneration: removes whatever
 * the failed attempt produced, puts the original turn tail back, and saves.
 * @param {object} snapshot Snapshot returned by removeRegenerateTurnTail
 * @returns {Promise<boolean>} Whether the snapshot was restored
 */
export async function restoreRegenerateTurnTail(snapshot) {
    return generationCaller.restoreRegenerateTurnTail(...arguments);
}

let greetingSelectionPending = false;

/**
 * Whether the options-menu "Regenerate" action can run right now.
 * @returns {boolean}
 */
export function canRegenerateLastReply() {
    return generationDispatch.canRegenerateLastReply();
}

/**
 * Regenerates the current turn: removes the generated tail (assistant reply,
 * same-turn tool/pipeline cards, recovery rows) and re-runs generation with
 * the same context. The composer draft is untouched, no user message is
 * re-sent, and a total failure restores the previous turn.
 * @returns {Promise<boolean>}
 */
export async function regenerateLastReply() {
    return generationDispatch.regenerateLastReply();
}

/**
 * Projects the "Regenerate" entry's availability into the React options menu.
 * @param {boolean} canRegenerate Whether the action is currently allowed
 * @returns {boolean} Whether the React menu handled the update
 */
export function setOptionsMenuRegenerateAvailability(canRegenerate) {
    return updateOptionsMenuState({ canRegenerate: Boolean(canRegenerate) });
}

function hasContinuableReply() { return generationDispatch.hasContinuableReply(); }

function canContinueLastReply() { return generationDispatch.canContinueLastReply(); }

function continueLastReply() { return generationDispatch.continueLastReply(); }

function syncOptionsMenuContinueAvailability() {
    updateOptionsMenuState({ canContinue: canContinueLastReply() });
}

/**
 * Unblocks the UI after a generation is complete.
 * @param {string} [type] Generation type (optional)
 */
function unblockGeneration(type) {
    // Don't unblock if a parallel stream is still running
    if (type === 'quiet' && streamingProcessor && !streamingProcessor.isFinished) {
        return;
    }

    setSending(false);
    activateSendButtons();
    setGenerationProgress(0);
    flushEphemeralStoppingStrings();
    flushWIInjections();
}

export function getNextMessageId(_type) {
    return chat.length;
}

export function getBiasStrings(textareaText, _type) {
    let promptBias = '';
    let messageBias = extractMessageBias(textareaText);

    // If user input is not provided, retrieve the bias of the most recent relevant message
    if (!textareaText) {
        for (let i = chat.length - 1; i >= 0; i--) {
            const mes = chat[i];
            if (mes && (mes.is_user || mes.is_system || mes.extra?.type === system_message_types.NARRATOR)) {
                if (mes.extra?.bias?.trim()?.length > 0) {
                    promptBias = mes.extra.bias;
                }
                break;
            }
        }
    }

    promptBias = messageBias || promptBias || '';
    const isUserPromptBias = false;

    // Substitute params for everything
    messageBias = substituteParams(messageBias);
    promptBias = substituteParams(promptBias);

    return { messageBias, promptBias, isUserPromptBias };
}

/**
 * Removes all {{macros}} from a string.
 * @param {string} str String to remove macros from.
 * @returns {string} String with macros removed.
 */
export function removeMacros(str) {
    return (str ?? '').replace(/\{\{[\s\S]*?\}\}/gm, '').trim();
}

export function getGeneratingApi() {
    switch (main_api) {
        case 'openai':
            return oai_settings.chat_completion_source || 'openai';
        default:
            return main_api;
    }
}

export function getGeneratingModel(_mes) {
    let model = '';
    switch (main_api) {
        case 'openai':
            model = generatingAttemptModel ?? getChatCompletionModel();
            break;
    }
    return model;
}

export function setExternalAbortController(controller) {
    setAbortController(controller);
}

export function setSendButtonState(value) {
    setSending(value);
}

export function setGenerationProgress(progress) {
    const textarea = document.getElementById('send_textarea');
    if (!textarea) return;
    textarea.style.background = progress ? `linear-gradient(90deg, color-mix(in srgb, var(--success-green) 84%, transparent) ${progress}%, transparent ${progress}%)` : '';
    textarea.style.transition = progress ? '0.25s ease-in-out' : '';
}

export function writeWorkspaceGenerationScroll(value) {
    workspaceGenerationScroll = value;
}

export function writeWorkspaceSendFailureToast(value) {
    workspaceSendFailureToast = value;
}

export function writeGreetingSelectionPending(value) {
    greetingSelectionPending = value;
}

export {
    itemizedPrompts,
    usesWorkspaceGeneration,
    workspaceGenerationScroll,
    workspaceSendFailureToast,
    workspaceSendViewport,
    getWorkspaceSendReplyViewport,
    getFailedWorkspaceReply,
    workspaceGeneration,
    generationCaller,
    greetingSelectionPending,
    continueLastReply,
    activateSendButtons,
    deactivateSendButtons,
};
