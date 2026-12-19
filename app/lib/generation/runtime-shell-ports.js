import {
    parseMesExamples,
    substituteParams,
    name1,
    extension_prompt_types,
    extension_prompt_roles,
    getMaxPromptTokens,
    getExtensionPrompt,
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
    Generate,
    sendGenerationRequest,
    sendStreamingRequest,
} from '/react/login/workspace/generation-compat.js';
import { characters, this_chid, name2 } from '/react/login/workspace/characters.js';
import { chatPublicationAccessors, cancelDebouncedChatSave, reloadCurrentChat, sendMessageAsUser, addChatsSeparator } from '../chat/session-runtime.js';
import { settingsOwner, pingServer } from '../settings/runtime.js';
import { collapseNewlines, power_user, renderStoryString } from '/scripts/power-user.js';
import {
    setOpenAIMessages,
    prepareOpenAIMessages,
    buildChatCompletionRequest,
    oai_settings,
    openai_messages_count,
} from '/scripts/openai.js';
import { main_api } from '../../compat/workspace-settings.ts';
import {
    delay,
    countOccurrences,
    isOdd,
    Stopwatch,
    shiftUpByOne,
    shiftDownByOne,
    clamp,
    shakeElement,
    createTimeout,
} from '../utils/index.ts';
import { feature_settings } from '/scripts/feature-settings.js';
import { secret_state, SECRET_KEYS } from '/scripts/secrets.js';
import { getRegexedString, regex_placement } from '../regex/engine.js';
import { t } from '../i18n/runtime.ts';
import { getFriendlyTokenizerName, getTokenCountAsync } from '../tokenizers/index.ts';
import { appendFileContent } from '../chat/runtime/chats.js';
import { hasPendingFileAttachment } from '../chat/pending-attachment.ts';
import { getPresetManager } from '/scripts/preset-manager.js';
import { Popup } from '/scripts/popup.js';
import { INTERACTABLE_CONTROL_CLASS } from '../keyboard.ts';
import { chat, chat_metadata, editedMessageId as this_edit_mes_id } from '/react/login/workspace/chat-state.js';
import { ToolManager } from '/scripts/tool-calling.js';
import {
    extractReasoningFromData,
    extractReasoningSignatureFromData,
    PromptReasoning,
    ReasoningHandler,
    updateReasoningUI,
} from '../chat/reasoning/reasoning.js';
import { sendSystemMessage, system_message_types } from '../chat/messages/system-messages.js';
import { animation_duration } from '/react/login/workspace/motion.js';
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
} from '../chat/messages/message-service.js';
import { saveChatConditional, saveChatDebounced } from '../chat/chat-ops-service.js';
import {
    redisplayChat,
    deleteLastMessage,
    removeLastMessage,
    setInContextMessages,
    closeMessageEditor,
    chatRoot,
    clearGenerationAutoRecoveryStatus,
    showGenerationAutoRecoveryStatus,
    clearGenerationAttemptMessage,
    isAssistantRecoveryMessageId,
    replaceAssistantRecoveryMessage,
    getGenerationLifecycleStatusLabels,
    showGenerationFailureRecovery,
    rememberMainChatStreamingTransportProcessorTerminal,
    mountReactMainChatMessageListPanel,
    setMainChatMessageUiFlag,
} from '../../components/main-chat/main-chat-runtime.js';
import { scheduleMainChatMessageListPanelRefresh } from '../chat/main-chat-store.ts';
import { unshallowCharacter } from '../characters/character-lifecycle-service.js';
import { depth_prompt_depth_default, depth_prompt_role_default } from '../characters/lifecycle-ports.js';

function createLiveState(chatRoot) {
    return {
        get generatingAttemptModel() { return generatingAttemptModel; },
        setGeneratingAttemptModel, get chat() { return chat; }, get chat_metadata() { return chat_metadata; },
        get characters() { return characters; }, get chatRoot() { return chatRoot; }, get this_chid() { return this_chid; },
        get main_api() { return main_api; }, get name1() { return name1; }, get name2() { return name2; },
        get extension_prompt_roles() { return extension_prompt_roles; }, get extension_prompt_types() { return extension_prompt_types; },
        get extension_prompts() { return extension_prompts; }, get abortController() { return abortController; },
        get scrollLock() { return scrollLock; }, setScrollLock, get streamingProcessor() { return streamingProcessor; },
        setStreamingProcessor, get is_send_press() { return is_send_press; }, setSending,
        get generation_started() { return generation_started; }, setGenerationStarted,
        get this_edit_mes_id() { return this_edit_mes_id; },
    };
}

