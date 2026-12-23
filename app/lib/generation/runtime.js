import {
    substituteParams,
    extractMessageBias,
    extractMessageFromData,
    extractJsonFromData,
    flushWIInjections,
} from './prompt-runtime.js';
import {
    createGenerationCallerService,
    createGenerationDispatch,
    generatingAttemptModel,
    streamingProcessor,
    is_send_press,
    abortController,
    setSending,
    setAbortController,
    createGenerationControls,
    buildRawGenerationPrompt,
    installGenerationCompatFacade,
} from './facade.js';
import toastr from '../notifications.js';
import { updateOptionsMenuState } from '../../components/options-menu/options-menu-state.ts';
import { scheduleMainChatMessageListPanelRefresh } from '../chat/main-chat-store.ts';
import { this_chid, name2, getCurrentChatId } from '../characters/workspace-characters.ts';

import { neutralCharacterName, newAssistantChat } from '../chat/session-runtime.js';
import { settingsOwner } from '../settings/runtime.ts';
import { flushEphemeralStoppingStrings } from '../settings/power-user.ts';
import {
    sendOpenAIRequest,
    oai_settings,
    chat_completion_sources,
    getChatCompletionModel,
    amount_gen,
    setAmountGen,
} from './openai/openai.js';
import { main_api } from '../settings/workspace-settings.ts';
import { trimToEndSentence } from '../utils/index.ts';


import { createQuietGenerationLifecycleContract } from './shared-state.ts';
import { createGenerationCommand, createGenerationRequestEnvelope, installGenerationAttemptExecutor } from './shared-state.ts';
import { endPipelineRun } from './pipeline/reply-pipeline.js';


import { t } from '../i18n/runtime.ts';

import { hasPendingFileAttachment } from '../chat/pending-attachment.ts';
import {
    chat,
    chat_metadata,
    getChatMetadataSession,
    editedMessageId as this_edit_mes_id,
    setEditedMessageId,
} from '../../stores/chat-store.ts';
import { setComposerValue, getComposerSnapshot } from '../../stores/composer-store.ts';

import { removeReasoningFromString } from '../chat/reasoning/reasoning.js';
import { system_message_types } from '../chat/messages/system-messages.js';
import { event_types, eventSource } from '../events.ts';

import { executeGenerationRequestInShell, getCurrentGenerationContextIdentity, isUserStoppedGeneration } from './service.ts';
import { cleanUpMessage, scrollChatToBottom } from '../chat/messages/message-service.js';
import { createGenerationRuntimeControls, getGenerationLifecycleService, registerGenerationShellContext } from './generation-shell-context.js';
import { saveChatConditional, saveChatDebounced } from '../chat/chat-ops-service.js';


import {
    mainChatVisibleStartIndices,
    clearMainChatMessageUiState,
    rememberMainChatQuietTransportSnapshot,
    isMainChatQuietTransportStopException,
    resetMainChatStreamingTransportTerminalSnapshot,
    rememberMainChatStreamingTransportProcessorTerminal,
    rememberMainChatStreamingTransportVisibleTerminal,
    mountReactMainChatMessageListPanel,
    redisplayChat,
    flashComposerSendBlocked,
    pendingMainChatEdits,
} from '../../components/main-chat/main-chat-runtime.ts';
import { createGenerationShellContextFromPorts } from './runtime-shell-context.js';
import { createGenerationShellRuntimePorts } from './runtime-shell-ports.js';
import { createRuntimeWorkspaceBridge } from './runtime-workspace.js';
import { createBiasStringReader } from './runtime-bias.js';
import { createGenerationUnblocker } from './runtime-unblock.js';


export function installGenerationContext() {
    const controls = { showStopButton, activateSendButtons, deactivateSendButtons };
    const shellPorts = createGenerationShellRuntimePorts({
        itemizedPrompts,
        generationRuntimeControls,
        controls,
        unblockGeneration,
        getBiasStrings: (...args) => getBiasStrings(...args),
        getNextMessageId,
        isStreamingEnabled,
        removeMacros,
        removeRegenerateTurnTail,
        restoreRegenerateTurnTail,
        setGenerationProgress,
        isGenerating,
    });
    const shellContext = createGenerationShellContextFromPorts(shellPorts);
    registerGenerationShellContext(shellContext);
}

/** @type {Array<{ mesId?: number | string; [key: string]: unknown }>} */
const itemizedPrompts = [];

export const isGenerating = () => is_send_press;

export function isStreamingEnabled() {
    return (
        main_api == 'openai' &&
        oai_settings.stream_openai &&
        !(oai_settings.chat_completion_source == chat_completion_sources.OPENAI && ['o1-2024-12-17', 'o1'].includes(oai_settings.openai_model))
    );
}

const { showStopButton, hideStopButton, activateSendButtons, deactivateSendButtons } = createGenerationControls({
    document: globalThis.document,
    resetTerminal: () => resetMainChatStreamingTransportTerminalSnapshot(),
    emitEnded: () => eventSource.emit(event_types.GENERATION_ENDED, chat.length),
    mountMessageList: () => mountReactMainChatMessageListPanel(),
});