function createGenerationShellPorts(dependencies) {
    const {
        itemizedPrompts, generationRuntimeControls, activateSendButtons, deactivateSendButtons,
        clearGenerationAttemptMessage, clearGenerationAutoRecoveryStatus, showGenerationAutoRecoveryStatus,
        showGenerationFailureRecovery, replaceAssistantRecoveryMessage, isAssistantRecoveryMessageId,
        rememberMainChatStreamingTransportProcessorTerminal, getGenerationLifecycleStatusLabels,
        unblockGeneration, getBiasStrings, getNextMessageId, isStreamingEnabled, removeMacros,
        removeRegenerateTurnTail, restoreRegenerateTurnTail, setGenerationProgress,
        scheduleMainChatMessageListPanelRefresh, mountReactMainChatMessageListPanel, isGenerating,
    } = dependencies;

    const {
        showStopButton, unshallowCharacter, setMainChatMessageUiFlag,
    } = dependencies;
    const shellPorts = {
        getLiveState: () => createLiveState(dependencies.chatRoot),
        INTERACTABLE_CONTROL_CLASS, settingsOwner, depth_prompt_depth_default, depth_prompt_role_default,
        itemizedPrompts, regex_placement, system_message_types, SECRET_KEYS, ToolManager, PromptReasoning,
        ReasoningHandler, Stopwatch, setAbortController, Popup, addChatsSeparator, baseChatReplace,
        cleanUpMessage, clearGenerationAttemptMessage, clearGenerationAutoRecoveryStatus,
        activateSendButtons, deactivateSendButtons, deleteLastMessage, doChatInject,
        extractImagesFromData, extractJsonFromData, extractMessageFromData, extractTitleFromData,
        flushWIInjections, getAllExtensionPrompts, getBiasStrings, getCharacterCardFields,
        getExtensionPrompt, getExtensionPromptRoleByName, getGenerationLifecycleStatusLabels,
        getMaxPromptTokens, getNextMessageId, isAssistantRecoveryMessageId, isStreamingEnabled,
        parseMesExamples, pingServer, rememberMainChatStreamingTransportProcessorTerminal,
        removeDepthPrompts, removeLastMessage, removeMacros, removeRegenerateTurnTail,
        restoreRegenerateTurnTail, replaceAssistantRecoveryMessage, saveChatConditional, saveReply,
        generationRuntimeControls, scheduleMainChatMessageListPanelRefresh, sendGenerationRequest,
        sendMessageAsUser, chatPublicationAccessors, buildChatCompletionRequest, sendStreamingRequest,
        setExtensionPrompt, setGenerationProgress, setInContextMessages, showGenerationAutoRecoveryStatus,
        showGenerationFailureRecovery, showStopButton, substituteParams, unblockGeneration,
        unshallowCharacter, addCopyToCodeBlocks, appendMediaToMessage, formatGenerationTimer,
        getStoppingStrings, messageFormatting, mountReactMainChatMessageListPanel,
        processImageAttachment, scrollChatToBottom, appendFileContent, extractReasoningFromData,
        extractReasoningSignatureFromData, getFriendlyTokenizerName, getPresetManager, getRegexedString,
        getTokenCountAsync, hasPendingFileAttachment, sendSystemMessage, collapseNewlines,
        prepareOpenAIMessages, renderStoryString, setOpenAIMessages, shiftDownByOne, shiftUpByOne,
        countOccurrences, isOdd, delay, Generate, addOneMessage, cancelDebouncedChatSave,
        closeMessageEditor, isGenerating, redisplayChat, reloadCurrentChat, saveChatDebounced,
        clamp, createTimeout, shakeElement, updateReasoningUI, setMainChatMessageUiFlag,
    };
    Object.defineProperties(shellPorts, {
        openai_messages_count: { get: () => openai_messages_count, enumerable: true },
        power_user: { get: () => power_user, enumerable: true },
        oai_settings: { get: () => oai_settings, enumerable: true },
        feature_settings: { get: () => feature_settings, enumerable: true },
        secret_state: { get: () => secret_state, enumerable: true },
        animation_duration: { get: () => animation_duration, enumerable: true },
        t: { get: () => t, enumerable: true },
    });
    return shellPorts;
}

export function createGenerationShellRuntimePorts(runtime) {
    const {
        itemizedPrompts, generationRuntimeControls, controls, unblockGeneration,
        getBiasStrings, getNextMessageId, isStreamingEnabled, removeMacros,
        removeRegenerateTurnTail, restoreRegenerateTurnTail, setGenerationProgress, isGenerating,
    } = runtime;
    return createGenerationShellPorts({
        chatRoot,
        itemizedPrompts,
        generationRuntimeControls,
        activateSendButtons: controls.activateSendButtons,
        deactivateSendButtons: controls.deactivateSendButtons,
        showStopButton: controls.showStopButton,
        showGenerationAutoRecoveryStatus,
        showGenerationFailureRecovery,
        clearGenerationAttemptMessage,
        clearGenerationAutoRecoveryStatus,
        replaceAssistantRecoveryMessage,
        isAssistantRecoveryMessageId,
        rememberMainChatStreamingTransportProcessorTerminal,
        getGenerationLifecycleStatusLabels,
        unblockGeneration,
        getBiasStrings,
        getNextMessageId,
        isStreamingEnabled,
        removeMacros,
        removeRegenerateTurnTail,
        restoreRegenerateTurnTail,
        setGenerationProgress,
        scheduleMainChatMessageListPanelRefresh,
        mountReactMainChatMessageListPanel,
        unshallowCharacter,
        setMainChatMessageUiFlag,
        isGenerating,
    });
}