export function createRawPrompt(prompt, api, instructOverride, quietToLoud, systemPrompt, prefill) {
    return buildRawGenerationPrompt(prompt, systemPrompt, prefill, substituteParams);
}

/** @type {{ contextKey?: unknown; explicit?: boolean; top: number } | null} */
let workspaceGenerationScroll = null;
/** @type {{ id?: unknown; toast?: unknown } | null} */
let workspaceSendFailureToast = null;
/** @type {unknown} */
let workspaceSendViewport = null;
const workspaceState = {
    get scroll() { return workspaceGenerationScroll; },
    set scroll(value) { workspaceGenerationScroll = value; },
    get failureToast() { return workspaceSendFailureToast; },
    set failureToast(value) { workspaceSendFailureToast = value; },
    get sendViewport() { return workspaceSendViewport; },
    set sendViewport(value) { workspaceSendViewport = value; },
};


const workspaceBridge = createRuntimeWorkspaceBridge({
    workspaceState,
    document: globalThis.document,
    crypto: globalThis.crypto,
    canRegenerateLastReply: () => canRegenerateLastReply(),
    hasContinuableReply: () => hasContinuableReply(),
    setOptionsMenuRegenerateAvailability: value => setOptionsMenuRegenerateAvailability(value),
    syncOptionsMenuContinueAvailability: () => syncOptionsMenuContinueAvailability(),
    scheduleMainChatMessageListPanelRefresh,
});
const {
    workspaceGeneration,
    getWorkspaceSendReplyViewport,
    getFailedWorkspaceReply,
    installGenerationEvents,
    start: startWorkspaceGeneration,
    preview: previewWorkspaceGeneration,
    usesWorkspaceGeneration,
    getWorkspaceGenerationTarget,
} = workspaceBridge;
export { installGenerationEvents };

const generationRuntimeControls = createGenerationRuntimeControls({
    load: () => import('./attempt-executor.ts'),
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
export function removeRegenerateTurnTail(_signal) {
    return generationCaller.removeRegenerateTurnTail(...arguments);
}

/**
 * Restores a regenerate snapshot after a failed regeneration: removes whatever
 * the failed attempt produced, puts the original turn tail back, and saves.
 * @param {object} snapshot Snapshot returned by removeRegenerateTurnTail
 * @returns {Promise<boolean>} Whether the snapshot was restored
 */
export async function restoreRegenerateTurnTail(_snapshot) {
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

const unblockGeneration = createGenerationUnblocker({
    getStreamingProcessor: () => streamingProcessor,
    setSending,
    activateSendButtons,
    setGenerationProgress,
    flushEphemeralStoppingStrings,
    flushWIInjections,
});
const getBiasStrings = createBiasStringReader({
    extractMessageBias,
    substituteParams,
    system_message_types,
    chat,
});
/**
 * Unblocks the UI after a generation is complete.
 * @param {string} [type] Generation type (optional)
 */
export function getNextMessageId(_type) {
    return chat.length;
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

const document = globalThis.document;

export function setGenerationProgress(progress) {
    const textarea = document.getElementById('send_textarea');
    if (!textarea) return;
    textarea.style.background = progress ? `linear-gradient(90deg, color-mix(in srgb, var(--success-green) 84%, transparent) ${progress}%, transparent ${progress}%)` : '';
    textarea.style.transition = progress ? '0.25s ease-in-out' : '';
}

export function writeGreetingSelectionPending(value) {
    greetingSelectionPending = value;
}

export function writeWorkspaceGenerationScroll(value) {
    workspaceGenerationScroll = value;
}

export function writeWorkspaceSendFailureToast(value) {
    workspaceSendFailureToast = value;
}

export { getBiasStrings };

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

// Re-exports for generation facade and runtime consumers
export * from './facade.js';
export * from './prompt-runtime.js';
export { main_api } from '../settings/workspace-settings.ts';
export { registerGenerationUiPorts } from './ui-ports.js';
export { ensureMessageMediaIsArray, getCharacterAvatar, scrollOnMediaLoad } from '../chat/messages/message-service.js';
export {
    oai_settings,
    chat_completion_sources,
    connectProviderConnection,
    getChatCompletionModel,
    amount_gen,
    max_context,
    sendOpenAIRequest,
    promptManager,
    setupChatCompletionPromptManager,
    buildChatCompletionRequest,
    saveOpenAIPreset,
    applyOpenAIPreset,
} from './openai/openai.js';
export { getPresetManager, saveSettingsStrict } from './presets/preset-manager.js';
export { validateDisabledSamplers } from './presets/samplerSelect.js';
export { init as initToolBindings, getToolBindings, getToolBindingsBridge, reloadUserToolBindings, syncPipelineToolBindings } from './tools/tool-bindings.js';
export { ToolManager } from './tools/tool-calling.js';
export { initReplyPipeline, beginPipelineRun, endPipelineRun } from './pipeline/reply-pipeline.js';
export { getPipelineRunState, normalizeReplyPipeline, pipelineTriggerTag, stripPipelineMarkup } from './pipeline/reply-pipeline-core.js';
export * from './secrets.js';
export * from './variables.js';
export * from './custom-request.js';
export { getGenerationLifecycleService, getGenerationShellContext, registerGenerationShellContext } from './generation-shell-context.js';
