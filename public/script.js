import {
    substituteParams, substituteParamsExtended, substituteParamsLegacy, extractMessageBias,
    name1, extension_prompt_types, extension_prompt_roles, MAX_INJECTION_DEPTH,
    getExtensionPrompt, getExtensionPromptByName, getExtensionPromptMaxDepth, getExtensionPromptRoleByName,
    setExtensionPrompt, removeDepthPrompts, getStoppingStrings, baseChatReplace, createLazyFields,
    getCharacterCardFieldsLazy, getCharacterCardFields, converter, reloadMarkdownProcessor,
    extractMessageFromData, extractJsonFromData,
    doChatInject, flushWIInjections, getAllExtensionPrompts, patchMarkdownProcessor, extractTitleFromData, extractImagesFromData,
} from '/react/login/workspace/prompt-runtime.js';
export {
    substituteParams, substituteParamsExtended, substituteParamsLegacy, extractMessageBias,
    name1, extension_prompt_types, extension_prompt_roles, MAX_INJECTION_DEPTH,
    getExtensionPrompt, getExtensionPromptByName, getExtensionPromptMaxDepth, getExtensionPromptRoleByName,
    setExtensionPrompt, removeDepthPrompts, getStoppingStrings, baseChatReplace, createLazyFields,
    getCharacterCardFieldsLazy, getCharacterCardFields, converter, reloadMarkdownProcessor,
    extractMessageFromData, extractJsonFromData,
};
import toastr from './scripts/notifications.js';
import {
    generation_started, generatingAttemptModel, scrollLock, streamingProcessor, is_send_press, abortController, extension_prompts,
    setGenerationStarted, setGeneratingAttemptModel, setScrollLock, setStreamingProcessor, setSending, setAbortController,
    withGeneratingModel, findRegenerateTurnStart, setExtensionPrompts, createGenerationControls,
    buildRawGenerationPrompt, createGenerationCallerService, createGenerationDispatch, createUserMessageService,
    captureWorkspaceWorldRuntime as captureWorkspaceWorldRuntimeWithPorts, createWorkspaceGeneration,
    createWorkspaceGenerationPreparation, createWorkspaceGenerationRequest, getWorkspaceGenerationTargetSnapshot,
    createSettingsWriteOwner, createWorkspaceDrawerService,
    installWorkspaceDrawerPorts, getInstalledWorkspaceDrawerService, setWorkspaceDrawerCloseGuard as setRuntimeWorkspaceDrawerCloseGuard,
    installWorkspaceChildSlotOwner, createWorkspaceChildSlotOwner, createWorkspaceShellPanelResult,
    completeWorkspaceRouteHydration,
    syncWorkspaceSessionFromRuntime,
    syncWorkspaceSessionOnlineStatus,
    installWorkspaceRuntimeCommands, installWorkspaceRuntimeAccessors, syncWorkspaceRuntimeState,
    parseMesExamples,
    systemUserName,
    system_avatar,
    initializeWorkspace,
    initializeWorkspaceUi,
    bindWorkspacePanelDismissal,
    prepareWorkspaceRuntime,
    fixViewport,
    initStandaloneMode,
    completeWorkspaceStartup,
    createDeferredWorkspaceStartup,
    createWorkspaceRealtimeCoordinator,
    publishWorldInfoPanelProps,
    clearWorldInfoPanelProps,
    createLegacyDialogueRuntime,

    publishCharacterAuthoringPanelProps,
    clearCharacterAuthoringPanelProps,
    publishCharacterLibraryPanelProps,
    clearCharacterLibraryPanelProps,
    publishWorkspaceMainChat,
    installAuxiliaryPanelPorts,
    openPromptInspector,
    closePromptInspector,
    openChatMemory,
    closeChatMemory,
    openWireLog,
    closeWireLog,
} from '/react/login/workspace/runtime.js';
import {
    Generate,
    generateQuietPrompt,
    generateRawData,
    generateRaw,
    stopGeneration,
    sendGenerationRequest,
    sendStreamingRequest,
    installGenerationCompatFacade,
} from '/react/login/workspace/generation-compat.js';
export {
    Generate,
    generateQuietPrompt,
    generateRawData,
    generateRaw,
    stopGeneration,
    sendGenerationRequest,
    sendStreamingRequest,
};
import {
    applyWorldInfoNativeToolbarPresentation,
    applyWorldInfoNativeEditorPresentation,
} from '/react/login/workspace/world-info-presentation.js';
import {
    createBackgroundSettingsController,
    createGenerationParamsController,
    createWorkspaceSettingsLifecycle,
    createRuntimeSettingsPersistence,
    getWorkspaceSettingsOwner,
    settings,
    settingsReady,
    online_status,
} from '/react/login/workspace/settings.js';
export { settings, settingsReady, online_status, abortStatusCheck } from '/react/login/workspace/settings.js';
export { streamingProcessor, is_send_press, withGeneratingModel, extension_prompts, parseMesExamples, systemUserName, system_avatar };
import {
    getAuthoringOwner,
    getCharactersOwner,
    characters,
    this_chid,
    name2,
    menu_type,
    create_save,
    normalizeCharacterId,
    default_user_avatar,
    getThumbnailUrl,
    getCharacterSource as getCharacterSourceFromCard,
    characterToEntity,
    tagToEntity,
    createCharacterListEntities,
    createCharacterListPublication,
    createCharacterExportPopupAdapter,
} from '/react/login/workspace/characters.js';
export { characters, this_chid, name2, menu_type, create_save } from '/react/login/workspace/characters.js';
export { default_user_avatar, getThumbnailUrl } from '/react/login/workspace/characters.js';
export { getCharacters, getOneCharacter, unshallowCharacter } from '/react/login/workspace/character-lifecycle.js';
import * as chatDomain from './scripts/chat-domain.js';

const chatOperations = {
    getCurrentChatId: chatDomain.getCurrentChatId,
    renameChat: chatDomain.renameChat,
};
const chatLifecycle = {
    updateChatMetadata: chatDomain.updateChatMetadata,

};
const messageEditDeleteCommands = chatDomain.createMessageEditDeleteCommands({
    getChat: () => chat,
    regexPlacement: regex_placement,
    regexEdit: (text, placement, options) => getRegexedString(text, placement, options),
    extractMessageBias,
    substitute: text => substituteParams(text),
    removeMacros: (...args) => removeMacros(...args),
    closeMessageEditor: (...args) => closeMessageEditor(...args),
    isGenerating: () => Boolean(is_send_press),
    getBulkDeleteController: () => bulkDeleteController,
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
const reloadOperations = chatDomain.createReloadOperations({
    preserveNeutralChat: (...args) => preserveNeutralChat(...args),
    clearChat: (...args) => clearChat(...args),
    getChat: (...args) => getChat(...args),
    resetChatState: (...args) => resetChatState(...args),
    restoreNeutralChat: (...args) => restoreNeutralChat(...args),
    getCharacters: (...args) => getCharacters(...args),
    printMessages: (...args) => printMessages(...args),
    emitEvent: (...args) => eventSource.emit(...args),
    getCurrentChatId: (...args) => getCurrentChatId(...args),
    eventTypes: event_types,
    state: {
        get this_chid() { return this_chid; },
    },
});
const chatSaveGuard = chatDomain.createChatSaveGuard({
    getChatSaveTimeout: () => chatSaveTimeout,
    setChatSaveTimeout: value => { chatSaveTimeout = value; },
});
const chatResultOperations = chatDomain.createChatResultOperations({
    getChatState: () => ({ chat, thisChid: this_chid, name2 }),
    getCharacterState: () => ({ characters, thisChid: this_chid, name2 }),
    setCharacterName: (...args) => setCharacterName(...args),
    getFirstMessage: (...args) => getFirstMessage(...args),
    saveChatConditional: (...args) => saveChatConditional(...args),
    printMessages: (...args) => printMessages(...args),
    selectCharacter: (...args) => select_selected_character(...args),
    emitEvent: (...args) => eventSource.emit(...args),
    getCurrentChatId: (...args) => getCurrentChatId(...args),
    eventTypes: event_types,
});
const firstMessageFactory = chatDomain.createFirstMessageFactory({
    getCharacterState: () => ({ characters, thisChid: this_chid, name2 }),
    getRegexedString: (...args) => getRegexedString(...args),
    regexPlacement: regex_placement,
    getMessageTimeStamp: (...args) => getMessageTimeStamp(...args),
    buildGreetingOptions: (...args) => buildGreetingOptions(...args),
});
const chatHistoryOperations = chatDomain.createHistoryOperations({
    getCharacterState: () => ({ characters, thisChid: this_chid }),
    getRequestHeaders: (...args) => getRequestHeaders(...args),
    getThumbnailUrl: (...args) => getThumbnailUrl(...args),
});
const pastChatsPresenter = chatDomain.createPastChatsPresenter({
    getCurrentChatDetails: (...args) => getCurrentChatDetails(...args),
    loadWorkspacePanelsModule: (...args) => loadWorkspacePanelsModule(...args),
    getSelectChatListBridge: module => getReactSelectChatListBridge(module),
    debounce: (...args) => debounce(...args),
    refreshChatBackupsBrowser: () => window.dispatchEvent(new Event('emberdesk:chat-backups-refresh')),
    getSelectChatPresentation: () => selectChatPopupPresentation,
});

const settingsOwner = getWorkspaceSettingsOwner();
const charactersOwner = getCharactersOwner();
const authoringOwner = getAuthoringOwner();

import {
    moment,
    DOMPurify,
    hljs,
    SVGInject,
    Popper,

} from './lib.js';

import { humanizedDateTime, favsToHotswap, getMessageTimeStamp, isMobile, initRossMods } from './scripts/RossAscends-mods.js';
import { applyResetChatState } from './scripts/chat-state-reset.js';
import { createChatImportOperation } from './scripts/chat-import-protocol.js';

import {
    getWorldInfoSettings,
    setWorldInfoSettings,
    importEmbeddedWorldInfo,
    checkEmbeddedWorld,
    charSetAuxWorlds,
    charUpdatePrimaryWorld,
    flushDeletedWorldsFromUI,
    world_info,
    world_names,
    setWorldInfoButtonClass,
    initWorldInfo,

    rehydrateWorldInfoPanel,
    selectWorldInfoEditorIndex,
    applyWorldInfoSearchQuery,
    applyWorldInfoSortOption,
    setWorldInfoGlobalActiveNames,
    createWorldInfoEntryFromEditor,
    promptToCreateWorldInfo,
    requestWorldInfoImportSelection,
    exportCurrentWorldInfo,
    renameCurrentWorldInfo,
    duplicateCurrentWorldInfo,
    deleteCurrentWorldInfo,
    refreshCurrentWorldInfoEditor,
    selectWorldInfoWorkbenchEntry,
    setWorldInfoSelectionBlocked,
    setWorldInfoOperationListener,
    openWorldInfoEditor,
    updateWorldInfoWorkbenchEntryFields,
    getWorldInfoReactPanelState,
    worldInfoSelectorRuntime,
    loadWorldInfo,
    worldInfoCache,
    backfillWorldInfoMemosFromWorkbench,
    promptApplyWorldInfoCurrentSorting,
    bulkDeleteWorldInfoEntries,
    bulkSetWorldInfoEntriesEnabled,
    promptMoveOrCopyWorldInfoEntry,
    updateWorldInfoScanDepth,
} from './scripts/world-info.js';
import { WorldInfoBuffer } from './scripts/world-info-service.js';
import { openBoundWorldInfoBook } from './scripts/world-info-bound-book.js';
import { createWorldInfoMountScheduler } from './scripts/world-info-workbench-service.js';
import { scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices } from './scripts/import-confirm-dialog.js';

import {
    collapseNewlines,
    loadPowerUserSettings,
    power_user,

    renderStoryString,
    sortEntitiesList,
    registerDebugFunction,
    flushEphemeralStoppingStrings,

    forceCharacterEditorTokenize,
    applyPowerUserSettings,
    applyStylePins,
    applyCharacterSortSelection,
} from './scripts/power-user.js';

import {
    setOpenAIMessages,
    setupChatCompletionPromptManager,
    prepareOpenAIMessages,
    sendOpenAIRequest,
    buildChatCompletionRequest,
    loadOpenAISettings,
    oai_settings,
    openai_messages_count,
    promptManager,
    chat_completion_sources,
    getChatCompletionModel,
    getOpenAIModelList,
    isOpenAIPresetDirty,
    initOpenAI,
    installOpenAIContext,
    connectProviderConnection,
    testProviderConnection,
    installOpenAIPresetService,
    refreshOpenAIPresetService,
    installProviderConnectionService,
    amount_gen, max_context, main_api, setAmountGen, setMaxContext, setMainApi,
} from './scripts/openai.js';
export { amount_gen, max_context, main_api };

import {
    backToMainChat,
    initBranchUI,
    showBranchChatButtons,
} from './scripts/chat-branch.js';

import {
    debounce,
    delay,
    trimToEndSentence,
    countOccurrences,
    isOdd,
    sortMoments,
    timestampToMoment,
    download,
    isDataURL,
    getCharaFilename,
    waitUntilCondition,
    escapeRegex,

    onlyUnique,
    getBase64Async,
    humanFileSize,
    Stopwatch,

    ensureImageFormatSupported,
    flashHighlight,

    isElementInViewport,
    copyText,
    escapeHtml,
    saveBase64AsFile,
    uuidv4,
    equalsIgnoreCaseAndAccents,
    importFromExternalUrl,
    shiftUpByOne,
    shiftDownByOne,
    canUseNegativeLookbehind,
    trimSpaces,
    clamp,
    shakeElement,
    createTimeout,
    cancelDebounce,
} from './scripts/utils.js';
import { CHAT_TRUNCATION, debounce_timeout, MEDIA_SOURCE, MEDIA_TYPE } from './scripts/constants.js';

import {
    cancelDebouncedMetadataSave,
    feature_settings,
    initCoreFeatures,
} from './scripts/feature-settings.js';

import { initMacroAutoComplete } from './scripts/autocomplete/MacroAutoComplete.js';
import { initFrontendFrameController } from './scripts/frontend-frame-controller.js';
import {
    tag_map,
    tags,
    filterByTagState,
    isBogusFolder,
    isBogusFolderOpen,
    chooseBogusFolder,
    loadTagsSettings,
    printTagFilters,
    createCharacterTagFilterViewState,
    cycleCharacterTagFilterState,
    setCharacterTagFilterState,
    onClearAllFiltersClick,
    openCharacterTagManager,
    runCharacterTagFilterAction,
    getTagKeyForEntity,

    getDraftTagIds,
    clearDraftCharacterTags,
    assignTagIdsToAvatar,
    deleteTagKey,
    renameTagKey,
    importTags,
    tag_filter_type,
    compareTagsForSort,
    initTags,
    applyTagsOnCharacterSelect,
    tag_import_setting,
    applyCharacterTagsToMessageDivs,
} from './scripts/tags.js';
import { initSecrets, readSecretState, secret_state, SECRET_KEYS } from './scripts/secrets.js';
import {
    createQuietGenerationLifecycleContract,
} from './scripts/chat-generation-lifecycle.js';
import {
    createGenerationCommand,
    createGenerationRequestEnvelope,
    installGenerationAttemptExecutor,
} from './scripts/chat-generation-command-service.js';


import { installPromptManagerDomain } from './scripts/PromptManager.js';
import { normalizeReplyPipeline, pipelineTriggerTag } from './scripts/reply-pipeline-core.js';
import { endPipelineRun } from './scripts/reply-pipeline.js';
import { createToolAction, normalizeToolBindings } from './scripts/tool-bindings-core.js';
import { installToolBindingsServiceFactory, syncPipelineToolBindings } from './scripts/tool-bindings.js';
import { getRegexedString, regex_placement } from './scripts/extensions/regex/engine.js';
import { FILTER_STATES, FILTER_TYPES, entitiesFilter, initializeEntitiesFilter, isFilterState } from './scripts/filters.js';
import { initLocales, t, translate } from './scripts/i18n.js';
import { countTokensOpenAIAsync, getFriendlyTokenizerName, getTokenCountAsync, initTokenizers, saveTokenCache } from './scripts/tokenizers.js';
import { loader } from './scripts/action-loader.js';
import { resolvePersistedCurrentVersion, resolveStartupSettingsPlan } from './scripts/startup-helpers.js';

import { setSelectedWorldInfo } from './scripts/world-info-state.js';
import { ensurePanel, registerPanelHook } from './scripts/deferred-panels.js';
import { getCharacterCardTagId } from './scripts/deferred-panel-replays.js';
import { characterGroupOverlay, initializeCharacterGroupOverlay } from './scripts/BulkEditOverlay.js';
export { characterGroupOverlay, entitiesFilter };
import { beginSettingsSaveSnapshot, finishSettingsSaveSnapshot } from './scripts/character-sort-save-guard.js';
import { appendFileContent, hasPendingFileAttachment, populateFileAttachment, decodeStyleTags, encodeStyleTags, normalizeStyleTagsForMarkdown, preserveNeutralChat, restoreNeutralChat, formatCreatorNotes, initChatUtilities, openFileAttachmentPicker, addDOMPurifyHooks } from './scripts/chats.js';
import {
    getPresetManager,
    initPresetManager,
    installPresetManagerContext,
} from './scripts/preset-manager.js';
import { getLastMessageId, initMacros } from './scripts/macros.js';
import { getCurrentUserHandle, setUserControls } from './scripts/user.js';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup, fixToastrForDialogs, installPopupRuntime } from './scripts/popup.js';
import { renderTemplate, renderTemplateAsync } from './scripts/templates.js';
import { initCustomSelectedSamplers, validateDisabledSamplers } from './scripts/samplerSelect.js';
import { DragAndDropHandler } from './scripts/dragdrop.js';
import { INTERACTABLE_CONTROL_CLASS, initKeyboard } from './scripts/keyboard.js';
import { showWorldInfoCascadeDialog } from './scripts/world-cascade-dialog.js';
import { initDynamicStyles } from './scripts/dynamic-styles.js';
import { AbortReason } from './scripts/util/AbortReason.js';
import {
    buildMainChatRowLifecycleContract,
    buildMainChatWindowingContract,
} from './scripts/chat-message-render-descriptor.js';
import {
    buildMainChatSnapshotFromLegacyChat,
    invalidateMainChatRenderProjection,
} from '/react/login/workspace/chat-render-model.js';
import { chat, chat_metadata, isChatSaving, setChatMetadata, setChatSaving } from '/react/login/workspace/chat-state.js';
export { chat, chat_metadata, isChatSaving } from '/react/login/workspace/chat-state.js';
import { getStreamingControlState } from './scripts/chat-streaming-control-state.js';
import { getMainChatComposerState } from './scripts/main-chat-composer-state.js';
import { getComposerValue, setComposerValue, getComposerSnapshot, subscribeComposerState, updateComposerInteraction, requestComposerFocus, setComposerDraftContext, renameComposerDraftContext } from './scripts/main-chat-composer-service.js';


import { getMainChatStreamingTransportState } from './scripts/main-chat-streaming-transport-state.js';
import { buildGreetingOptions, canSwitchGreeting } from './scripts/main-chat-greetings.js';
import { createChatMessageActionsController } from './scripts/chat-message-actions-controller.js';
import { transitionOpacity } from './scripts/chat-ui-motion.js';
import { ToolManager } from './scripts/tool-calling.js';
import { applyBrowserFixes } from './scripts/browser-fixes.js';
import { initBulkEdit } from './scripts/bulk-edit.js';
import { getContext } from './scripts/st-context.js';
import { extractReasoningFromData, extractReasoningSignatureFromData, initReasoning, PromptReasoning, ReasoningHandler, removeReasoningFromString, updateReasoningUI } from './scripts/reasoning.js';
import { accountStorage } from './scripts/util/AccountStorage.js';

import { getSystemMessageByType, initSystemMessages, SAFETY_CHAT, sendSystemMessage, system_message_types, system_messages } from './scripts/system-messages.js';
import { event_types, eventSource } from './scripts/events.js';
import { initAccessibility } from './scripts/a11y.js';
import { createChatRecoveryCoordinator } from './scripts/chat-recovery-coordinator.js';
import { createChatHistoryCommands } from './scripts/chat-history-commands.js';
import { bindNumericInputWheel } from './scripts/numeric-input-wheel.js';
import { bindMessageEditAutofit, bindMessageAvatarPreview } from './scripts/message-dom-effects.js';
import { replaceCharacterCard } from './scripts/character-card-replacement.js';
import { installWorkspaceInteractionCommands } from './scripts/workspace-interaction-commands.js';
import { AudioPlayer } from './scripts/audio-player.js';
import { SimpleMutex } from './scripts/util/SimpleMutex.js';
import { restoreChatBackup } from './scripts/chat-backups.js';
import { compressRequest, setRequestCompressionConfig } from './scripts/request-compression.js';
import {
    createCharacterAuthoringDraft,
    createCharacterAuthoringDraftFromCreateState,
    getCharacterAuthoringDirtyFields,
} from './scripts/character-authoring.js';
import { createWorkspacePanelCommandPort } from './scripts/workspace-panel-host-controller.js';
import { WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS, createWorkspacePanelFallbackResult, createWorkspacePanelMountedResult } from './scripts/workspace-panel-mount-contract.js';
import { getMainChatFailure, showMainChatFailure } from './scripts/main-chat-failure.js';
import { registerWorldInfoShellContext } from './scripts/world-info-shell-context.js';
import {
    createPromptTokenUtilities,
    executeGenerationRequestInShell,
    getCurrentGenerationContextIdentity,
    isUserStoppedGeneration,
    previewNextGenerationRequest,
    updateEditArrowClasses,
} from '/react/login/workspace/generation-service.js';
import {
    acknowledgeLegacyCharacterWrite,
    createOrEditCharacter,
    duplicateCharacter as duplicateCharacterInLifecycle,
    deleteCharacter,
    getCharacters,
    getOneCharacter,
    installCharacterReadPorts,
    openCharacterWorldPopup,
    renameCharacter,
    runCharacterNavigation,
    unshallowCharacter,
    confirmCharacterDeletion,
    saveCharacterAuthoringFromPayload,
    selectCharacterById as selectCharacterInLifecycle,
    select_selected_character,
    setCharacterSelectionVisibility,
} from './scripts/character-lifecycle-service.js';
import {
    addCopyToCodeBlocks,
    addOneMessage,
    appendMediaToMessage,
    cleanUpMessage,
    ensureMessageMediaIsArray,
    formatCharacterAvatar,
    formatGenerationTimer,
    getCharacterAvatar,
    getMediaDisplay,
    getMediaIndex,
    getMessageTextHTML,
    messageFormatting,
    processImageAttachment,
    replaceGenerationRecoveryMessage,
    saveReply,
    scrollOnMediaLoad,
    scrollChatToBottom,
    updateMessageBlock,
    updateMessageElement,
} from './scripts/message-service.js';
import { registerMessageShellContext } from './scripts/message-shell-context.js';
import { createChatMessageCommands } from './scripts/chat-message-commands.js';
import { createChatMessageRowCommands } from './scripts/chat-message-row-commands.js';
import { isCharacterExternalMediaAllowed } from './scripts/external-media-policy.js';
import { setCharacterExternalMediaAuthorization } from './scripts/character-external-media-authorization.js';
export {
    clearChat,
    closeCurrentChatForDelete,
    deleteCharacterChatByName,
    displayChats,
    getChat,
    getPastCharacterChats,
    loadEarlierChatMessages,
    openCharacterChat,
    printMessages,
    renameCharacterChat,
    renamePastChats,
    saveChat,
    saveChatConditional,
    saveChatDebounced,
};
export {
    createOrEditCharacter,
    deleteCharacter,
    renameCharacter,
    select_selected_character,
};
export {
    updateEditArrowClasses,
};
export {
    addCopyToCodeBlocks,
    addOneMessage,
    appendMediaToMessage,
    cleanUpMessage,
    ensureMessageMediaIsArray,
    formatCharacterAvatar,
    getCharacterAvatar,
    getMediaDisplay,
    getMediaIndex,
    getMessageTextHTML,
    messageFormatting,
    scrollOnMediaLoad,
    scrollChatToBottom,
    updateMessageBlock,
    updateMessageElement,
    saveReply,
};
import { createGenerationRuntimeControls, getGenerationLifecycleService, registerGenerationShellContext } from './scripts/generation-shell-context.js';
import { registerCharacterLifecycleShellContext } from './scripts/character-lifecycle-shell-context.js';
import { registerCharacterTagsShellContext } from './scripts/character-tags-shell-context.js';

import { readStoredUiLocale } from './scripts/ui-locale.js';
import {
    clearChat,
    closeCurrentChat as closeCurrentChatService,
    doNewChat as doNewChatService,
    closeCurrentChatForDelete,
    deleteCharacterChatByName,
    displayChats,
    fetchChatHistory,
    getChat,
    getCurrentChatGenerationTarget,
    getPastCharacterChats,
    hasUnresolvedChatWrite,
    shouldPreserveCharacterChatTarget,
    withCurrentChatDeleteVersion,
    getChatSessionVersion,
    loadEarlierChatMessages,
    openCharacterChat,
    prepareChatTransition,
    printMessages,
    renameChat as renameChatService,
    deleteLastMessage as deleteLastMessageService,
    deleteMessage as deleteMessageService,
    renameCharacterChat,
    renamePastChats,
    retryPendingChatOperations,
    saveChat,
    saveChatConditional,
    saveChatDebounced,
    saveMetadata,

    selectChatGreeting,
    openCharacterChatLegacy,
    updateRemoteChatName as updateRemoteChatNameService,
} from './scripts/chat-ops-service.js';
import { createWorkspaceConnectivityController } from './scripts/workspace-connectivity.js';
import { createWorkspaceRealtimeClient, publishLocalWorkspaceEvent, withWorkspaceTabHeader } from './scripts/workspace-realtime.js';

import { registerChatOpsShellContext } from './scripts/chat-ops-shell-context.js';
import { createCharacterListLifecycle } from './scripts/character-list-state.js';
import {
    CHARACTER_LIST_PAGE_SIZE_OPTIONS,
    createCharacterBulkDeletePagePlan,
    createCharacterDeleteReconcilePlan,
    createCharacterListEntitySnapshot,
    createCharacterListPageRenderPlan,
    getCharacterListPageEntities,
    getCharacterListPaginationRangeLabel,
    shouldSuppressCharacterDeleteListReprintState,
} from './scripts/character-list-render-state.js';
import { parseCharacterLibraryFetchResponse } from './scripts/character-library-query-helpers.js';
import { loadWorkspacePanelsModule } from './scripts/workspace-panels-react-bridge.js';
import { initChatMemory, getChatMemoryDisplayItems } from './scripts/chat-memory-service.js';
import { fetchWithCsrfRecovery, getRequestHeaders, loadCsrfToken, refreshCsrfToken } from './scripts/request-context.js';
import { getCharacterPatchVersion } from './scripts/character-version.js';
import { createCharacterImportExportOperations, createCharacterCardOperations, createCharacterCompatibilityBindings, createAuthoringCharacterOperations, createCharacterQueries, createCharacterSaveScheduler, createCharacterDeleteReconciliation } from '/react/login/workspace/characters.js';
import { createReactRuntimeProvider } from './scripts/react-runtime-provider.js';

const runtimeSettingsConflict = createSettingsWriteOwner();

const reactRuntimePort = createReactRuntimeProvider({
    getContext: () => ({ ...getContext(), providerStatus: settingsOwner.getOnlineStatus() }),
    eventSource,
    eventTypes: event_types,
    commands: {
        settingsWriteOwner: runtimeSettingsConflict,
        submitMessage: input => sendTextareaMessage({ ...getComposerSnapshot(), value: String(input ?? '') }),
        stopGeneration: () => stopGeneration(),
        loadEarlier: anchorId => {
            const numericAnchorId = Number(anchorId);
            return loadEarlierChatMessages(
                Number.isInteger(numericAnchorId) && numericAnchorId >= 0 ? numericAnchorId : null,
            );
        },
        saveSettings: (settings, baseline, revision, editedPaths) => runtimeSettingsPersistence.publishForm(settings, revision, editedPaths, canApply => {
            // A response already in flight may arrive after a runtime conflict.
            // Do not let it replace any of the still-unreconciled local values.
            if (runtimeSettingsConflict.hasConflict()) return;
            const context = getContext();
            const mappings = [
                ['chatCompletionSettings', 'oai_settings'],
                ['powerUserSettings', 'power_user'],
                ['featureSettings', 'feature_settings'],
            ];

            for (const [runtimeKey, settingsKey] of mappings) {
                const runtimeSettings = context?.[runtimeKey];
                const savedSettings = settings?.[settingsKey];
                if (
                    runtimeSettings
                    && typeof runtimeSettings === 'object'
                    && savedSettings
                    && typeof savedSettings === 'object'
                ) {
                    const previousModel = runtimeKey === 'chatCompletionSettings'
                        ? runtimeSettings.openai_model
                        : undefined;
                    // React-owned power_user fields carry legacy DOM-change side
                    // effects (the retired Advanced Formatting drawer used to run
                    // them on input). Diff them here so a React save applies the
                    // same live behavior.
                    const previousTokenizer = runtimeKey === 'powerUserSettings'
                        ? runtimeSettings.tokenizer
                        : undefined;
                    if (runtimeKey === 'powerUserSettings') {
                        // These lists are owned by the character editor, not the
                        // Settings form. Its saved snapshot may predate a revoke.
                        const otherSettings = { ...savedSettings };
                        delete otherSettings.external_media_allowed_overrides;
                        delete otherSettings.external_media_forbidden_overrides;
                        delete otherSettings.external_media_authorization_canonical_ids;
                        for (const [key, value] of Object.entries(otherSettings)) {
                            if (canApply([settingsKey, key]) && (!baseline || JSON.stringify(runtimeSettings[key]) === JSON.stringify(baseline[settingsKey]?.[key]))) runtimeSettings[key] = value;
                        }
                    } else {
                        for (const [key, value] of Object.entries(savedSettings)) {
                            if (canApply([settingsKey, key]) && (!baseline || JSON.stringify(runtimeSettings[key]) === JSON.stringify(baseline[settingsKey]?.[key]))) runtimeSettings[key] = value;
                        }
                    }
                    if (runtimeKey === 'chatCompletionSettings'
                        && previousModel !== undefined
                        && runtimeSettings.openai_model !== previousModel) {
                        void eventSource.emit(event_types.CHATCOMPLETION_MODEL_CHANGED, runtimeSettings.openai_model);
                    }
                    if (previousTokenizer !== undefined && runtimeSettings.tokenizer !== previousTokenizer) {
                        forceCharacterEditorTokenize();
                    }
                }
            }
            refreshOpenAIPresetService();
        }),
        hasSettingsConflict: () => runtimeSettingsConflict.hasConflict(),
        getSettingsConflictRows: () => runtimeSettingsPersistence.conflictRows(),
        resolveSettingsConflict: choices => runtimeSettingsPersistence.resolveConflict(choices),
        downloadSettingsRecovery: () => {
            const snapshot = runtimeSettingsPersistence.recoveryDocument();
            download(JSON.stringify(snapshot, null, 2), 'emberdesk-unsaved-settings.json', 'application/json');
        },
        connectProvider: input => connectProviderConnection(input),
        testProviderConnection: input => testProviderConnection(input),
    },
});

if (globalThis.location?.pathname === '/' && globalThis.location?.search.includes('emberdesk_perf_hooks=1')) {
    globalThis.__emberDeskPerf = {
        deleteCharacter,
        getPastCharacterChats,
        measureCharacterSearchForPerf,
        openCharacterLibraryForPerf: openWorkspaceShellCharacterLibrary,
        resetCharacterLibraryPanelForPerf,
        printCharacters,
    };
}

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

registerWorldInfoShellContext({
    saveSettings: () => saveSettings(),
    substituteParams: (value) => substituteParams(value),
    getRequestHeaders: (options) => getRequestHeaders(options),
    getChatMetadata: () => chat_metadata,
    getCurrentCharacterId: () => this_chid,
    getCharacterWorldDraftIdentity: () => getCharacterWorldDraftIdentity(),
    getCharacters: () => characters,
    saveCharacterDebounced: () => saveCharacterDebounced(),
    getMenuType: () => menu_type,
    eventSource,
    eventTypes: event_types,
    getExtensionPromptByName: (promptName, promptMap) => getExtensionPromptByName(promptName, promptMap),
    saveMetadata: () => saveMetadata(),
    getCurrentChatId: () => getCurrentChatId(),
    get extensionPromptRoles() { return extension_prompt_roles; },
    getCreateSave: () => create_save,
    createOrEditCharacter: () => createOrEditCharacter(),
    getName1: () => name1,
    getOneCharacter: (avatar) => getOneCharacter(avatar),
    persistEmbeddedWorldLink,
    selectSelectedCharacter: (chid, options) => select_selected_character(chid, options),
    getCharaFilename: (chid, options) => getCharaFilename(chid, options),
    getTagKeyForEntity: (entityId) => getTagKeyForEntity(entityId),
    getTokenCountAsync: (text, padding) => getTokenCountAsync(text, padding),
    getRegexedString: (content, placement, options) => getRegexedString(content, placement, options),
    regexPlacement: regex_placement,
    getExtensionContext: () => getContext(),
    get powerUserSettings() { return power_user; },
    get featureSettings() { return feature_settings; },
    toastr,
    showWarningToast: (message, title) => toastr.warning(message, title),
    openWorldInfoPanel: () => openWorkspaceShellWorldInfo(),
});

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
    buildUserMessage: (...args) => buildUserMessage(...args),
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
const chatRecovery = createChatRecoveryCoordinator({
    snapshot: () => ({ messages: chat, metadata: chat_metadata, editor: Array.from(mainChatMessageUiState.entries()), composer: getComposerSnapshot() }),
    getSelectedCharacter: () => characters[this_chid],
    getChatSessionVersion,
    shouldPreserveCharacterChatTarget, withCurrentChatDeleteVersion,
    leaveTemporary: () => workspaceGeneration.leaveTemporary(),
    replaceCurrentChat,
});
const { captureChatSaveRecovery, preserveChatSaveConflict, installChatRecovery, beforeClearRecovery, deleteHistoryChatConditional, delChat } = chatRecovery;
const { runHistoryRowCommand, runOptionsMenuCommand } = createChatHistoryCommands({
    panels: () => optionsMenuModuleRef,
    openHistory: () => selectChatPopupPresentation?.open(),
    closeHistory: () => selectChatPopupPresentation?.close(),
    closeOptionsMenu: () => optionsMenuModuleRef?.closeOptionsMenu(),
    getTarget: () => ({ avatar: characters[this_chid]?.avatar, chat: getCurrentChatId(), session: getChatSessionVersion(), account: getCurrentUserHandle() }),
    hasCharacter: () => this_chid !== undefined,
    isSending: () => Boolean(is_send_press),
    getAnimationDuration: () => animation_duration,
    getUserName: () => name1,
    delChat, openCharacterChat, renameChat, saveChatConditional, displayPastChats,
    renderTemplateAsync, doNewChat, continueLastReply, canRegenerateLastReply,
    openMessageDelete, regenerateLastReply, closeCurrentChat, newAssistantChat,
    openChatMemoryPanel, openWireLogPanel, backToMainChat, openFileAttachmentPicker, importCharacterChat,
});
installWorkspaceInteractionCommands({
    runHistoryRowCommand,
    runDialoguePopupCommand,
    runDeleteMessageCommand: () => bulkDeleteController?.finish(),
    callPopup: (...args) => callPopup(...args),
});

registerChatOpsShellContext({
    publishChatEvent: (type, ...args) => eventSource.emit(event_types[type], ...args),
    state: {
        set chat_metadata(value) { setChatMetadata(value); },
        set extension_prompts(value) { setExtensionPrompts(value); },
        set selected_button(value) { selected_button = value; },
        set this_edit_mes_id(value) { this_edit_mes_id = value; },
        get characters() { return characters; },
        get chat() { return chat; },
        get chatElement() { return chatRoot; },
        get chat_metadata() { return chat_metadata; },
        get extension_prompts() { return extension_prompts; },
        get is_delete_mode() { return bulkDeleteController?.getSnapshot().active ?? false; },
        get is_send_press() { return is_send_press; },
        get mainChatMessageUiState() { return mainChatMessageUiState; },
        get mainChatVisibleStartIndices() { return mainChatVisibleStartIndices; },
        get name2() { return name2; },
        get neutralCharacterName() { return neutralCharacterName; },
        get selected_button() { return selected_button; },
        get this_chid() { return this_chid; },
        get this_edit_mes_id() { return this_edit_mes_id; },
        get DEFAULT_SAVE_EDIT_TIMEOUT() { return DEFAULT_SAVE_EDIT_TIMEOUT; },
        get power_user() { return power_user; },
        get itemizedPrompts() { return itemizedPrompts; },
        get loader() { return loader; },
        get menu_type() { return menu_type; },
        get system_message_types() { return system_message_types; },
        get chatSaveTimeout() { return chatSaveTimeout; },
        set chatSaveTimeout(value) { chatSaveTimeout = value; },
        get isChatSaving() { return isChatSaving; },
        set isChatSaving(value) { setChatSaving(value); },
        get generationPending() { return generationCaller.generationEntryPending || generationCaller.regenerateRequestInFlight; },

        get reactMainChatProjectionCleared() { return reactMainChatProjectionCleared; },
        set reactMainChatProjectionCleared(value) { reactMainChatProjectionCleared = value; },
    },
    applyStylePins: (...args) => applyStylePins(...args),
    callGenericPopup: (...args) => callGenericPopup(...args),
    cancelDebouncedChatSave: (...args) => cancelDebouncedChatSave(...args),
    cancelDebouncedMetadataSave: (...args) => cancelDebouncedMetadataSave(...args),
    beforeClearRecovery: (...args) => beforeClearRecovery(...args),
    beginChatRecovery: (...args) => chatRecovery.beginChatRecovery(...args),
    captureChatSaveRecovery: (...args) => captureChatSaveRecovery(...args),
    preserveChatSaveConflict: (...args) => preserveChatSaveConflict(...args),
    deleteCurrentChatWithRecovery: (...args) => delChat(...args),
    deleteHistoryChatConditional: (...args) => deleteHistoryChatConditional(...args),
    clamp: (...args) => clamp(...args),
    closeMessageEditor: (...args) => closeMessageEditor(...args),
    getChatMessageCommands: () => getChatMessageCommands(),
    compressRequest: (...args) => compressRequest(...args),

    delay: (...args) => delay(...args),
    deleteMainChatMessageListScrollSnapshot: (...args) => deleteMainChatMessageListScrollSnapshot(...args),
    equalsIgnoreCaseAndAccents: (...args) => equalsIgnoreCaseAndAccents(...args),
    flashHighlight: (...args) => flashHighlight(...args),
    getChatResult: (...args) => getChatResult(...args),
    getCurrentChatDetails: (...args) => getCurrentChatDetails(...args),
    openCharacterChat: (...args) => openCharacterChatLegacy(...args),
    getFirstMessage: (...args) => getFirstMessage(...args),
    getCurrentChatId: (...args) => getCurrentChatId(...args),
    getLastMessageId: (...args) => getLastMessageId(...args),
    getMainChatReactVisibleWindow: (...args) => getMainChatReactVisibleWindow(...args),
    hasMainChatMessageListScrollRestore: (...args) => hasMainChatMessageListScrollRestore(...args),
    humanizedDateTime: (...args) => humanizedDateTime(...args),
    isElementInViewport: (...args) => isElementInViewport(...args),

    mountReactMainChatMessageListPanel: (...args) => mountReactMainChatMessageListPanel(...args),
    persistMainChatMessageListScrollSnapshotBeforeClear: (...args) => persistMainChatMessageListScrollSnapshotBeforeClear(...args),
    queueMainChatMessageListScrollRestore: (...args) => queueMainChatMessageListScrollRestore(...args),
    redisplayChat: (...args) => redisplayChat(...args),
    reloadCurrentChat: (...args) => reloadCurrentChat(...args),
    displayHistoryCompat: (...args) => pastChatsPresenter.displayHistoryCompat(...args),
    saveTokenCache: (...args) => saveTokenCache(...args),

    select_rm_characters: (...args) => select_rm_characters(...args),
    syncWorkspaceSessionFromRuntime: (...args) => syncWorkspaceSessionFromRuntime(...args),
    setActiveCharacter: (...args) => setActiveCharacter(...args),
    setCharacterId: (...args) => setCharacterId(...args),
    setCharacterName: (...args) => setCharacterName(...args),
    sortMoments: (...args) => sortMoments(...args),
    t: (...args) => t(...args),
    timestampToMoment: (...args) => timestampToMoment(...args),
    unshallowCharacter: (...args) => unshallowCharacter(...args),
    uuidv4: (...args) => uuidv4(...args),
    waitUntilCondition: (...args) => waitUntilCondition(...args),
    get Popup() { return Popup; },
    get POPUP_TYPE() { return POPUP_TYPE; },
});

registerCharacterTagsShellContext({
    state: {
        get characters() { return characters; },
        get this_chid() { return this_chid; },
        get menu_type() { return menu_type; },
        get entitiesFilter() { return entitiesFilter; },
        get DEFAULT_PRINT_TIMEOUT() { return DEFAULT_PRINT_TIMEOUT; },
    },
    saveSettingsDebounced: (...args) => saveSettingsDebounced(...args),
    printCharactersDebounced: (...args) => printCharactersDebounced(...args),
    buildAvatarList: (...args) => buildAvatarList(...args),
    resetCharacterSearch: () => applyCharacterLibrarySearch(''),
});

registerCharacterLifecycleShellContext({
    observeSettingsRevision: runtimeSettingsConflict.observeRevision,
    state: {

        get power_user() { return power_user; },
        get world_info() { return world_info; },
        get world_names() { return world_names; },
        get characters() { return characters; },
        get characterGroupOverlay() { return characterGroupOverlay; },
        get isChatSaving() { return isChatSaving; },
        get selected_button() { return selected_button; },
        set selected_button(value) { selected_button = value; },
        get this_edit_mes_id() { return this_edit_mes_id; },
        set this_edit_mes_id(value) { this_edit_mes_id = value; },
        get chat() { return chat; },
        get chat_metadata() { return chat_metadata; },
        set chat_metadata(value) { setChatMetadata(value); },
        get create_save() { return create_save; },
        get default_avatar() { return default_avatar; },
        get depth_prompt_depth_default() { return depth_prompt_depth_default; },
        get depth_prompt_role_default() { return depth_prompt_role_default; },
        get fav_ch_checked() { return fav_ch_checked; },
        get is_send_press() { return is_send_press; },
        get menu_type() { return menu_type; },
        get name2() { return name2; },
        get neutralCharacterName() { return neutralCharacterName; },
        get settingsReady() { return settingsOwner.isSettingsReady(); },
        get this_chid() { return this_chid; },
        get accountStorage() { return accountStorage; },
        get feature_settings() { return feature_settings; },
        get favsToHotswap() { return favsToHotswap; },
        get tag_map() { return tag_map; },
        get tags() { return tags; },
        get active_character() { return active_character; },
        set active_character(value) { active_character = value; },

        get isCharacterDeleteReconcileInProgress() { return characterShellState.isCharacterDeleteReconcileInProgress; },
        set isCharacterDeleteReconcileInProgress(value) { characterShellState.isCharacterDeleteReconcileInProgress = value; },
        get characterDeleteReconcileGeneration() { return characterShellState.characterDeleteReconcileGeneration; },
        set characterDeleteReconcileGeneration(value) { characterShellState.characterDeleteReconcileGeneration = value; },
    },
    t: (...args) => t(...args),
    applyCharacterAuthoringSaveModel: (...args) => applyCharacterAuthoringSaveModel(...args),

    cancelDebounce: (...args) => cancelDebounce(...args),
    clearChat: (...args) => clearChat(...args),
    closeCurrentChatForDelete: (...args) => closeCurrentChatForDelete(...args),
    prepareChatTransition: (...args) => prepareChatTransition(...args),
    getDraftTagIds: (...args) => getDraftTagIds(...args),
    clearDraftCharacterTags: () => clearDraftCharacterTags(),
    assignTagIdsToAvatar: (...args) => assignTagIdsToAvatar(...args),
    deleteTagKey: (...args) => deleteTagKey(...args),
    delay: (...args) => delay(...args),
    ensureImageFormatSupported: (...args) => ensureImageFormatSupported(...args),
    formatCreatorNotes: (...args) => formatCreatorNotes(...args),
    getCharaFilename: (...args) => getCharaFilename(...args),
    getCharacterSource: (...args) => getCharacterSource(...args),
    getCharacters: (...args) => getCharacters(...args),
    getCurrentCharacterAuthoringMode: (...args) => getCurrentCharacterAuthoringMode(...args),
    getCurrentCharacterAuthoringSource: (...args) => getCurrentCharacterAuthoringSource(...args),
    getCharacterWorldDraftIdentity: () => getCharacterWorldDraftIdentity(),
    setCharacterName: (...args) => setCharacterName(...args),
    cancelTtsPlay: (...args) => cancelTtsPlay(...args),
    getChat: (...args) => getChat(...args),
    persistMainChatMessageListScrollSnapshotBeforeClear: (...args) => persistMainChatMessageListScrollSnapshotBeforeClear(...args),
    closeWorkspaceChildSlotHost: (...args) => closeWorkspaceChildSlotHost(...args),
    renderTemplateAsync: (...args) => renderTemplateAsync(...args),
    deleteCharacter: (...args) => deleteCharacter(...args),
    stopGeneration: (...args) => stopGeneration(...args),
    syncReactCharacterLibraryToolbarState: (...args) => syncReactCharacterLibraryToolbarState(...args),
    resetCharacterSearch: () => applyCharacterLibrarySearch(''),
    getFirstMessage: (...args) => getFirstMessage(...args),
    getOneCharacter: (...args) => getOneCharacter(...args),
    getPastCharacterChats: (...args) => getPastCharacterChats(...args),
    getThumbnailUrl: (...args) => getThumbnailUrl(...args),
    isMobile: (...args) => isMobile(...args),
    markPerfInteractionMetric: (...args) => markPerfInteractionMetric(...args),
    printMessages: (...args) => printMessages(...args),
    queueReactCharacterAuthoringRemount: (...args) => queueReactCharacterAuthoringRemount(...args),
    reloadCurrentChat: (...args) => reloadCurrentChat(...args),
    removeCharacterFromUI: (...args) => removeCharacterFromUI(...args),
    renamePastChats: (...args) => renamePastChats(...args),
    renameTagKey: (...args) => renameTagKey(...args),
    cancelCharacterSave: () => cancelDebounce(saveCharacterDebounced),
    saveChatConditional: (...args) => saveChatConditional(...args),
    saveSettingsDebounced: (...args) => saveSettingsDebounced(...args),
    selectCharacterById: (...args) => selectCharacterById(...args),
    select_rm_characters: (...args) => select_rm_characters(...args),
    select_rm_create: (...args) => select_rm_create(...args),
    select_rm_info: (...args) => select_rm_info(...args),
    setCharacterId: (...args) => setCharacterId(...args),
    setMenuType: (...args) => setMenuType(...args),
    setTemporaryChatStatus: (...args) => setTemporaryChatStatus(...args),
    timestampToMoment: (...args) => timestampToMoment(...args),
    unshallowCharacter: (...args) => unshallowCharacter(...args),
    updateFavButtonState: (...args) => updateFavButtonState(...args),
    callGenericPopup: (...args) => callGenericPopup(...args),
    charSetAuxWorlds: (...args) => charSetAuxWorlds(...args),
    charUpdatePrimaryWorld: (...args) => charUpdatePrimaryWorld(...args),
    checkEmbeddedWorld: (...args) => checkEmbeddedWorld(...args),
    flushDeletedWorldsFromUI: (...args) => flushDeletedWorldsFromUI(...args),
    setWorldInfoButtonClass: (...args) => setWorldInfoButtonClass(...args),
    showWorldInfoCascadeDialog: (...args) => showWorldInfoCascadeDialog(...args),
    get Popup() { return Popup; },
    get POPUP_RESULT() { return POPUP_RESULT; },
    get POPUP_TYPE() { return POPUP_TYPE; },
});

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



export function isReactCharacterLibraryPanelEnabled() {
    // Character Library is React sole-owner; feature flag is retired.
    return true;
}

const WORLD_INFO_REACT_HOST_ID = 'emberdesk-react-world-info-panel-host';
const MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX = 12;
const STREAMING_TRANSPORT_TERMINAL_PHASES = new Set(['stopped', 'completed', 'error']);
const characterLibraryToolbarState = {
    searchQuery: '',
    sortValue: '0:::',
    hasSearchQuery: false,
    hasSortValue: false,
};
let mainChatMessageListBridgeObserversBound = false;
let mainChatMessageListBridgeRefreshFrame = 0;
let mainChatMessageListBridgeSendFormObserver = null;
let mainChatMessageListBridgeFormShellObserver = null;
let mainChatMessageListBridgeBodyObserver = null;
let mainChatMessageActionsController = null;
let mainChatMessageListPendingRestoreChatId = null;
let mainChatMessageListScrollRestoreScheduledChatId = null;
let reactMainChatProjectionCleared = false;
const mainChatVisibleStartIndices = new Map();
const mainChatVisibleGenerationMutex = new SimpleMutex(submitComposerMessage);
const mainChatMessageUiState = new Map();


function getWorkspaceShellActiveContext() {
    if (this_chid !== undefined) {
        return 'character';
    }

    return typeof name2 === 'string' && name2.trim() ? 'assistant' : 'none';
}

function getWorkspaceShellChromeState() {
    const activeContext = getWorkspaceShellActiveContext();
    const character = this_chid !== undefined ? characters[this_chid] : null;
    const contextTitle = activeContext === 'character'
        ? (character?.name || name2 || 'Character')
        : activeContext === 'assistant'
            ? 'EmberDesk'
            : '';

    return {
        activeContext,
        contextTitle,
        status: activeContext === 'none' ? 'empty' : 'success',
    };
}

function installWorkspaceDrawerService(factory) {
    installWorkspaceDrawerPorts({ storage: accountStorage, factory });
}

installWorkspaceDrawerService(createWorkspaceDrawerService);

const workspaceDrawerService = getInstalledWorkspaceDrawerService();

const workspaceChildSlotOwner = createWorkspaceChildSlotOwner({
    drawer: workspaceDrawerService,
    hasMountTarget: hostId => document.getElementById(hostId) instanceof HTMLElement,
    clearWorldInfoProps: clearWorldInfoPanelProps,
    clearCharacterAuthoringProps: clearCharacterAuthoringPanelProps,
});
installWorkspaceChildSlotOwner(workspaceChildSlotOwner);

export function setWorkspaceDrawerCloseGuard(hostId, guard) {
    setRuntimeWorkspaceDrawerCloseGuard(hostId, typeof guard === 'function' ? guard : null);
}

// The settings drawer refuses to close while its React form reports unsaved
// changes. The surface mirrors its dirty flag to
// globalThis.__emberDeskSettingsDirty on every change.
setWorkspaceDrawerCloseGuard('SettingsPanel', () => {
    if (!globalThis.__emberDeskSettingsDirty) {
        return true;
    }
    const discard = window.confirm(translate('The settings have unsaved changes. Leaving discards them. Close anyway?'));
    if (discard) {
        window.dispatchEvent(new Event('emberdesk:discard-settings-draft'));
    }
    return discard;
});

export async function openWorkspaceChildSlotHost(hostId, { preserveOpenDrawers = false } = {}) {
    return workspaceDrawerService.open(hostId, { preserveOpenDrawers });
}

export function closeWorkspaceChildSlotHost(hostId, { force = false } = {}) {
    return workspaceDrawerService.close(hostId, { force });
}

function setLegacyCharacterShellVisibility(selector, visible) {
    const element = document.querySelector(selector.startsWith('#') ? selector : `#${selector}`);
    if (!(element instanceof HTMLElement)) {
        return;
    }

    // Clearing the inline value restores the stylesheet's natural display mode
    // just like jQuery show(), while retaining the legacy node identity.
    element.style.display = visible ? '' : 'none';
}

function showWorkspaceChildSlotContent(selectedMenuId) {
    const normalizedMenuId = String(selectedMenuId ?? '').replace('#', '');
    const displayModes = {
        rm_characters_block: 'flex',
    };

    const reactAuthoringOwnsPanel = normalizedMenuId === 'rm_ch_create_block'
        && Boolean(getWorkspaceReactFeatures()?.reactPanels?.characterAuthoring);
    setLegacyCharacterShellVisibility('#result_info', normalizedMenuId === 'rm_ch_create_block' && !reactAuthoringOwnsPanel);
    setLegacyCharacterShellVisibility('#rm_button_selected_ch h2', !reactAuthoringOwnsPanel);
    document.querySelectorAll('#right-nav-panel .right_menu').forEach(menu => {
        if (!(menu instanceof HTMLElement)) {
            return;
        }

        if (normalizedMenuId === menu.id) {
            menu.style.display = displayModes[menu.id] ?? 'block';
            menu.style.opacity = '1';
        } else {
            menu.style.display = 'none';
        }
    });
}

async function ensureWorkspaceShellDeferredPanel(panelId) {
    try {
        await ensurePanel(panelId);
    } catch (error) {
        console.warn('React workspace shell could not preload deferred panel.', panelId, error);
    }
}

function waitForWorkspaceShellPanelOpenTask() {
    return workspaceDrawerService.waitForOpen();
}

async function openWorkspaceShellCharacterLibrary() {
    await openWorkspaceChildSlotHost('right-nav-panel');
    if (menu_type !== 'characters') {
        selected_button = 'characters';
        setMenuType('characters');
        showWorkspaceChildSlotContent('rm_characters_block');
    }

    return createWorkspaceShellPanelResult('characterLibrary', isReactCharacterLibraryPanelEnabled());
}

async function openWorkspaceShellCharacterAuthoring() {
    await openWorkspaceChildSlotHost('right-nav-panel');
    const hasSelectedCharacter = this_chid !== undefined && characters[this_chid];
    selected_button = hasSelectedCharacter ? 'character_edit' : 'create';
    setMenuType(hasSelectedCharacter ? 'character_edit' : 'create');
    if (hasSelectedCharacter) {
        select_selected_character(this_chid, { switchMenu: false });
    } else {
        select_rm_create({ switchMenu: false });
    }
    showWorkspaceChildSlotContent('rm_ch_create_block');
    return createWorkspaceShellPanelResult('characterAuthoring', await publishReactCharacterAuthoringSnapshot());
}

async function activateWorkspaceShellSlot(slotKey) {
    switch (slotKey) {
        case 'characterLibrary':
            return openWorkspaceShellCharacterLibrary();
        case 'worldInfo':
            return openWorkspaceShellWorldInfo();
        case 'characterAuthoring':
            return openWorkspaceShellCharacterAuthoring();
        case 'regex':
            return openWorkspaceShellRegex();
        case 'promptManager':
            return openWorkspaceShellPromptManager();
        case 'settings':
            return openWorkspaceShellSettings();
        default:
            throw new Error(`Unsupported workspace shell slot: ${String(slotKey)}`);
    }
}

function deactivateWorkspaceShellSlot(slotKey) {
    return workspaceChildSlotOwner.deactivateWorkspaceShellSlot(slotKey);
}

function setWorkspaceShellSlotPinned(slotKey, pinned) {
    return workspaceChildSlotOwner.setWorkspaceShellSlotPinned(slotKey, pinned);
}


export async function openWorkspaceShellSettings({ preserveOpenDrawers = false, initialTab = null } = {}) {
    await waitForWorkspaceShellPanelOpenTask();
    await openWorkspaceChildSlotHost('SettingsPanel', { preserveOpenDrawers });
    await waitForWorkspaceShellPanelOpenTask();
    globalThis.__emberDeskSettingsPanelProps = { runtime: reactRuntimePort, initialTab: typeof initialTab === 'string' ? initialTab : null };
    document.dispatchEvent(new Event('emberdesk:settings-panel-props'));
    return createWorkspaceShellPanelResult('settings', {
        kind: 'settings',
        mounted: true,
        status: 'success',
    });
}

export async function openWorkspaceShellWorldInfo({ preserveOpenDrawers = false } = {}) {
    await waitForWorkspaceShellPanelOpenTask();
    // React sole-owner: open drawer and mount workbench; deferred body is hidden activation-rules DOM only.
    await openWorkspaceChildSlotHost('WorldInfo', { preserveOpenDrawers });
    await waitForWorkspaceShellPanelOpenTask();
    const worldInfoMount = await publishReactWorldInfoPanelSnapshot();
    void ensureWorkspaceShellDeferredPanel('world-info-body');
    return createWorkspaceShellPanelResult('worldInfo', worldInfoMount);
}

async function openWorkspaceShellRegex() {
    await waitForWorkspaceShellPanelOpenTask();
    // React-owned regex workbench mounts at startup via the regex feature init;
    // opening the slot only needs to reveal the drawer.
    await openWorkspaceChildSlotHost('RegexPanel');
    await waitForWorkspaceShellPanelOpenTask();
    return createWorkspaceShellPanelResult('regex', {
        kind: 'regex',
        mounted: true,
        status: 'success',
    });
}

export async function openWorkspaceShellPromptManager({ preserveOpenDrawers = false } = {}) {
    await waitForWorkspaceShellPanelOpenTask();
    await openWorkspaceChildSlotHost('left-nav-panel', { preserveOpenDrawers });
    await waitForWorkspaceShellPanelOpenTask();

    return createWorkspaceShellPanelResult('promptManager', {
        kind: 'promptManager',
        mounted: true,
        status: 'success',
    });
}

async function closeWorkspacePanel(kind) {
    await waitForWorkspaceShellPanelOpenTask();
    return createWorkspaceShellPanelResult(kind, { kind, mounted: false, status: 'success' });
}

function getWorkspaceShellCommands() {
    return {
        activateWorkspaceShellSlot,
        deactivateWorkspaceShellSlot,
        setWorkspaceShellSlotPinned,
        openCharacterLibrary: openWorkspaceShellCharacterLibrary,
        openWorldInfo: openWorkspaceShellWorldInfo,
        openSettings: openWorkspaceShellSettings,
        closeWorkspacePanel,
        openCharacterAuthoring: openWorkspaceShellCharacterAuthoring,
        openRegex: openWorkspaceShellRegex,
        openPromptManager: openWorkspaceShellPromptManager,
    };
}

// WorkspaceHost owns the chrome root declaratively. Chat events only refresh
// the projected context state; they must never create a second portal root.
function syncReactWorkspaceShellChromeState() {
    window.dispatchEvent(new CustomEvent('emberdesk:workspace-shell-chrome-state', {
        detail: getWorkspaceShellChromeState(),
    }));
    return { status: 'mounted' };
}

function getMainChatMessageListScrollSnapshotStore() {
    if (!(globalThis.__emberDeskMainChatMessageListScrollSnapshots instanceof Map)) {
        globalThis.__emberDeskMainChatMessageListScrollSnapshots = new Map();
    }

    return globalThis.__emberDeskMainChatMessageListScrollSnapshots;
}

function deleteMainChatMessageListScrollSnapshot(chatId) {
    const normalizedChatId = typeof chatId === 'string' ? chatId.trim() : '';
    if (!normalizedChatId) {
        return;
    }

    getMainChatMessageListScrollSnapshotStore().delete(normalizedChatId);
}

function queueMainChatMessageListScrollRestore(chatId) {
    const normalizedChatId = typeof chatId === 'string' ? chatId.trim() : '';

    if (!getWorkspaceReactFeatures()?.reactPanels?.mainChatMessageList || !normalizedChatId) {
        mainChatMessageListPendingRestoreChatId = null;
        return;
    }

    mainChatMessageListPendingRestoreChatId = getMainChatMessageListScrollSnapshotStore().has(normalizedChatId)
        ? normalizedChatId
        : null;
}


function hasMainChatMessageListScrollRestore(chatId = getCurrentChatId()) {
    const normalizedChatId = typeof chatId === 'string' ? chatId.trim() : '';
    return normalizedChatId !== ''
        && mainChatMessageListPendingRestoreChatId === normalizedChatId
        && getMainChatMessageListScrollSnapshotStore().has(normalizedChatId);
}

function getMainChatMessageListScrollRestoreSnapshot(chatId = getCurrentChatId()) {
    const normalizedChatId = typeof chatId === 'string' ? chatId.trim() : '';
    if (!hasMainChatMessageListScrollRestore(normalizedChatId)) {
        return null;
    }

    const snapshot = getMainChatMessageListScrollSnapshotStore().get(normalizedChatId);
    if (!snapshot || typeof snapshot !== 'object') {
        return null;
    }

    const anchorMessageId = typeof snapshot.anchorMessageId === 'string'
        ? snapshot.anchorMessageId.trim()
        : '';
    const anchorViewportOffset = Number(snapshot.anchorViewportOffset);
    const scrollTop = Number(snapshot.scrollOffset);
    if (!anchorMessageId || !Number.isFinite(anchorViewportOffset) || !Number.isFinite(scrollTop)) {
        return null;
    }

    return {
        anchorMessageId,
        anchorViewportOffset,
        scrollTop: Math.max(scrollTop, 0),
        wasNearBottom: snapshot.wasNearBottom === true,
    };
}

function scheduleMainChatMessageListScrollRestore(chatId = getCurrentChatId()) {
    const normalizedChatId = typeof chatId === 'string' ? chatId.trim() : '';
    const restore = getMainChatMessageListScrollRestoreSnapshot(normalizedChatId);
    if (!restore || mainChatMessageListScrollRestoreScheduledChatId === normalizedChatId) {
        return;
    }

    mainChatMessageListScrollRestoreScheduledChatId = normalizedChatId;
    let attempts = 0;
    const applyRestore = () => {
        if (getCurrentChatId() !== normalizedChatId || !hasMainChatMessageListScrollRestore(normalizedChatId)) {
            mainChatMessageListScrollRestoreScheduledChatId = null;
            return;
        }

        const chatContainer = document.getElementById('chat');
        const messageRows = getMainChatRenderableMessageRows(chatContainer);
        const anchorRow = messageRows.find(row => row.getAttribute('mesid') === restore.anchorMessageId);
        if (!(chatContainer instanceof HTMLElement) || messageRows.length === 0) {
            attempts += 1;
            if (attempts < 8) {
                requestAnimationFrame(applyRestore);
                return;
            }

            mainChatMessageListScrollRestoreScheduledChatId = null;
            return;
        }

        // A followed send positions its own turn when the saved rows replace it.
        if (!chatContainer.hasAttribute('data-reply-viewport-following')) {
            if (anchorRow) {
                const chatRect = chatContainer.getBoundingClientRect();
                const anchorViewportOffset = anchorRow.getBoundingClientRect().top - chatRect.top;
                chatContainer.scrollTop = Math.max(
                    chatContainer.scrollTop + anchorViewportOffset - restore.anchorViewportOffset,
                    0,
                );
            } else {
                chatContainer.scrollTop = restore.scrollTop;
            }
        }

        deleteMainChatMessageListScrollSnapshot(normalizedChatId);
        mainChatMessageListPendingRestoreChatId = null;
        mainChatMessageListScrollRestoreScheduledChatId = null;
    };

    requestAnimationFrame(applyRestore);
}

function getMainChatRenderableMessageRows(chatContainer) {
    if (!(chatContainer instanceof HTMLElement)) {
        return [];
    }

    // Message rows render nested inside the React island wrapper, so they are
    // descendants rather than direct children of #chat.
    return Array.from(chatContainer.querySelectorAll('.mes[mesid]'))
        .filter((node) => node.closest('#chat') === chatContainer);
}

function getMainChatDistanceFromEnd(chatContainer) {
    return Math.max(chatContainer.scrollHeight - (chatContainer.scrollTop + chatContainer.clientHeight), 0);
}

export function scheduleMainChatMessageListPanelRefresh() {
    if (mainChatMessageListBridgeRefreshFrame !== 0) {
        return;
    }

    mainChatMessageListBridgeRefreshFrame = requestAnimationFrame(() => {
        mainChatMessageListBridgeRefreshFrame = 0;
        void mountReactMainChatMessageListPanel();
    });
}

function getMainChatMessageUiStateById() {
    return Object.fromEntries(
        Array.from(mainChatMessageUiState.entries(), ([messageId, state]) => [
            messageId,
            { ...state },
        ]),
    );
}

function setMainChatMessageUiState(messageId, patch) {
    const normalizedMessageId = Number(messageId);
    if (!Number.isInteger(normalizedMessageId) || normalizedMessageId < 0 || !patch || typeof patch !== 'object') {
        return;
    }

    const key = String(normalizedMessageId);
    const current = mainChatMessageUiState.get(key) ?? {};
    const next = { ...current, ...patch };
    const hasVisibleState = next.recoveryStatus
        || next.failureNoticeVisible
        || next.actionsExpanded
        || next.editing
        || typeof next.reasoningOpen === 'boolean'
        || next.reasoningEditing
        || next.lastInContext;
    if (!hasVisibleState) {
        mainChatMessageUiState.delete(key);
    } else {
        mainChatMessageUiState.set(key, next);
    }
    scheduleMainChatMessageListPanelRefresh();
}

function setMainChatMessageUiFlag(flag, enabled, messageId = null) {
    const normalizedMessageId = messageId === null || messageId === undefined
        ? null
        : Number(messageId);
    let changed = false;

    for (const [key, state] of mainChatMessageUiState.entries()) {
        if (normalizedMessageId !== null && key !== String(normalizedMessageId)) {
            continue;
        }

        if (enabled) {
            if (state[flag] === true) {
                continue;
            }
            mainChatMessageUiState.set(key, { ...state, [flag]: true });
            changed = true;
            continue;
        }

        if (state[flag] !== true) {
            continue;
        }
        const next = { ...state };
        delete next[flag];
        const hasVisibleState = next.recoveryStatus
            || next.failureNoticeVisible
            || next.actionsExpanded
            || next.editing
            || typeof next.reasoningOpen === 'boolean'
            || next.reasoningEditing
            || next.lastInContext;
        if (hasVisibleState) {
            mainChatMessageUiState.set(key, next);
        } else {
            mainChatMessageUiState.delete(key);
        }
        changed = true;
    }

    if (enabled && normalizedMessageId !== null) {
        const key = String(normalizedMessageId);
        const state = mainChatMessageUiState.get(key);
        if (!state || state[flag] !== true) {
            mainChatMessageUiState.set(key, { ...state, [flag]: true });
            changed = true;
        }
    }

    if (changed) {
        scheduleMainChatMessageListPanelRefresh();
    }
}

function clearMainChatMessageUiState(messageId) {
    const key = String(Number(messageId));
    if (mainChatMessageUiState.delete(key)) {
        scheduleMainChatMessageListPanelRefresh();
    }
}

function setMainChatMessageActionsExpanded(messageId, expanded) {
    if (expanded) {
        setMainChatMessageUiFlag('actionsExpanded', false);
        setMainChatMessageUiState(messageId, { actionsExpanded: true });
        return;
    }

    setMainChatMessageUiFlag('actionsExpanded', false);
}

function getMainChatRecoveryUiState() {
    let recovery = null;
    let failure = null;

    for (const [messageId, state] of mainChatMessageUiState.entries()) {
        if (state.recoveryStatus) {
            recovery = {
                messageId: Number(messageId),
                status: state.recoveryStatus,
                stage: state.recoveryStage === 'fallback' ? 'fallback' : 'primary',
            };
        }
        if (state.failureNoticeVisible) {
            failure = {
                messageId: Number(messageId),
                noticeVisible: true,
            };
        }
    }

    return { recovery, failure };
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

function getMainChatGenerationControlBridgeState() {
    const runView = workspaceGeneration.display();
    if (workspaceGeneration.busy() && !runView?.reconciling) return getStreamingControlState({
        isGenerating: true, hasStreamingProcessor: true,
        activeMessageId: runView?.kind === 'regenerate'
            ? findRegenerateTurnStart(chat) + Number(Boolean(runView.invocations?.length))
            : chat.length + Number(Boolean(runView?.pendingText)),
    });
    const recoveryUi = getMainChatRecoveryUiState();
    const recoveryStatusText = recoveryUi?.recovery?.status ?? '';
    const hasFailure = recoveryUi?.failure?.noticeVisible === true;
    const shouldPreferStoppedTerminal = shouldPreferStoppedMainChatTerminalSnapshot(
        hasFailure ? 'error' : streamingProcessor?.isStopped ? 'stopped' : null,
    );
    const activeMessageId = recoveryUi?.recovery?.messageId
        ?? recoveryUi?.failure?.messageId
        ?? (Number.isInteger(streamingProcessor?.messageId) && streamingProcessor.messageId >= 0 ? streamingProcessor.messageId : null);

    return {
        ...getStreamingControlState({
            isGenerating: document.body.dataset.generating === 'true',
            hasStreamingProcessor: Boolean(streamingProcessor && !streamingProcessor.isStopped && !streamingProcessor.isFinished),
            isStopped: shouldPreferStoppedTerminal || Boolean(streamingProcessor?.isStopped),
            isFinished: Boolean(streamingProcessor?.isFinished),
            hasError: !shouldPreferStoppedTerminal && hasFailure,
            isRecovering: Boolean(recoveryUi?.recovery),
            recoveryStage: recoveryUi?.recovery?.stage ?? 'primary',
            activeMessageId,
            recoveryStatusLabel: recoveryStatusText || null,
            failureNoticeVisible: recoveryUi?.failure?.noticeVisible === true,
        }),
    };
}


function getMainChatStreamingTransportStore() {
    if (!globalThis.__emberDeskMainChatStreamingTransportStore || typeof globalThis.__emberDeskMainChatStreamingTransportStore !== 'object') {
        globalThis.__emberDeskMainChatStreamingTransportStore = {
            latestTerminalSnapshot: null,
            preferStoppedTerminal: false,
        };
    }

    return globalThis.__emberDeskMainChatStreamingTransportStore;
}

function getMainChatQuietTransportStore() {
    if (!globalThis.__emberDeskMainChatQuietTransportStore || typeof globalThis.__emberDeskMainChatQuietTransportStore !== 'object') {
        globalThis.__emberDeskMainChatQuietTransportStore = {
            latestSnapshot: null,
        };
    }

    return globalThis.__emberDeskMainChatQuietTransportStore;
}

function rememberMainChatQuietTransportSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') {
        return;
    }

    const store = getMainChatQuietTransportStore();
    store.latestSnapshot = structuredClone(snapshot);
    scheduleMainChatMessageListPanelRefresh();
}

function getMainChatQuietTransportBridgeState() {
    const snapshot = getMainChatQuietTransportStore().latestSnapshot;
    if (snapshot && typeof snapshot === 'object') {
        return snapshot;
    }

    return {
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
    };
}

function isMainChatQuietTransportStopException(exception) {
    const errorName = typeof exception?.name === 'string' ? exception.name : '';
    const errorMessage = typeof exception?.message === 'string' ? exception.message : String(exception ?? '');
    return errorName === 'AbortError' || /generation was aborted/i.test(errorMessage);
}

function resetMainChatStreamingTransportTerminalSnapshot() {
    const store = getMainChatStreamingTransportStore();
    store.latestTerminalSnapshot = null;
    store.preferStoppedTerminal = false;
}

function rememberMainChatStreamingTransportTerminalSnapshot(snapshot) {
    if (!snapshot || !STREAMING_TRANSPORT_TERMINAL_PHASES.has(snapshot.phase)) {
        return;
    }

    const store = getMainChatStreamingTransportStore();
    store.latestTerminalSnapshot = structuredClone(snapshot);
    store.preferStoppedTerminal = snapshot.phase === 'stopped';
}

function rememberMainChatStreamingTransportProcessorTerminal(processor, phase) {
    if (!processor || !STREAMING_TRANSPORT_TERMINAL_PHASES.has(phase)) {
        return;
    }

    rememberMainChatStreamingTransportTerminalSnapshot(getMainChatStreamingTransportState({
        phase,
        activeMessageId: Number.isInteger(processor.messageId) && processor.messageId >= 0 ? processor.messageId : null,
        observedTokenCount: processor.observedTokenCount ?? 0,
        observedChunkCount: processor.observedChunkCount ?? 0,
        fromFallbackAttempt: Boolean(processor.fromFallbackAttempt),
        recoverable: phase !== 'completed',
    }));
}

function rememberMainChatStreamingTransportVisibleTerminal(phase, {
    activeMessageId,
    observedTokenCount,
    observedChunkCount,
} = {}) {
    if (!STREAMING_TRANSPORT_TERMINAL_PHASES.has(phase)) {
        return;
    }

    const messageId = chat.findLastIndex(message => !message?.is_user && !message?.is_system);
    const messageText = String(chat[messageId]?.mes ?? '').trim();
    const normalizedMessageId = activeMessageId === null
        ? null
        : Number.isInteger(activeMessageId) && activeMessageId >= 0
            ? activeMessageId
            : Number.isInteger(messageId) && messageId >= 0
                ? messageId
                : null;
    const normalizedObservedTokenCount = Number.isInteger(observedTokenCount) && observedTokenCount >= 0
        ? observedTokenCount
        : messageText && messageText !== '...' ? 1 : 0;
    const normalizedObservedChunkCount = Number.isInteger(observedChunkCount) && observedChunkCount >= 0
        ? observedChunkCount
        : messageText && messageText !== '...' ? 1 : 0;

    rememberMainChatStreamingTransportTerminalSnapshot(getMainChatStreamingTransportState({
        phase,
        activeMessageId: normalizedMessageId,
        observedTokenCount: normalizedObservedTokenCount,
        observedChunkCount: normalizedObservedChunkCount,
        recoverable: phase !== 'completed',
    }));
}

function shouldPreferStoppedMainChatTerminalSnapshot(currentPhase = null) {
    const store = getMainChatStreamingTransportStore();
    const latestTerminalSnapshot = store.latestTerminalSnapshot;

    if (store.preferStoppedTerminal !== true || latestTerminalSnapshot?.phase !== 'stopped') {
        return false;
    }

    if (streamingProcessor && !streamingProcessor.isStopped && !streamingProcessor.isFinished) {
        return false;
    }

    return currentPhase === 'error' || currentPhase === 'stopped' || currentPhase === null;
}

function getMainChatStreamingTransportBridgeState() {
    const recoveryUi = getMainChatRecoveryUiState();
    const hasFailure = recoveryUi?.failure?.noticeVisible === true;
    const activeMessageId = recoveryUi?.recovery?.messageId
        ?? recoveryUi?.failure?.messageId
        ?? (Number.isInteger(streamingProcessor?.messageId) && streamingProcessor.messageId >= 0 ? streamingProcessor.messageId : null);
    const hasActiveStreamingProcessor = Boolean(streamingProcessor && !streamingProcessor.isStopped && !streamingProcessor.isFinished);
    const snapshot = getMainChatStreamingTransportState({
        isGenerating: document.body.dataset.generating === 'true',
        hasStreamingProcessor: hasActiveStreamingProcessor,
        isFinalizing: Boolean(streamingProcessor?.isFinalizing),
        isStopped: Boolean(streamingProcessor?.isStopped),
        isFinished: Boolean(streamingProcessor?.isFinished),
        hasError: hasFailure,
        activeMessageId,
        observedTokenCount: streamingProcessor?.observedTokenCount ?? 0,
        observedChunkCount: streamingProcessor?.observedChunkCount ?? 0,
        fromFallbackAttempt: Boolean(streamingProcessor?.fromFallbackAttempt || recoveryUi?.recovery?.stage === 'fallback'),
        recoverable: hasFailure || Boolean(recoveryUi?.recovery),
        errorLabel: null,
    });
    const store = getMainChatStreamingTransportStore();
    const shouldPreferStoppedTerminal = shouldPreferStoppedMainChatTerminalSnapshot(snapshot.phase);

    if (shouldPreferStoppedTerminal) {
        return store.latestTerminalSnapshot ?? snapshot;
    }

    if (snapshot.phase === 'stopped' && store.preferStoppedTerminal !== true) {
        return snapshot;
    }

    if (STREAMING_TRANSPORT_TERMINAL_PHASES.has(snapshot.phase)) {
        rememberMainChatStreamingTransportTerminalSnapshot(snapshot);
        return snapshot;
    }

    if (snapshot.phase === 'idle' || (snapshot.phase === 'connecting' && !hasActiveStreamingProcessor)) {
        return store.latestTerminalSnapshot ?? snapshot;
    }

    resetMainChatStreamingTransportTerminalSnapshot();
    return snapshot;
}

function bindMainChatMessageListBridgeObservers() {
    if (mainChatMessageListBridgeObserversBound) {
        return;
    }

    const sendForm = document.getElementById('send_form');
    const formShell = document.getElementById('form_sheld');

    subscribeComposerState(scheduleMainChatMessageListPanelRefresh);

    if (sendForm instanceof HTMLElement) {
        mainChatMessageListBridgeSendFormObserver = new MutationObserver(() => {
            scheduleMainChatMessageListPanelRefresh();
        });
        mainChatMessageListBridgeSendFormObserver.observe(sendForm, {
            attributes: true,
            childList: true,
            subtree: true,
            attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'],
        });
    }

    if (formShell instanceof HTMLElement) {
        mainChatMessageListBridgeFormShellObserver = new MutationObserver(() => {
            scheduleMainChatMessageListPanelRefresh();
        });
        mainChatMessageListBridgeFormShellObserver.observe(formShell, {
            attributes: true,
            attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'],
        });
    }

    if (document.body instanceof HTMLBodyElement) {
        mainChatMessageListBridgeBodyObserver = new MutationObserver(() => {
            scheduleMainChatMessageListPanelRefresh();
        });
        mainChatMessageListBridgeBodyObserver.observe(document.body, {
            attributes: true,
            attributeFilter: ['data-generating'],
        });
    }

    mainChatMessageListBridgeObserversBound = true;
    scheduleMainChatMessageListPanelRefresh();
}

function getMainChatVisibleAnchorRow(chatContainer, messageRows) {
    const chatRect = chatContainer.getBoundingClientRect();
    const firstVisibleRow = messageRows.find((node) => {
        const rowRect = node.getBoundingClientRect();
        return rowRect.bottom > chatRect.top && rowRect.top < chatRect.bottom;
    });

    return firstVisibleRow ?? messageRows[0] ?? null;
}

function persistMainChatMessageListScrollSnapshotBeforeClear(chatId = getCurrentChatId()) {
    if (!getWorkspaceReactFeatures()?.reactPanels?.mainChatMessageList) {
        return;
    }

    const normalizedChatId = typeof chatId === 'string' ? chatId.trim() : '';
    const chatContainer = document.getElementById('chat');
    if (!normalizedChatId || !(chatContainer instanceof HTMLElement)) {
        return;
    }

    const messageRows = getMainChatRenderableMessageRows(chatContainer);
    if (messageRows.length === 0) {
        return;
    }

    const anchorRow = getMainChatVisibleAnchorRow(chatContainer, messageRows);
    const anchorMessageId = anchorRow?.getAttribute('mesid') ?? '';
    const scrollOffset = chatContainer.scrollTop;
    if (!anchorMessageId || !Number.isFinite(scrollOffset)) {
        return;
    }

    const chatRect = chatContainer.getBoundingClientRect();
    const anchorViewportOffset = anchorRow.getBoundingClientRect().top - chatRect.top;

    getMainChatMessageListScrollSnapshotStore().set(normalizedChatId, {
        chatId: normalizedChatId,
        anchorMessageId,
        anchorViewportOffset,
        scrollOffset,
        measurements: [],
        firstRenderedMessageId: messageRows[0]?.getAttribute('mesid') ?? '',
        lastRenderedMessageId: messageRows.at(-1)?.getAttribute('mesid') ?? '',
        visibleMessageCount: messageRows.length,
        wasNearBottom: getMainChatDistanceFromEnd(chatContainer) <= MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX,
    });
}

function hideLegacyWorldInfoWorkbench(hidden) {
    const workbench = document.getElementById('wi-holder');
    const host = document.getElementById(WORLD_INFO_REACT_HOST_ID);
    if (!(workbench instanceof HTMLElement)) {
        return;
    }

    Array.from(workbench.children).forEach((child) => {
        if (!(child instanceof HTMLElement) || child === host) {
            return;
        }

        child.hidden = hidden;
        child.setAttribute('aria-hidden', hidden ? 'true' : 'false');
        if (hidden) {
            child.setAttribute('inert', '');
        } else {
            child.removeAttribute('inert');
        }
        child.dataset.legacyWorldInfoHiddenByReact = hidden ? 'true' : 'false';
    });

    workbench.classList.toggle('wi-workbench-react-owned', hidden);
    workbench.dataset.worldInfoVisibleOwner = hidden ? 'react' : 'legacy';
}

function getCurrentCharacterAuthoringMode() {
    return document.getElementById('form_create')?.getAttribute('actiontype') === 'editcharacter' ? 'edit' : 'create';
}

// Session identity, not card object identity: card refreshes are allowed while
// leaving and reopening the same editor invalidates its outstanding dialog.
const getCharacterWorldDraftIdentity = () => authoringOwner.getAuthoringIdentity();

function getCurrentCharacterAuthoringSource() {
    return getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined && characters[this_chid]
        ? characters[this_chid]
        : null;
}

function hideLegacyCharacterAuthoringEditor(hidden) {
    const form = document.getElementById('form_create');
    if (!(form instanceof HTMLElement)) {
        return;
    }

    form.hidden = hidden;
    form.setAttribute('aria-hidden', hidden ? 'true' : 'false');
    form.dataset.legacyCharacterAuthoringHiddenByReact = hidden ? 'true' : 'false';
}

function getCharacterAuthoringReactBridgeState(stateOverrides = {}) {
    const mode = getCurrentCharacterAuthoringMode();
    const sourceCharacter = getCurrentCharacterAuthoringSource();
    const sourceDraft = mode === 'edit'
        ? createCharacterAuthoringDraft(sourceCharacter ?? {}, { mode })
        : createCharacterAuthoringDraftFromCreateState(create_save, { mode });
    const draft = stateOverrides?.draft && typeof stateOverrides.draft === 'object'
        ? createCharacterAuthoringDraft(stateOverrides.draft, { mode })
        : sourceDraft;
    const title = draft.name.trim() || String(document.getElementById('character_popup-button-h3')?.textContent || '').trim();

    return {
        mode,
        title: title || (mode === 'edit' ? 'Character Authoring' : 'New Character'),
        subtitle: 'Character draft',
        dirty: getCharacterAuthoringDirtyFields(sourceDraft, draft).length > 0,
        draft,
        externalMediaAllowed: mode === 'edit' && isCharacterExternalMediaAllowed(power_user, sourceCharacter?.avatar, sourceCharacter?.canonical_id),
        avatarUrl: mode === 'create' ? create_save.avatar?.preview ?? '' : draft.avatar ? getThumbnailUrl('avatar', draft.avatar) : '',
        tokenSummary: {
            total: String(document.getElementById('result_info_total_tokens')?.textContent || '').trim(),
            permanent: String(document.getElementById('result_info_permanent_tokens')?.textContent || '').trim(),
        },
        unsupportedFields: Array.isArray(draft.unsupportedFields) ? [...draft.unsupportedFields] : [],
        managementActions: getCharacterManagementDropdownActions(),
        worldNames: Array.isArray(world_names) ? [...world_names] : [],
        auxWorldNames: getAuthoringAuxWorldNames(mode),
    };
}

/**
 * Auxiliary world books for the character being authored. Edit mode reads
 * world_info.charLore (keyed by the avatar-derived file name); create mode
 * reads the pending create_save.extra_books.
 */
function getAuthoringAuxWorldNames(mode) {
    if (mode === 'edit') {
        const fileName = this_chid !== undefined ? getCharaFilename(this_chid) : '';
        const entry = world_info?.charLore?.find(e => e.name === fileName);
        return Array.isArray(entry?.extraBooks) ? [...entry.extraBooks] : [];
    }
    return Array.isArray(create_save?.extra_books) ? [...create_save.extra_books] : [];
}

/**
 * Projects the live #char-management-dropdown options (including extension-injected
 * entries) into the React "More" action menu. The hidden select stays the
 * compatibility host; this only reads its options.
 */
function getCharacterManagementDropdownActions() {
    const dropdown = document.getElementById('char-management-dropdown');
    if (!(dropdown instanceof HTMLSelectElement)) {
        return [];
    }
    return Array.from(dropdown.options)
        // React owns the advanced fields; projecting the legacy advanced
        // editor would expose a second visible editing surface for them.
        .filter(option => option instanceof HTMLOptionElement && option.id)
        .map(option => ({
            id: option.id,
            label: option.textContent?.trim() || option.id,
            danger: option.classList.contains('red_button'),
            editAction: option.classList.contains('character-detail-edit-action'),
        }));
}

// Programmatic draft→form mirror writes still emit `input` so create-mode
// create_save sync and other listeners keep working — but they must not arm
// the legacy debounced edit-save on top of the direct API save in flight.
let authoringMirrorWriteDepth = 0;

function setAuthoringInputValue(selector, value) {
    const element = document.querySelector(selector);
    if (!element) return;
    element.value = value ?? '';
    authoringMirrorWriteDepth += 1;
    try {
        element.dispatchEvent(new Event('input', { bubbles: true }));
    } finally {
        authoringMirrorWriteDepth -= 1;
    }
}

const authoringMirrorFields = {
    character_name_pole: 'name', description_textarea: 'description', creator_notes_textarea: 'creator_notes',
    character_version_textarea: 'character_version', system_prompt_textarea: 'system_prompt',
    post_history_instructions_textarea: 'post_history_instructions', creator_textarea: 'creator',
    tags_textarea: 'tags', scenario_pole: 'scenario', firstmessage_textarea: 'first_message',
    depth_prompt_prompt: 'depth_prompt_prompt', depth_prompt_depth: 'depth_prompt_depth', depth_prompt_role: 'depth_prompt_role',
};

function handleAuthoringMirrorInput(id, value) {
    if (!Object.hasOwn(authoringMirrorFields, id)) return;
    if (menu_type === 'create') {
        create_save[authoringMirrorFields[id]] = id === 'depth_prompt_depth' ? Number(value) : value;
    } else if (id !== 'character_name_pole' && !authoringMirrorWriteDepth) {
        saveCharacterDebounced();
    }
    if (id === 'creator_notes_textarea') {
        const spoiler = document.getElementById('creator_notes_spoiler');
        if (spoiler) spoiler.innerHTML = formatCreatorNotes(value, menu_type === 'create' ? '' : characters[this_chid]?.avatar);
    }
}

function toggleCharacterFormFavorite() {
    const favorite = !fav_ch_checked;
    updateFavButtonState(favorite);
    if (menu_type !== 'create') {
        updateCharacterRow(this_chid, { fav: favorite });
        saveCharacterDebounced();
    }
}

function applyCharacterAuthoringSaveModel(saveModel = {}, { submit: _submit = true } = {}) {
    const fields = saveModel.fields || {};
    const extensions = saveModel.extensions || {};
    setAuthoringInputValue('#character_name_pole', fields.name);
    setAuthoringInputValue('#avatar_url_pole', fields.avatar);
    setAuthoringInputValue('#description_textarea', fields.description);
    setAuthoringInputValue('#scenario_pole', fields.scenario);
    setAuthoringInputValue('#firstmessage_textarea', fields.first_mes);
    setAuthoringInputValue('#creator_notes_textarea', fields.creator_notes);
    setAuthoringInputValue('#system_prompt_textarea', fields.system_prompt);
    setAuthoringInputValue('#post_history_instructions_textarea', fields.post_history_instructions);
    setAuthoringInputValue('#creator_textarea', fields.creator);
    setAuthoringInputValue('#character_version_textarea', fields.character_version);
    setAuthoringInputValue('#tags_textarea', Array.isArray(fields.tags) ? fields.tags.join(', ') : '');
    setAuthoringInputValue('#character_world', extensions.world);
    setAuthoringInputValue('#depth_prompt_prompt', extensions.depth_prompt?.prompt);
    setAuthoringInputValue('#depth_prompt_depth', extensions.depth_prompt?.depth);
    setAuthoringInputValue('#depth_prompt_role', extensions.depth_prompt?.role);
    updateFavButtonState(Boolean(fields.fav));
    create_save.world = String(extensions.world || '');
    create_save.alternate_greetings = Array.isArray(fields.alternate_greetings) ? [...fields.alternate_greetings] : [];
    create_save.extensions = {
        ...(create_save.extensions && typeof create_save.extensions === 'object' ? create_save.extensions : {}),
        world: String(extensions.world || ''),
        depth_prompt: extensions.depth_prompt || {},
    };

    // Direct API save owns writes; submit flag is ignored.
}

/**
 * Makes the pending React draft visible to a legacy action. In edit mode the
 * draft is persisted outright (returns the save result) so that actions which read or
 * mutate the server-side card — rename, export, duplicate, lore import — work
 * on current data, and a fresh remount won't regress them. On failure the
 * draft is only mirrored into the hidden form as before.
 */
async function persistAuthoringDraftBeforeLegacyAction(payload) {
    if (!(payload?.fields || payload?.extensions)) {
        return false;
    }

    if (getCurrentCharacterAuthoringMode() !== 'edit') {
        applyCharacterAuthoringSaveModel(payload, { submit: false });
        return false;
    }
    try {
        const result = await saveCharacterAuthoringFromPayload(payload);
        return result?.ok ? result : false;
    } catch {
        applyCharacterAuthoringSaveModel(payload, { submit: false });
        return false;
    }
}

/**
 * Create a coordination session and a replace intent for a single apply
 * operation. Returns { sessionId, intentId } on success, or null if the
 * coordination API is unavailable (feature not enabled, network error, etc.).
 */
async function createReplaceCoordinationIntent({ avatarUrl, chatFile = '', worldName = '', card = false, chatSelected = false, worldSelected = false }) {
    try {
        const sessionRes = await fetch('/api/character-replace-coordination/sessions/create', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({}),
            cache: 'no-cache',
        });
        if (!sessionRes.ok) return null;
        const sessionData = await sessionRes.json();
        const sessionId = sessionData?.sessionId;
        if (!sessionId) return null;

        const intentId = crypto.randomUUID();
        const intentRes = await fetch('/api/character-replace-coordination/intents/create', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ sessionId, intentId, target: { avatar: avatarUrl, chat: chatFile, world: worldName, card, chatSelected, worldSelected } }),
            cache: 'no-cache',
        });
        if (!intentRes.ok) return null;
        // Mark the intent ready so the server-side fence can claim it on the
        // next apply request. Without this, claimReplaceIntent would see
        // status='preparing' and refuse to execute the handler.
        const readyRes = await fetch('/api/character-replace-coordination/intents/ready', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ sessionId, intentId }),
            cache: 'no-cache',
        });
        if (!readyRes.ok || (await readyRes.json())?.status !== 'ready') return null;
        return { sessionId, intentId };
    } catch {
        return null;
    }
}

/**
 * Read the original intent after a lost response. An unavailable status is
 * not evidence that the write did not happen.
 */
async function queryReplaceIntentOutcome({ sessionId, intentId }) {
    try {
        const res = await fetch('/api/character-replace-coordination/intents/status', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ sessionId, intentId }),
            cache: 'no-cache',
        });
        if (!res.ok) return null;
        const { intent } = await res.json();
        return intent?.status === 'finished' ? { outcome: intent.outcome, areas: intent.result?.areas ?? {} } : null;
    } catch {
        return null;
    }
}

/**
 * Posts a find & replace request against the current character card. The
 * avatar comes from the authoring save model; the chat target is always the
 * currently open session (characters[this_chid].chat).
 */
async function requestCharacterTextReplace(endpoint, payload) {
    const body = {
        avatar_url: String(payload?.fields?.avatar ?? payload?.draft?.avatar ?? ''),
        areas: payload?.areas ?? {},
        cardFields: Array.isArray(payload?.cardFields) ? payload.cardFields : undefined,
        worldFields: Array.isArray(payload?.worldFields) ? payload.worldFields : undefined,
        chatFields: Array.isArray(payload?.chatFields) ? payload.chatFields : undefined,
        chatFileName: String(getCurrentChatId() ?? ''),
        query: String(payload?.query ?? ''),
        replacement: String(payload?.replacement ?? ''),
        options: payload?.options ?? {},
        excluded: Array.isArray(payload?.excluded) ? payload.excluded : undefined,
        previewVersions: payload?.previewVersions,
    };
    try {
        const headers = getRequestHeaders();
        if (payload?.coordination?.sessionId && payload?.coordination?.intentId) {
            headers['x-emberdesk-write-session'] = payload.coordination.sessionId;
            headers['x-emberdesk-replace-intent'] = payload.coordination.intentId;
        }
        const response = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            cache: 'no-cache',
        });
        let data = null;
        try {
            data = await response.json();
        } catch {
            data = null;
        }
        if (!response.ok) {
            return { ok: false, status: response.status, reason: data?.reason ?? data?.error ?? `http_${response.status}`, ...(data ?? {}) };
        }
        return typeof data?.ok === 'boolean' ? data : { ok: false, reason: 'empty_response' };
    } catch (error) {
        console.error('Text replace request failed:', error);
        return { ok: false, reason: 'network_error' };
    }
}

function syncAuthoringDraftFromPopups(draft) {
    if (!draft || typeof draft !== 'object') {
        return draft;
    }
    const editMode = getCurrentCharacterAuthoringMode() === 'edit';
    const sourceCharacter = editMode ? getCurrentCharacterAuthoringSource() : null;
    // The greetings popup mutates characters[chid].data.alternate_greetings in edit
    // mode and create_save.alternate_greetings in create mode.
    const greetingSource = editMode
        ? sourceCharacter?.data?.alternate_greetings ?? create_save.alternate_greetings
        : create_save.alternate_greetings;
    draft.alternateGreetings = Array.isArray(greetingSource) ? [...greetingSource] : [];
    // charUpdatePrimaryWorld mirrors the latest selection into #character_world.
    const worldValue = String(document.getElementById('character_world')?.value ?? '')
        || String(editMode ? sourceCharacter?.data?.extensions?.world ?? '' : create_save.world ?? '');
    draft.characterWorld = worldValue;
    return draft;
}

async function reopenCharacterAuthoringAfterLegacyPopup(draft) {
    await publishReactCharacterAuthoringSnapshot({ draft });
}

function queueReactCharacterAuthoringRemount() {
    window.setTimeout(() => {
        void publishReactCharacterAuthoringSnapshot();
    }, 0);
}

function queueReactWorldInfoRemount() {
    if (document.getElementById('WorldInfo')?.classList.contains('openDrawer')) {
        window.setTimeout(() => void publishReactWorldInfoPanelSnapshot(), 0);
    }
}

eventSource.on(event_types.WORLDINFO_SETTINGS_UPDATED, () => {
    queueReactWorldInfoRemount();
});

// Display semantics outside the message objects changed (display settings,
// character name, regex-visible state): the projection's record reuse must
// not serve pre-change rendered output.
[
    event_types.SETTINGS_UPDATED,
    event_types.CHARACTER_EDITED,
].forEach(eventName => eventSource.on(eventName, invalidateMainChatRenderProjection));

function getCharacterAuthoringReactCommands() {
    return createWorkspacePanelCommandPort({
        commands: {
            saveCharacterAuthoring: payload => saveCharacterAuthoringFromPayload(payload),
            processAvatarFile: processCharacterAvatarFile,
            setExternalMediaAllowed: ({ characterId, allowed }) => setCharacterExternalMediaAuthorization({
                settings: power_user,
                characterId,
                canonicalId: characters[this_chid]?.canonical_id,
                allowed,
                getCurrentCharacterId: () => characters[this_chid]?.avatar,
                getCurrentCharacterCanonicalId: avatar => characters.find(character => character?.avatar === avatar)?.canonical_id,
                save: async ({ characterId, canonicalId, allowed }) => {
                    if (!canonicalId) throw new Error('Missing canonical character identity');
                    const warn = event => { event.preventDefault(); event.returnValue = ''; };
                    window.addEventListener('beforeunload', warn);
                    try {
                        const response = await fetch('/api/settings/character-css-authorization', {
                            method: 'POST', headers: getRequestHeaders(),
                            body: JSON.stringify({ characterId, canonicalId, allowed }), keepalive: true,
                        });
                        if (!response.ok) {
                            const error = new Error(`CSS authorization save failed: ${response.status}`);
                            // 404 means the avatar/canonical identity is gone
                            // (renamed or deleted in another tab); this save can
                            // never succeed, so a rollback must not restore it.
                            if (response.status === 404) error.retireAuthorization = true;
                            throw error;
                        }
                        const data = await response.json();
                        runtimeSettingsConflict.observeRevision(data.settings_revision);
                    } catch (error) {
                        toastr.error(t`Settings could not be saved.`);
                        throw error;
                    } finally {
                        window.removeEventListener('beforeunload', warn);
                    }
                },
                refresh: () => {
                    invalidateMainChatRenderProjection();
                    scheduleMainChatMessageListPanelRefresh();
                },
            }),
            cancelAuthoring: () => {
                if (getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined) {
                    select_selected_character(this_chid, { switchMenu: false });
                } else {
                    select_rm_create({ switchMenu: false });
                }
                return false;
            },
            deleteAuthoring: () => {
                void confirmCharacterDeletion();
                return false;
            },
            duplicateAuthoring: async payload => {
                // Duplicate reads the saved card — persist pending edits first.
                await persistAuthoringDraftBeforeLegacyAction(payload);
                await duplicateCharacter();
                return false;
            },
            exportAuthoring: async payload => {
                // Export reads the saved card — persist pending edits first.
                const avatar = characters[this_chid]?.avatar;
                const result = await persistAuthoringDraftBeforeLegacyAction(payload);
                if (avatar && characters[this_chid]?.avatar === avatar && result && !result.projectionFailed) {
                    toggleCharacterExportPopup(getVisibleCharacterExportTrigger(), { avatar, presaved: true });
                }
                return result;
            },
            openWorldInfo: async payload => {
                const identity = getCharacterWorldDraftIdentity();
                applyCharacterAuthoringSaveModel(payload, { submit: false });
                // Popups operate on cloned templates + create_save/characters[chid].data
                // and read the form via FormData — all fine while #form_create stays
                // hidden. Unhiding would flash the legacy editor under the React panel.
                await openCharacterWorldPopup();
                if (identity !== getCharacterWorldDraftIdentity()) return false;
                // The popup writes back to legacy stores; pull them into the React
                // draft so the remount doesn't lose popup edits.
                syncAuthoringDraftFromPopups(payload?.draft);
                await reopenCharacterAuthoringAfterLegacyPopup(payload?.draft);
                return false;
            },
            openBoundWorldInfo: async payload => {
                // Opens the book this card is bound to, not the general panel and
                // not the binding popup. An absent or dangling binding resolves to
                // '' and does nothing — the React button is disabled for it, so a
                // mismatch here means no book to open rather than a fallback.
                const openedBookName = await openBoundWorldInfoBook({
                    boundName: payload?.draft?.characterWorld,
                    worldNames: world_names,
                    openEditor: openWorldInfoEditor,
                });
                if (openedBookName) {
                    // The editor selection lives in workbench session state, which
                    // the mounted React host only reads on mount. Without this the
                    // drawer opens on the empty option while the legacy mirror (and
                    // the session) already point at the bound book.
                    await publishReactWorldInfoPanelSnapshot();
                }
                return false;
            },
            createBoundWorldInfo: async payload => {
                // Creates a world book via the legacy name prompt, then remounts
                // with the draft merged (not rebuilt from the saved card) so the
                // new binding lands while in-flight edits survive. Returning a
                // bare name would let the command port remount draftless and
                // wipe them — the reopen helper mirrors the popup flow.
                const before = new Set(world_names);
                const created = await promptToCreateWorldInfo();
                if (!created) {
                    return false;
                }
                const newName = world_names.find(name => !before.has(name)) ?? null;
                if (newName) {
                    await reopenCharacterAuthoringAfterLegacyPopup({ ...(payload?.draft ?? {}), characterWorld: newName });
                }
                return false;
            },
            setAuxWorldBooks: async payload => {
                // Auxiliary books persist to settings (world_info.charLore) for edit
                // mode and to create_save.extra_books for create mode — both handled
                // inside charSetAuxWorlds via updateAuxBooks.
                const books = Array.isArray(payload?.books)
                    ? payload.books.filter(name => typeof name === 'string' && name.trim().length > 0)
                    : [];
                const fileName = getCurrentCharacterAuthoringMode() === 'edit' && this_chid !== undefined
                    ? getCharaFilename(this_chid)
                    : '';
                charSetAuxWorlds(fileName, books);
                return false;
            },
            openAlternateGreetings: async payload => {
                applyCharacterAuthoringSaveModel(payload, { submit: false });
                await openAlternateGreetings();
                syncAuthoringDraftFromPopups(payload?.draft);
                await reopenCharacterAuthoringAfterLegacyPopup(payload?.draft);
                return false;
            },
            runManagementAction: async payload => {
                const actionId = String(payload?.actionId ?? '');
                if (!actionId) {
                    return false;
                }
                if (actionId === 'replace_update') {
                    const target = getCharacterCardTarget();
                    const source = getCharacterSource(this_chid);
                    if (target.avatar) await chooseCharacterReplacement(target, source);
                    return false;
                }
                // Push the draft into the hidden form so legacy actions read current
                // values. In edit mode, persist it outright first: actions like rename
                // or lore import mutate characters[chid] server-side, and remounting
                // the stale draft afterwards would let the next autosave overwrite
                // the action's result.
                const draftPersisted = await persistAuthoringDraftBeforeLegacyAction(payload);
                const dropdown = document.getElementById('char-management-dropdown');
                const option = dropdown?.querySelector?.(`option[id="${CSS.escape(actionId)}"]`);
                if (option instanceof HTMLOptionElement) {
                    option.selected = true;
                    dropdown.dispatchEvent(new Event('change', { bubbles: true }));
                    // Let the synchronous prefix of the legacy change handler settle.
                    await delay(0);
                }
                // Fresh remount when the draft was persisted: picks up both the saved
                // edits and whatever the management action mutated. On pre-save
                // failure keep the live draft so unsaved edits survive the action.
                await reopenCharacterAuthoringAfterLegacyPopup(draftPersisted ? undefined : payload?.draft);
                return false;
            },
            previewTextReplace: async payload => {
                // Preview reads the saved card — persist pending edits first so the
                // match list reflects what the user sees in the draft.
                const saved = payload?.skipAuthoringSave ? null : await persistAuthoringDraftBeforeLegacyAction(payload);
                if (!payload?.skipAuthoringSave && !saved) {
                    return { ok: false, reason: 'character_save_failed' };
                }
                if (payload?.areas?.chats === 'current' && !is_send_press && !await saveChatConditional()) {
                    return { ok: false, reason: 'chat_save_failed', ...(saved ? { authoringSave: saved } : {}) };
                }
                const result = await requestCharacterTextReplace('/api/characters/text-replace/preview', payload);
                return saved ? { ...result, authoringSave: saved } : result;
            },
            applyTextReplace: async payload => {
                // A generation in flight would race the chat rewrite — the in-memory
                // chat array is stale the moment apply commits, and the next autosave
                // would clobber the replacement.
                if (is_send_press) {
                    toastr.warning('Generation is in progress — wait for it to finish (or stop it) before applying replacements.');
                    return { ok: false, reason: 'generation_in_flight' };
                }
                const saved = payload?.skipAuthoringSave ? null : await persistAuthoringDraftBeforeLegacyAction(payload);
                if (!payload?.skipAuthoringSave && !saved) {
                    return { ok: false, reason: 'character_save_failed' };
                }
                // Flush any pending chat and metadata debounce saves so that
                // in-memory changes land in canonical before the replacement
                // reads and rewrites the same areas. cancelDebouncedChatSave
                // only cancels the timer; flush by awaiting saveChatConditional.
                // Only flush when the chat area is actually being replaced —
                // flushing unconditionally would hang under frozen-clock tests
                // that don't touch the chat.
                if (payload?.areas?.chats === 'current') {
                    cancelDebouncedChatSave();
                    cancelDebouncedMetadataSave();
                    if (!await saveChatConditional()) return { ok: false, reason: 'chat_save_failed', ...(saved ? { authoringSave: saved } : {}) };
                }
                // Create a coordination intent so that a lost response can be
                // recovered by checking the original intent without resending apply.
                const avatarUrl = String(payload?.fields?.avatar ?? payload?.draft?.avatar ?? '');
                const chatFile = String(getCurrentChatId() ?? '');
                const card = !!(payload?.areas?.card);
                const chatSelected = payload?.areas?.chats === 'current';
                const worldSelected = !!(payload?.areas?.worldBook);
                const worldName = String(payload?.worldName ?? '');
                const coordination = await createReplaceCoordinationIntent({ avatarUrl, chatFile, worldName, card, chatSelected, worldSelected });
                if (!coordination) return { ok: false, reason: 'replace_intent_unavailable', ...(saved ? { authoringSave: saved } : {}) };
                const result = await requestCharacterTextReplace('/api/characters/text-replace/apply', { ...payload, coordination });
                return { ...result, _coordination: coordination, ...(saved ? { authoringSave: saved } : {}) };
            },
            closeTextReplace: async payload => {
                // Only remount when apply actually wrote — a remount rebuilds the
                // draft from the canonical card and would discard unsaved edits.
                // The chat reload is deferred to close so the modal survives it:
                // reloading mid-apply remounts this panel and kills the dialog.
                const applied = payload?.applied && typeof payload.applied === 'object' ? payload.applied : null;
                if (!applied) {
                    return false;
                }
                if (applied.card) {
                    const avatarUrl = characters[this_chid]?.avatar;
                    try {
                        if (!avatarUrl || !await getOneCharacter(avatarUrl)) return { ok: false, reason: 'character_refresh_failed' };
                    } catch {
                        return { ok: false, reason: 'character_refresh_failed' };
                    }
                }
                if (applied.chat) {
                    // The in-memory chat is stale now; reload before the next
                    // autosave writes it back over the replaced content.
                    if (reloadChatMutex.isBusy) return { ok: false, reason: 'chat_refresh_failed' };
                    reloadChatMutex.isBusy = true;
                    try {
                        cancelDebouncedChatSave();
                        cancelDebouncedMetadataSave();
                        if (await getChat({ strictReload: true }) === false) return { ok: false, reason: 'chat_refresh_failed' };
                    } catch {
                        return { ok: false, reason: 'chat_refresh_failed' };
                    } finally {
                        reloadChatMutex.isBusy = false;
                    }
                }
                if (applied.worldBook) {
                    const name = payload?.worldName;
                    if (name) {
                        worldInfoCache.delete(name);
                        try {
                            if (!await loadWorldInfo(name)) return { ok: false, reason: 'world_book_refresh_failed' };
                        } catch {
                            return { ok: false, reason: 'world_book_refresh_failed' };
                        }
                    }
                    queueReactWorldInfoRemount();
                }
                const character = applied.card ? characters[this_chid] : null;
                return {
                    ok: true,
                    applied: true,
                    ...(character ? { draft: createCharacterAuthoringDraft(character, { mode: 'edit' }) } : {}),
                };
            },
            queryReplaceIntentOutcome: async ({ sessionId, intentId }) => {
                return await queryReplaceIntentOutcome({ sessionId, intentId });
            },
        },
        shouldRemount(commandResult, commandName) {
            // queryReplaceIntentOutcome does not affect the panel; never remount.
            if (commandName === 'queryReplaceIntentOutcome' || commandName === 'setExternalMediaAllowed' || commandName === 'processAvatarFile') {
                return false;
            }
            // Edit-mode saves rebase the React session client-side; remounting on
            // every autosave would reset the draft baseline, collapse the advanced
            // section, and close the field editor mid-typing. Create-mode saves must
            // still remount so the panel flips into edit mode on the new card.
            if (commandName === 'saveCharacterAuthoring') {
                return commandResult?.mode !== 'edit';
            }
            // Preview/apply keep the find & replace dialog open; the dialog itself
            // refreshes from canonical on close and installs that draft itself.
            if (commandName === 'previewTextReplace' || commandName === 'applyTextReplace') {
                return false;
            }
            // A failed close must keep the dialog and the draft it protects;
            // remounting here would rebuild the panel from the pre-apply card.
            if (commandName === 'closeTextReplace') {
                return false;
            }
            return commandResult !== false;
        },
        shouldRemountOnError() {
            // Keep the React draft available for an actionable retry.
            return false;
        },
        remount: () => {
            hideLegacyCharacterAuthoringEditor(true);
            void publishReactCharacterAuthoringSnapshot();
        },
    });
}

// Publish a typed snapshot for the declarative React character-authoring owner.
// The React tree is always mounted; only the snapshot (state + commands) follows
// native runtime transitions. Re-publication replaces the prior snapshot, so
// the editor re-renders from the new draft without a second imperative renderer.
const publishReactCharacterAuthoringSnapshot = createWorldInfoMountScheduler(async (stateOverrides = undefined) => {
    const features = getWorkspaceReactFeatures();
    if (!features?.reactPanels?.characterAuthoring) {
        // Sole-owner surface: never re-enable legacy form as product fallback.
        hideLegacyCharacterAuthoringEditor(true);
        return {
            kind: 'characterAuthoring',
            mounted: false,
            reason: 'feature-disabled',
            status: 'fallback',
        };
    }

    const state = getCharacterAuthoringReactBridgeState(stateOverrides ?? {});
    publishCharacterAuthoringPanelProps({
        state,
        commands: getCharacterAuthoringReactCommands(),
        runtime: reactRuntimePort,
    });

    // Always hide legacy form; React is the only editable owner.
    hideLegacyCharacterAuthoringEditor(true);
    // The gates in selectRightMenuWithAnimation/showWorkspaceChildSlotContent run
    // before the async snapshot settles, so hide the legacy tab title here too.
    setLegacyCharacterShellVisibility('#rm_button_selected_ch h2', false);
    // Keep the legacy build-failure marker contract: the declarative React host
    // owns the panel, so a build failure is published through the typed snapshot
    // rather than an imperative mount fallback.
    const buildErrorMarker = 'data-react-authoring-build-error';
    setLegacyCharacterShellVisibility(`[${buildErrorMarker}]`, false);
    return {
        kind: 'characterAuthoring',
        mounted: true,
        status: 'mounted',
    };
});

async function getWorldInfoReactBridgeStateAsync() {
    return getWorldInfoReactPanelState();
}
function getWorldInfoReactCommands() {
    return createWorkspacePanelCommandPort({
        commands: {
            selectWorld: worldIndex => selectWorldInfoEditorIndex(worldIndex),
            applySearchQuery: searchQuery => applyWorldInfoSearchQuery(searchQuery),
            applySortOption: sortValue => applyWorldInfoSortOption(sortValue),
            setGlobalWorlds: names => setWorldInfoGlobalActiveNames(names),
            createEntry: () => createWorldInfoEntryFromEditor(),
            createWorld: () => promptToCreateWorldInfo(),
            importWorld: () => requestWorldInfoImportSelection(),
            exportWorld: () => exportCurrentWorldInfo(),
            renameWorld: () => renameCurrentWorldInfo(),
            duplicateWorld: () => duplicateCurrentWorldInfo(),
            deleteWorld: () => deleteCurrentWorldInfo(),
            refreshWorld: () => refreshCurrentWorldInfoEditor(),
            openEntry: uid => selectWorldInfoWorkbenchEntry(uid),
            setSelectionBlocked: guard => setWorldInfoSelectionBlocked(guard),
            setOperationListener: listener => setWorldInfoOperationListener(listener),
            updateEntryFields: (uid, fields, worldName) => updateWorldInfoWorkbenchEntryFields(uid, fields, worldName),
            clearSelectedEntry: () => selectWorldInfoWorkbenchEntry(''),
            setScanDepth: depth => updateWorldInfoScanDepth(depth),
            backfillMemos: () => backfillWorldInfoMemosFromWorkbench(),
            applyCurrentSorting: () => promptApplyWorldInfoCurrentSorting(),
            bulkDeleteEntries: uids => bulkDeleteWorldInfoEntries(uids),
            bulkSetEntriesEnabled: (uids, enabled) => bulkSetWorldInfoEntriesEnabled(uids, enabled),
            moveOrCopyEntry: uid => promptMoveOrCopyWorldInfoEntry(uid),
        },
        shouldRemount(result, commandName, args) {
            if (commandName === 'setSelectionBlocked' || commandName === 'setOperationListener') return false;
            if (commandName === 'updateEntryFields') {
                // The entry-row switch is the sole disable-only writer: remount so
                // its state repaints from a fresh snapshot. Other field edits keep
                // local draft focus.
                const fields = args?.[1];
                const keys = fields && typeof fields === 'object' ? Object.keys(fields) : [];
                return result !== false && keys.length > 0 && keys.every(key => key === 'disable');
            }
            // Field edits keep local draft focus; the scan depth input commits on blur.
            return commandName !== 'setScanDepth';
        },
        remount: () => {
            void publishReactWorldInfoPanelSnapshot();
        },
    });
}

const publishReactWorldInfoPanelSnapshot = createWorldInfoMountScheduler(async () => {
    const state = await getWorldInfoReactBridgeStateAsync();
    publishWorldInfoPanelProps({
        state,
        commands: getWorldInfoReactCommands(),
        runtime: reactRuntimePort,
    });

    // Sole-owner: React host owns the workbench; legacy editor stays hidden/inert.
    hideLegacyWorldInfoWorkbench(true);
    return {
        kind: 'worldInfo',
        mounted: true,
        status: 'mounted',
    };
});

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

function getMainChatReactVisibleWindow(projectedChat) {
    const totalMessageCount = Array.isArray(projectedChat) ? projectedChat.length : 0;
    if (totalMessageCount === 0) {
        return {
            visibleMessageIds: [],
            showMoreVisible: false,
        };
    }

    const defaultStartIndex = Math.max(totalMessageCount - CHAT_TRUNCATION, 0);
    const savedStartIndex = mainChatVisibleStartIndices.get(getCurrentChatId());
    const requestedStartIndex = Number.isInteger(savedStartIndex)
        ? savedStartIndex
        : defaultStartIndex;
    const startIndex = Math.min(Math.max(requestedStartIndex, 0), totalMessageCount);

    return {
        visibleMessageIds: Array.from(
            { length: totalMessageCount - startIndex },
            (_value, offset) => String(startIndex + offset),
        ),
        showMoreVisible: startIndex > 0,
    };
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
                bulkDeleteController.select(index, t`Delete ${count} messages, from message ${index + 1} through the end of this chat.`, t`Delete ${count} messages`);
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
                greetingSelectionPending = true;
                try {
                    return await selectChatGreeting({ index, characterId, chatId });
                } finally {
                    greetingSelectionPending = false;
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
                        workspaceSendFailureToast = null;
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
    workspaceGenerationScroll = null;
    if (scroll) requestAnimationFrame(() => {
        if (scroll.contextKey !== getComposerSnapshot().contextKey || hasMainChatMessageListScrollRestore()) return;
        const container = document.getElementById('chat');
        if (container && !workspaceSendViewport && (scroll.explicit || container.scrollTop >= scroll.top - 2)) scrollChatToBottom();
    });
    return createWorkspacePanelMountedResult(kind);
}

function getCharacterLibrarySortOptionValue(option, index) {
    const source = option?.dataset ?? option ?? {};
    const field = source.field ?? '';
    const order = source.order ?? '';
    const rule = source.rule ?? '';
    return `${index}:${field}:${order}:${rule}`;
}

/**
 * Canonical character-library ordering choices, in the legacy display order.
 * The React toolbar receives these from the snapshot; they never come from the
 * select element itself, which would make the snapshot depend on its own output.
 */
function getCanonicalCharacterLibrarySortDefinitions() {
    return [
        { field: 'search', order: 'desc', rule: '', label: 'Search', temporary: true },
        { field: 'name', order: 'asc', rule: '', label: 'A-Z' },
        { field: 'name', order: 'desc', rule: '', label: 'Z-A' },
        { field: 'create_date', order: 'desc', rule: '', label: 'Newest' },
        { field: 'create_date', order: 'asc', rule: '', label: 'Oldest' },
        { field: 'fav', order: 'desc', rule: 'boolean', label: 'Favorites' },
        { field: 'date_last_chat', order: 'desc', rule: '', label: 'Recent' },
        { field: 'chat_size', order: 'desc', rule: '', label: 'Most chats' },
        { field: 'chat_size', order: 'asc', rule: '', label: 'Least chats' },
        { field: 'data_size', order: 'desc', rule: '', label: 'Most tokens' },
        { field: 'data_size', order: 'asc', rule: '', label: 'Least tokens' },
        { field: 'name', order: 'random', rule: '', label: 'Random' },
    ];
}

function getCharacterLibrarySortOptions() {
    // Compatibility contexts only provide a DOM owner; the live runtime always
    // has canonical settings and derives options from them instead.
    if (typeof power_user === 'undefined' || typeof entitiesFilter === 'undefined') {
        return Array.from(document.querySelectorAll('#emberdesk-react-character-sort option')).map((option, index) => ({
            value: getCharacterLibrarySortOptionValue(option, index),
            label: option.textContent ?? '',
            hidden: option.hidden,
        }));
    }

    const hasSearchTerm = Boolean(entitiesFilter.getFilterData(FILTER_TYPES.SEARCH));
    return getCanonicalCharacterLibrarySortDefinitions().map((definition, index) => ({
        value: getCharacterLibrarySortOptionValue(definition, index),
        label: translate(definition.label),
        hidden: Boolean(definition.temporary) && !hasSearchTerm,
    }));
}

function getSelectedCharacterLibrarySortValue() {
    if (typeof power_user === 'undefined' || typeof entitiesFilter === 'undefined') {
        const selector = /** @type {HTMLSelectElement|null} */ (document.getElementById('emberdesk-react-character-sort'));
        if (!selector) {
            return '0:::';
        }

        const selectedOption = selector.selectedOptions?.[0] ?? selector.options?.[selector.selectedIndex] ?? selector.options?.[0];
        const selectedIndex = Array.from(selector.options).indexOf(selectedOption);
        return getCharacterLibrarySortOptionValue(selectedOption, Math.max(selectedIndex, 0));
    }

    const definitions = getCanonicalCharacterLibrarySortDefinitions();
    if (entitiesFilter.getFilterData(FILTER_TYPES.SEARCH)) {
        return getCharacterLibrarySortOptionValue(definitions[0], 0);
    }

    const expectedField = String(power_user.sort_field ?? 'name');
    const expectedOrder = String(power_user.sort_order ?? 'asc');
    const expectedRule = String(power_user.sort_rule ?? '');
    const index = definitions.findIndex(definition => !definition.temporary
        && definition.field === expectedField
        && definition.order === expectedOrder
        && String(definition.rule ?? '') === expectedRule);
    const resolvedIndex = index >= 0 ? index : 1;
    return getCharacterLibrarySortOptionValue(definitions[resolvedIndex], resolvedIndex);
}

function updateCharacterLibraryToolbarStateOwner({ searchQuery, sortValue } = {}) {
    if (searchQuery !== undefined) {
        characterLibraryToolbarState.searchQuery = String(searchQuery ?? '');
        characterLibraryToolbarState.hasSearchQuery = true;
    }

    if (sortValue !== undefined) {
        characterLibraryToolbarState.sortValue = String(sortValue ?? '0:::');
        characterLibraryToolbarState.hasSortValue = true;
    }
}

function getCharacterLibraryToolbarSearchQuery() {
    if (!characterLibraryToolbarState.hasSearchQuery) {
        updateCharacterLibraryToolbarStateOwner({
            searchQuery: entitiesFilter.getFilterData(FILTER_TYPES.SEARCH),
        });
    }

    return characterLibraryToolbarState.searchQuery;
}

function getCharacterLibraryToolbarSortValue() {
    if (!characterLibraryToolbarState.hasSortValue) {
        updateCharacterLibraryToolbarStateOwner({
            sortValue: getSelectedCharacterLibrarySortValue(),
        });
    }

    return characterLibraryToolbarState.sortValue;
}

function applyCharacterLibrarySearch(searchQuery) {
    updateCharacterLibraryToolbarStateOwner({ searchQuery });
    const normalizedQuery = String(searchQuery ?? '');
    const input = document.getElementById('emberdesk-react-character-search');
    if (input instanceof HTMLInputElement && input.value !== normalizedQuery) {
        input.value = normalizedQuery;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    globalThis.__emberDeskCharacterLibrarySearchCommand?.(normalizedQuery);
    void syncReactCharacterLibraryToolbarState();
}

let characterLibraryExternalImport = null;

function openCharacterLibraryExternalImportDialog() {
    if (characterLibraryExternalImport?.open) return;
    const previousFocus = document.activeElement;
    const close = () => {
        if (!characterLibraryExternalImport?.open) return;
        characterLibraryExternalImport = null;
        void syncReactCharacterLibraryToolbarState();
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
    const fail = error => {
        close();
        console.error('Could not open external import:', error);
        toastr.error(t`Import failed`);
    };
    const importLink = async url => {
        try {
            return await importFromExternalUrl(url, { showDownloadErrors: false });
        } catch (error) {
            fail(error);
            return 'failed';
        }
    };
    characterLibraryExternalImport = {
        open: true,
        importLink,
        close,
        openFilePicker: () => {
            close();
            openCharacterFilePicker();
        },
    };
    try {
        void syncReactCharacterLibraryToolbarState();
    } catch (error) {
        fail(error);
    }
}

function getReactCharacterLibraryPanelBridge() {
    return globalThis.__emberDeskCharacterLibraryPanelBridge ??= {
        onSelectCharacter(id) {
            void selectCharacterById(Number(id));
        },
        onOpenFolder(id) {
            chooseBogusFolder(null, String(id));
        },
        onBackFolder() {
            chooseBogusFolder(null, 'back');
        },
        onClearFilters() {
            onClearAllFiltersClick(entitiesFilter);
        },
        onBulkToggleCharacter(id, checked) {
            const row = document.getElementById(`CharID${id}`) || document.querySelector(`.character_select[data-chid="${CSS.escape(String(id))}"]`);
            if (!(row instanceof HTMLElement) || !characterGroupOverlay) {
                return;
            }
            const isSelected = characterGroupOverlay.selectedCharacters?.some?.(value => String(value) === String(id));
            if (Boolean(checked) !== Boolean(isSelected)) {
                characterGroupOverlay.toggleSingleCharacter(row);
            }
        },
        onCreateCharacter: () => runCharacterNavigation('create'),
        openCharacterFilePicker,
        openExternalCharacterImport: openCharacterLibraryExternalImportDialog,
        applySearchQuery(searchQuery) {
            const normalizedQuery = String(searchQuery ?? '');
            const searchState = globalThis.__emberDeskCharacterLibrarySearchState;
            if (searchState?.query === normalizedQuery && !searchState.force) {
                return;
            }
            updateCharacterLibraryToolbarStateOwner({ searchQuery: normalizedQuery });
            globalThis.__emberDeskCharacterLibrarySearchState = { query: normalizedQuery, force: true };
            const input = document.getElementById('emberdesk-react-character-search');
            const status = document.querySelector('[data-character-library-command="search-status"]');
            globalThis.__emberDeskCharacterLibrarySearchCommand?.(normalizedQuery);
            input?.setAttribute('aria-busy', 'true');
            if (status) status.hidden = false;
            void syncReactCharacterLibraryToolbarState();
        },
        applySortOption(sortValue) {
            const [indexToken] = String(sortValue).split(':');
            const optionIndex = Number(indexToken);
            const definitions = getCanonicalCharacterLibrarySortDefinitions();
            if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= definitions.length) {
                return;
            }

            const selected = definitions[optionIndex];
            updateCharacterLibraryToolbarStateOwner({
                sortValue: getCharacterLibrarySortOptionValue(selected, optionIndex),
            });
            applyCharacterSortSelection({ field: selected.field, order: selected.order, rule: selected.rule });
        },
        toggleBulkEdit() {
            if (!characterGroupOverlay) {
                return;
            }
            if (document.getElementById('rm_print_characters_block')?.classList.contains('bulk_select')) {
                characterGroupOverlay.browseState();
            } else {
                characterGroupOverlay.selectState();
            }
        },
        selectAllInBulkMode() {
            if (!characterGroupOverlay) {
                return;
            }
            const selectedCharacterIds = Array.isArray(characterGroupOverlay.selectedCharacters)
                ? characterGroupOverlay.selectedCharacters
                : [];
            const pageCharacterIds = currentCharacterListPageEntities
                .filter(entity => entity?.type === 'character')
                .map(entity => Number(entity.id))
                .filter(Number.isFinite);
            if (pageCharacterIds.length === 0) {
                return;
            }

            const isSelected = (id) => selectedCharacterIds.some(selectedId => String(selectedId) === String(id));
            const hasUnselectedCharacter = pageCharacterIds.some(id => !isSelected(id));
            if (hasUnselectedCharacter) {
                for (const id of pageCharacterIds) {
                    if (!isSelected(id)) {
                        selectedCharacterIds.push(id);
                    }
                }
            } else {
                const pageCharacterIdSet = new Set(pageCharacterIds);
                const retainedCharacterIds = selectedCharacterIds.filter(id => !pageCharacterIdSet.has(Number(id)));
                selectedCharacterIds.splice(0, selectedCharacterIds.length, ...retainedCharacterIds);
            }
            characterGroupOverlay.updateSelectedCount();
            void syncReactCharacterLibraryToolbarState();
        },
        deleteSelectedInBulkMode() {
            if (characterGroupOverlay?.selectedCharacters?.length) {
                void characterGroupOverlay.handleContextMenuDelete();
            }
        },
        editTagsInBulkMode() {
            if (characterGroupOverlay?.selectedCharacters?.length) {
                void characterGroupOverlay.handleContextMenuTag();
            }
        },
        setCharacterListPage(page) {
            void requestCharacterListPage(page);
        },
        setCharacterListPageSize(pageSize) {
            const nextSize = Math.max(Number(pageSize) || per_page_default, 1);
            if (!CHARACTER_LIST_PAGE_SIZE_OPTIONS.includes(nextSize)) {
                return;
            }
            accountStorage.setItem('Characters_PerPage', String(nextSize));
            void requestCharacterListPage(1);
        },
        cycleTagFilter(tagId) {
            cycleCharacterTagFilterState(String(tagId), entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        setTagFilter(tagId, nextState) {
            setCharacterTagFilterState(String(tagId), String(nextState ?? ''), entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        clearTagFilter(tagId) {
            setCharacterTagFilterState(String(tagId), FILTER_STATES.UNDEFINED.key, entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        clearAllTagFilters() {
            onClearAllFiltersClick(entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        openTagManager() {
            void openCharacterTagManager();
        },
        runTagFilterAction(tagId) {
            runCharacterTagFilterAction(String(tagId), entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
    };
}

function getCharacterLibraryEntityTags(entityId) {
    const tagKey = getTagKeyForEntity(entityId);
    if (tagKey == null || !Array.isArray(tag_map[tagKey])) {
        return [];
    }

    return tag_map[tagKey]
        .map(id => tags.find(tag => tag.id === id))
        .filter(Boolean)
        .sort(compareTagsForSort)
        .map(tag => ({
            id: getCharacterCardTagId(tag.id),
            name: String(tag.name ?? ''),
            hiddenOnCard: Boolean(tag.is_hidden_on_character_card),
            forceVisible: isBogusFolder(tag) || Boolean(tag.filter_state && !isFilterState(tag.filter_state, FILTER_STATES.UNDEFINED)),
        }));
}

function enrichCharacterLibraryPageEntities(pageEntities) {
    return (Array.isArray(pageEntities) ? pageEntities : []).map(entity => {
        if (entity?.type === 'tag' && entity.item) {
            const folderType = entity.item.folder_type;
            return {
                ...entity,
                folderIconClass: folderType ? undefined : 'fa-folder',
                folderColor: entity.item.color,
                folderColor2: entity.item.color2,
            };
        }
        if (entity?.type === 'character' && entity.item) {
            const item = entity.item;
            let avatarUrl = default_avatar;
            if (item.avatar && item.avatar !== 'none') {
                try {
                    avatarUrl = getThumbnailUrl('avatar', item.avatar);
                } catch {
                    avatarUrl = item.avatar;
                }
            }
            return {
                ...entity,
                item: {
                    ...item,
                    avatarUrl,
                },
                tags: getCharacterLibraryEntityTags(entity.id),
                auxFieldName: 'character_version',
                showAvatarUrl: false,
            };
        }
        return entity;
    });
}

function createCharacterLibraryPanelStateSnapshot({ listElement, pageEntities, renderPlan, currentPage, pageSize, totalCount = null }) {
    const bulkMode = document.getElementById('rm_print_characters_block')?.classList.contains('bulk_select') ?? false;
    const selectedCharacterIds = Array.isArray(characterGroupOverlay?.selectedCharacters)
        ? characterGroupOverlay.selectedCharacters.slice()
        : [];
    const resolvedTotalCount = Number.isFinite(totalCount) ? Number(totalCount) : pageEntities.length;
    return {
        currentPage,
        pageSize,
        pageEntities: enrichCharacterLibraryPageEntities(pageEntities),
        pagination: {
            currentPage,
            pageSize,
            totalCount: resolvedTotalCount,
            pageSizeOptions: [...CHARACTER_LIST_PAGE_SIZE_OPTIONS],
            label: getCharacterListPaginationRangeLabel({ currentPage, totalNumber: resolvedTotalCount, pageSize }),
        },
        paginationElement: document.getElementById('rm_print_characters_pagination'),
        renderPlan: {
            ...renderPlan,
            emptyText: renderPlan.showEmptyBlock ? ((entitiesFilter?.hasAnyFilter?.() ? 'No matching characters' : 'Here be dragons')) : undefined,
            emptyMessage: renderPlan.showEmptyBlock
                ? (entitiesFilter?.hasAnyFilter?.()
                    ? (entitiesFilter.getFilterData?.(FILTER_TYPES.SEARCH)
                        ? 'Clear search or filters to show the full list.'
                        : 'Clear filters to show the full list.')
                    : 'There are no items to display.')
                : undefined,
            showClearFilters: Boolean(renderPlan.showEmptyBlock && entitiesFilter?.hasAnyFilter?.()),
        },
        estimatedRowHeight: 72,
        scrollElement: listElement,
        bulkMode,
        selectedCharacterIds,
        activeCharacterId: this_chid,
    };
}

function createCharacterLibraryToolbarStateSnapshot() {
    return {
        searchQuery: getCharacterLibraryToolbarSearchQuery(),
        sortValue: getCharacterLibraryToolbarSortValue(),
        sortOptions: getCharacterLibrarySortOptions(),
        isBulkEdit: document.getElementById('rm_print_characters_block')?.classList.contains('bulk_select') ?? false,
        bulkSelectedCount: characterGroupOverlay?.selectedCharacters?.length ?? 0,
        tagControlsElement: document.querySelector('#charListFixedTop .rm_tag_controls'),
        tagFilters: createCharacterTagFilterViewState(entitiesFilter),
        extensionButtonsElement: document.getElementById('rm_buttons_container'),
    };
}

function publishCharacterLibraryState(state) {
    const listElement = document.getElementById('rm_print_characters_block');
    const panelBridge = getReactCharacterLibraryPanelBridge();
    if (state) {
        state.scrollElement ??= listElement;
        state.paginationElement ??= document.getElementById('rm_print_characters_pagination');
        if (listElement) {
            listElement.dataset.reactCharacterLibraryOwner = 'react';
        }
    }

    publishCharacterLibraryPanelProps({
        panel: state ?? null,
        toolbar: createCharacterLibraryToolbarStateSnapshot(),
        panelBridge,
        toolbarBridge: panelBridge,
        externalImport: characterLibraryExternalImport,
    });
    if (state) {
        return true;
    }
    return false;
}

export async function syncReactCharacterLibraryToolbarState() {
    const listElement = document.getElementById('rm_print_characters_block');
    const pageEntities = Array.isArray(currentCharacterListPageEntities)
        ? currentCharacterListPageEntities
        : [];
    const panelState = listElement ? createCharacterLibraryPanelStateSnapshot({
        listElement,
        pageEntities,
        renderPlan: createCharacterListPageRenderPlan({
            pageEntities,
            includeBackBlock: Boolean(typeof isBogusFolderOpen === 'function' && isBogusFolderOpen()),
            totalCharacters: Array.isArray(characters) ? characters.length : 0,
            hasActiveFilter: Boolean(entitiesFilter?.hasAnyFilter?.()),
        }),
        currentPage: getCharacterListCurrentPage(),
        pageSize: getCharacterListCurrentPageSize(),
        totalCount: currentCharacterListEntitySnapshot?.total,
    }) : null;
    return publishCharacterLibraryState(panelState);
}

function renderCharacterListPageReact(state) {
    return publishCharacterLibraryState(state);
}

const characterListEntities = createCharacterListEntities({
    characters,
    get tags() { return tags; },
    isBogusFolder,
    compareTagsForSort,
    filterByTagState,
    sortEntitiesList,
    get entitiesFilter() { return entitiesFilter; },
    characterToEntity,
    tagToEntity,
});
const getEntitiesList = characterListEntities.getEntitiesList;

const characterShellState = {
    get saveCharactersPage() { return saveCharactersPage; },
    set saveCharactersPage(value) { saveCharactersPage = value; },
    get isCharacterDeleteReconcileInProgress() { return isCharacterDeleteReconcileInProgress; },
    set isCharacterDeleteReconcileInProgress(value) { isCharacterDeleteReconcileInProgress = value; },
    get characterDeleteReconcileGeneration() { return characterDeleteReconcileGeneration; },
    set characterDeleteReconcileGeneration(value) { characterDeleteReconcileGeneration = value; },
    get currentCharacterListPageEntities() { return currentCharacterListPageEntities; },
    set currentCharacterListPageEntities(value) { currentCharacterListPageEntities = value; },
    get currentCharacterListEntitySnapshot() { return currentCharacterListEntitySnapshot; },
    set currentCharacterListEntitySnapshot(value) { currentCharacterListEntitySnapshot = value; },
};

const per_page_default = 50;
const characterListPublication = createCharacterListPublication({
    characters,
    get entitiesFilter() { return entitiesFilter; },
    getState: () => characterShellState,
    getDeleteState: () => ({
        isDeleteInProgress: isCharacterDeleteReconcileInProgress,
        currentGeneration: characterDeleteReconcileGeneration,
    }),
    accountStorage,
    pageSizeOptions: CHARACTER_LIST_PAGE_SIZE_OPTIONS,
    defaultPageSize: per_page_default,
    delay,
    verifySearchSort: verifyCharactersSearchSortRule,
    printTagFilters: () => printTagFilters(tag_filter_type.character),
    applyTagsOnCharacterSelect,
    createEntitySnapshot: createCharacterListEntitySnapshot,
    getEntitiesList,
    getPageEntities: getCharacterListPageEntities,
    createPageRenderPlan: createCharacterListPageRenderPlan,
    createBulkDeletePagePlan: createCharacterBulkDeletePagePlan,
    createDeleteReconcilePlan: createCharacterDeleteReconcilePlan,
    shouldSuppressReprint: shouldSuppressCharacterDeleteListReprintState,
    getPanelState: createCharacterLibraryPanelStateSnapshot,
    renderPanel: renderCharacterListPageReact,
    emit: () => eventSource.emit(event_types.CHARACTER_PAGE_LOADED),
    afterRender: () => favsToHotswap(),
    afterPrint: () => { void syncReactCharacterLibraryToolbarState(); },
    getListElement: () => document.getElementById('rm_print_characters_block'),
    isBogusFolderOpen,
});
const {
    printCharacters,
    requestCharacterListPage,
    renderCharacterListPage,
    getCharacterListCurrentPage,
    getCharacterListCurrentPageSize,
    reconcileCharacterListAfterDelete,
} = characterListPublication;

export {
    printCharacters,
    characterToEntity,
    tagToEntity,
    getEntitiesList,
};

function resetCharacterLibraryPanelForPerf() {
    const listElement = document.getElementById('rm_print_characters_block');
    if (!listElement) {
        throw new Error('Character list element is unavailable.');
    }

    clearCharacterLibraryPanelProps();
}

function getPerfInteractionTrace() {
    return globalThis.__emberDeskPerf?.interactionTrace ?? null;
}

function markPerfInteractionMetric(name, value) {
    const trace = getPerfInteractionTrace();
    if (!trace || typeof value !== 'number' || !Number.isFinite(value)) {
        return;
    }

    trace.metrics[name] = Math.round(value * 100) / 100;
}

const startupProfile = globalThis.__emberDeskStartup ??= {
    stages: [],
    marks: [],
};
startupProfile.scriptModuleStartMs = roundStartupTime(performance.now());
markStartup('script:module-start');

function roundStartupTime(value) {
    return Math.round(value * 100) / 100;
}

function markStartup(name, details = {}) {
    startupProfile.marks.push({
        name,
        timeMs: roundStartupTime(performance.now()),
        ...details,
    });
}

function pushStartupStage(name, startTimeMs, endTimeMs, error = null) {
    startupProfile.stages.push({
        name,
        startTimeMs: roundStartupTime(startTimeMs),
        endTimeMs: roundStartupTime(endTimeMs),
        durationMs: roundStartupTime(endTimeMs - startTimeMs),
        error,
    });
}

async function measureStartupStage(name, fn) {
    const startTimeMs = performance.now();

    try {
        const result = await fn();
        pushStartupStage(name, startTimeMs, performance.now());
        return result;
    } catch (error) {
        pushStartupStage(name, startTimeMs, performance.now(), String(error?.message ?? error));
        throw error;
    }
}

export {
    isOdd,
    countOccurrences,
    renderTemplate,
    itemizedPrompts,

    system_messages,
    system_message_types,
    sendSystemMessage,
    getSystemMessageByType,
    event_types,
    eventSource,
    /** @deprecated Use setCharacterSettingsOverrides instead. */
    setCharacterSettingsOverrides as setScenarioOverride,
    /** @deprecated Use appendMediaToMessage instead. */
    appendMediaToMessage as appendImageToMessage,
    /** @deprecated Use getMaxPromptTokens instead. */
    getMaxPromptTokens as getMaxContextSize,
};

// Configure toast library:
toastr.options = {
    positionClass: 'toast-top-center',
    closeButton: false,
    progressBar: false,
    showDuration: 250,
    hideDuration: 250,
    timeOut: 4000,
    extendedTimeOut: 10000,
    showEasing: 'linear',
    hideEasing: 'linear',
    showMethod: 'fadeIn',
    hideMethod: 'fadeOut',
    escapeHtml: true,
    onHidden: function () {
        // If we have any dialog still open, the last "hidden" toastr will remove the toastr-container. We need to keep it alive inside the dialog though
        // so the toasts still show up inside there.
        fixToastrForDialogs();
    },
};

// Run once during startup
toastr.subscribe(function (args) {
    if (args.state !== 'visible') {
        return;
    }

    const container = toastr.native.getContainer(args.options, false);
    if (!container) {
        return;
    }

    // toastr has already inserted the element at this point
    const toast = args.options.newestOnTop
        ? container.firstElementChild
        : container.lastElementChild;
    if (!toast) return;

    // Meaning of "clickable":
    // Interactable unless tapToDismiss was explicitly false
    const isInteractable = args.options.tapToDismiss !== false;
    toast.classList.toggle('interactable', isInteractable);
    if (isInteractable) {
        toast.setAttribute('title', t`Tap to close`);
    } else {
        toast.removeAttribute('title');
        toast.classList.add('toast-non-interactable');
    }
});

initializeCharacterGroupOverlay();

// Markdown converter
export let mesForShowdownParse; //intended to be used as a context to compare showdown strings against

// array for prompt token calculations

export const neutralCharacterName = 'Assistant';
/** @type {ChatMessage[]} */


let chatSaveTimeout;
let importFlashTimeout;


const deferredStartup = createDeferredWorkspaceStartup({
    fetchVersion: async () => (await fetch('/version')).json(),
    setClientVersion: version => { CLIENT_VERSION = version; },
    measure: measureStartupStage,
    initCoreFeatures: () => initCoreFeatures(),
    notifyCoreFailure: () => toastr.error(t`Built-in features could not be loaded right now.`, t`Startup failed`),
    logError: (message, error) => console.error(message, error),
    requestIdle: callback => requestIdleCallback(callback),
    ensureWorldInfo: () => ensurePanel('world-info-body'),
});


let saveCharactersPage = 0;
export const default_avatar = 'img/ai4.png';
export const comment_avatar = 'img/quill.png';
export let CLIENT_VERSION = 'EmberDesk:UNKNOWN:dev'; // For Horde header

// Character export popup DOM adapter (Popper, controller, trigger and target
// state) is owned by app/lib/characters and exposed through the compiled
// characters entry; the controller service remains the single state machine.
const characterExportPopupAdapter = createCharacterExportPopupAdapter({
    document,
    HTMLElement,
    Popper,
    createExportPopupController: (...args) => optionsMenuModuleRef.createExportPopupController(...args),
    getCharacters: () => characters,
    getThisChid: () => this_chid,
});
const {
    closeCharacterExportPopup,
    toggleCharacterExportPopup,
    getVisibleCharacterExportTrigger,
} = characterExportPopupAdapter;

// Saved here for performance reasons

const chatRoot = document.getElementById('chat');
export const chatElement = chatRoot;

/** @type {ChatMetadata} */
// Retired: prompt itemization storage kept as an inert array for the extension-facing shell contract.
const itemizedPrompts = [];


const chatMetadataSessions = new WeakMap();
function getChatMetadataSession(metadata) {
    if (!chatMetadataSessions.has(metadata)) chatMetadataSessions.set(metadata, {});
    return chatMetadataSessions.get(metadata);
}

// Chat metadata is deliberately retained as-is; only the active visual override is read here.
eventSource.on(event_types.CHAT_CHANGED, applyActiveBackground);
eventSource.on(event_types.CHAT_CHANGED, closeChatMemoryPanel);


/** @type {ReturnType<typeof import('../app/lib/dialogue-service').getWorkspaceBulkDeleteController> | undefined} */
let bulkDeleteController;
let isCharacterDeleteReconcileInProgress = false;
let characterDeleteReconcileGeneration = 0;
let currentCharacterListPageEntities = [];
let currentCharacterListEntitySnapshot = null;
let fav_ch_checked = false;


export let charDragDropHandler = null;

/** @type {debounce_timeout} The debounce timeout used for chat/settings save. debounce_timeout.long: 1.000 ms */
export const DEFAULT_SAVE_EDIT_TIMEOUT = debounce_timeout.relaxed;
/** @type {debounce_timeout} The debounce timeout used for printing. debounce_timeout.quick: 100 ms */
export const DEFAULT_PRINT_TIMEOUT = debounce_timeout.quick;

export let saveSettingsDebounced;
installWorkspaceRuntimeCommands({
    saveSettingsDebounced: (...args) => saveSettingsDebounced(...args),
    stopGeneration: () => stopGeneration(),
});
installWorkspaceRuntimeAccessors({
    getChat: () => chat,
    getChatMetadata: () => chat_metadata,
    getCharacters: () => characters,
    getCharacterIndex: () => this_chid,
    displayPastChats: (...args) => displayPastChats(...args),
    importCharacterChat: (...args) => importCharacterChat(...args),
    renderMarkdown: text => converter.makeHtml(text),
    substituteParams: (...args) => substituteParams(...args),
    getCurrentChatId: () => getCurrentChatId(),
    formatMessage: (...args) => messageFormatting(...args),
    reloadCurrentChat: () => reloadCurrentChat(),
    getMaxPromptTokens: (...args) => getMaxPromptTokens(...args),
    getMaxContextTokens: () => getMaxContextTokens(),
    getMaxResponseTokens: () => getMaxResponseTokens(),
    getUserName: () => name1,
    getCharacterName: () => name2,
    getCharacterCardFieldsLazy: (...args) => getCharacterCardFieldsLazy(...args),
    getGeneratingApi: () => getGeneratingApi(),
    getGeneratingModel: (...args) => getGeneratingModel(...args),
    getMainApi: () => main_api,
    processDroppedFiles: (...args) => processDroppedFiles(...args),
    addOneMessage: (...args) => addOneMessage(...args),
    setSendButtonState: value => setSendButtonState(value),
    saveChatConditional: (...args) => saveChatConditional(...args),
});
export const saveCharacterDebounced = createCharacterSaveScheduler(debounce, createOrEditCharacter, DEFAULT_SAVE_EDIT_TIMEOUT);

/**
 * Prints the character list in a debounced fashion without blocking, with a delay of 100 milliseconds.
 * Use this function instead of a direct `printCharacters()` whenever the reprinting of the character list is not the primary focus.
 *
 * The printing will also always reprint all filter options of the global list, to keep them up to date.
 */
export const printCharactersDebounced = debounce(() => { printCharacters(false); }, DEFAULT_PRINT_TIMEOUT);


/**
 * Replay stored startup settings into a deferred panel's DOM after it loads.
 */
function _replayWorldInfoSettings() {
    applyWorldInfoNativeToolbarPresentation(document.querySelector('[data-deferred-panel="world-info-body"]'));
    applyWorldInfoNativeEditorPresentation(document.querySelector('#entry_edit_template'));
    initWorldInfo();
    rehydrateWorldInfoPanel({ resetEmptyEditor: false });
    void mountReactMainChatMessageListPanel();
}


export function getCurrentChatId() {
    return chatOperations.getCurrentChatId(characters, this_chid);
}

export const depth_prompt_depth_default = 4;
export const depth_prompt_role_default = 'system';


/**
 * The type of the right menu
 * @typedef {'characters' | 'character_edit' | 'create' | '' } MenuType
 */

/**
 * The type of the right menu that is currently open
 * @type {MenuType}
 */
export let selected_button = ''; //which button pressed

//animation right menu
export const ANIMATION_DURATION_DEFAULT = 125;
export let animation_duration = ANIMATION_DURATION_DEFAULT;
export let animation_easing = 'ease-in-out';


export const isGenerating = () => is_send_press;


/** @type {string} */

/** @type {number|undefined} */
let this_edit_mes_id = undefined;

const backgroundSettingsController = createBackgroundSettingsController(document);
export let background_settings = backgroundSettingsController.getSettings();
export function loadBackgroundSettings(settingsValue) {
    background_settings = backgroundSettingsController.load(settingsValue?.background);
    applyActiveBackground();
    return background_settings;
}
function applyActiveBackground() {
    return backgroundSettingsController.apply(chat_metadata);
}
//css


export { getRequestHeaders } from './scripts/request-context.js';


/** The tag of the active character. (NOT the id) */
export let active_character = '';

initializeEntitiesFilter(printCharactersDebounced);

export function getSlideToggleOptions() {
    return {
        miliseconds: animation_duration * 1.5,
        transitionFunction: animation_duration > 0 ? 'ease-in-out' : 'step-start',
    };
}



/**
 * Pings the STserver to check if it is reachable.
 * @returns {Promise<boolean>} True if the server is reachable, false otherwise.
 */
export async function pingServer() {
    try {
        const result = await fetch('api/ping', {
            method: 'POST',
            headers: getRequestHeaders({ omitContentType: true }),
        });

        if (!result.ok) {
            return false;
        }

        return true;
    } catch (error) {
        console.error('Error pinging server', error);
        return false;
    }
}

function installWorkspaceUiContexts(workspace) {
        optionsMenuModuleRef = workspace;

        installChatRecovery(workspace);

        installOpenAIContext({
            get abortStatusCheck() { return settingsOwner.getAbortStatusCheck(); },
            get main_api() { return main_api; },
            get name1() { return name1; },
            get name2() { return name2; },
            get extension_prompt_roles() { return extension_prompt_roles; },
            get extension_prompt_types() { return extension_prompt_types; },
            get system_message_types() { return system_message_types; },
            getExtensionPrompt: (...args) => getExtensionPrompt(...args),
            getExtensionPromptMaxDepth: (...args) => getExtensionPromptMaxDepth(...args),
            getMediaDisplay: (...args) => getMediaDisplay(...args),
            getMediaIndex: (...args) => getMediaIndex(...args),
            saveSettingsDebounced: (...args) => saveSettingsDebounced(...args),
            setOnlineStatus: (...args) => setOnlineStatus(...args),
            substituteParams: (...args) => substituteParams(...args),
            withGeneratingModel: (...args) => withGeneratingModel(...args),
        });
        installPresetManagerContext({
            get main_api() { return main_api; },
            get characters() { return characters; },
            get this_chid() { return this_chid; },
            saveSettings: (...args) => saveSettings(...args),
        });
        installPromptManagerDomain(workspace.createPromptManagerDomain, (...args) => substituteParams(...args));
        installToolBindingsServiceFactory(workspace.createToolBindingsService);

}

const chatCompatibility = chatDomain.createChatCompatibilityBindings({
    document,
    Element,
    DragAndDropHandler,
    HTMLInputElement,
    openAlternateGreetings,
    loadEarlierChatMessages,
    getCharacterLibraryPopup: node => Popup.util.popups.find(popup => popup.dlg.contains(node)),
    openCharacterLibrary: openWorkspaceShellCharacterLibrary,
    runHistoryRowCommand,
});

export async function startWorkspaceRuntime(commitPanels, revealWorkspace) {
    const workspace = await prepareWorkspaceRuntime({
        measure: measureStartupStage,
        initLocales: () => initLocales(),
        loadPanels: loadWorkspacePanelsModule,
        commitPanels: panels => commitPanels(getWorkspacePanelProps(panels)),
        bindCharacterCardDrop: () => { charDragDropHandler = characterCompatibility.bindCharacterCardDrop(); }, initCharacterSearch, bindMessageEditAutofit,
        initMessageActions: () => {
            mainChatMessageActionsController = createChatMessageActionsController(document, {
                getExpandMessageActions: () => false,
                animationDuration: animation_duration,
                animationEasing: animation_easing,
                onReactOwnedOutsideClick: () => { runMainChatVisibleMessageActionsShellAction({ kind: 'close' }); },
                onStateChanged: () => { void mountReactMainChatMessageListPanel(); },
            });
            mainChatMessageActionsController.init();
        },
        bindCharacterControls: characterCompatibility.bindCharacterControls,
        bindAvatarPreview: () => bindMessageAvatarPreview({ getCharacters: () => characters, getDuration: () => animation_duration }),
        bindChatActions: chatCompatibility.bindChatActions, bindHistoryDrop: chatCompatibility.bindHistoryDrop,
        on: (event, handler) => eventSource.on(event, handler),
        events: { chatChanged: event_types.CHAT_CHANGED, chatRenamed: event_types.CHAT_RENAMED, chatLoaded: event_types.CHAT_LOADED, messageReceived: event_types.MESSAGE_RECEIVED, moreMessagesLoaded: event_types.MORE_MESSAGES_LOADED, userMessageRendered: event_types.USER_MESSAGE_RENDERED },
        currentAvatar: () => characters[this_chid]?.avatar ?? null,
        setDraft: setComposerDraftContext, renameDraft: renameComposerDraftContext,
        syncSession: replace => syncWorkspaceSessionFromRuntime({ replace }),
        syncChrome: syncReactWorkspaceShellChromeState,
        mountChat: () => { void mountReactMainChatMessageListPanel(); },
        registerBeforeUnload: handler => window.addEventListener('beforeunload', handler),
        cancelTts: () => cancelTtsPlay(),
        stopStreaming: () => {
            if (streamingProcessor) {
                console.log('Page reloaded. Aborting streaming...');
                streamingProcessor.onStopStreaming();
            }
        },
    });
    await initializeWorkspace({
        measure: measureStartupStage,
        mark: markStartup,
        loadCsrfToken,
        initializeUi: () => initializeWorkspaceUi({
            installPopupRuntime: () => installPopupRuntime(workspace.createPopupRuntime),
            installContexts: () => installWorkspaceUiContexts(workspace),
            bindNumericInputWheel,
            bindDismissal: () => bindWorkspacePanelDismissal({
                page: document, ElementType: Element,
                createExportDismissal: () => workspace.createExportPopupDismissal({
                    isOpen: () => characterExportPopupAdapter.getExportPopupOpen(),
                    close: restoreFocus => closeCharacterExportPopup({ restoreFocus }),
                }),
                getDrawerService: () => workspaceDrawerService,
            }),
            initStandaloneMode, patchMarkdownProcessor, addDOMPurifyHooks, reloadMarkdownProcessor, applyBrowserFixes,
        }),
        initSecrets,
        readSecretState,
        registerCoreModules: () => {
            initChatUtilities(workspace.mergeAttachmentFiles);
            initOpenAI();
        },
        initPresetManager,
        initSystemMessages,
        loadSettings: getSettings,
        bindPostSettingsUi: () => {
            initKeyboard();
            initDynamicStyles();
            initTags();
            initBranchUI();
        },
        loadCharacters: () => characterListLifecycle.refresh({ required: true }),
        initTokenizers,
        hydrateFeatureModules: () => {
            bindMainChatMessageListBridgeObservers();
            initMacroAutoComplete();
            registerPanelHook('world-info-body', _replayWorldInfoSettings);
            initWorldInfo();
            initRossMods({ openWorkspaceShellSettings, drawerService: workspaceDrawerService });
            initBulkEdit();
            initReasoning();
            initChatMemory();
        },
        lateFeatureInit: () => {
            initCustomSelectedSamplers();
            initAccessibility();
            initFrontendFrameController();
            addDebugFunctions();
        },
        emitAppInitialized: () => eventSource.emit(event_types.APP_INITIALIZED),
        fixViewport: () => fixViewport(delay),
    });
    await completeWorkspaceStartup({
        registerBeforeUnload: handler => window.addEventListener('beforeunload', handler),
        shouldWarnBeforeUnload: () => isChatSaving || this_edit_mes_id >= 0,
        reveal: revealWorkspace,
        measure: measureStartupStage,
        emitAppReady: () => eventSource.emit(event_types.APP_READY),
        startRealtime: () => characterListLifecycle.startRealtime(),
        hydrateRoute: () => completeWorkspaceRouteHydration(String(settingsOwner.getOnlineStatus() ?? 'no_connection')),
        recordReadyTime: () => { startupProfile.appReadyAtMs = roundStartupTime(performance.now()); },
        mark: markStartup,
        defer: callback => queueMicrotask(callback),
        startDeferred: deferredStartup.start,
    });
}


export function cancelStatusCheck(reason = 'Manually cancelled status check') {
    settingsLifecycle.cancelStatusCheck(new AbortReason(reason));
}

/**
 * Sets the duration of JS animations.
 * @param {number} ms Duration in milliseconds. Resets to default if null.
 */
export function setAnimationDuration(ms = null) {
    animation_duration = ms ?? ANIMATION_DURATION_DEFAULT;
    // Set CSS variable to document
    document.documentElement.style.setProperty('--animation-duration', `${animation_duration}ms`);
}

const TAB_ACTIVE_CHARACTER_STORAGE_KEY = 'emberdesk:tab-active-character';

function readTabActiveCharacter() {
    try {
        const value = globalThis.sessionStorage?.getItem(TAB_ACTIVE_CHARACTER_STORAGE_KEY);
        return value === null ? undefined : value;
    } catch {
        return undefined;
    }
}

function writeTabActiveCharacter(value) {
    try {
        globalThis.sessionStorage?.setItem(TAB_ACTIVE_CHARACTER_STORAGE_KEY, value ? String(value) : '');
    } catch {
        // Ignore restricted sessionStorage access
    }
}

/**
 * Sets the currently active character
 * @param {object|number|string} [entityOrKey] - An entity with id property (character or tag), or directly an id or tag key. If not provided, the active character is reset to `null`.
 */
export function setActiveCharacter(entityOrKey) {
    const hasEntity = entityOrKey !== undefined && entityOrKey !== null && entityOrKey !== '';
    active_character = hasEntity ? getTagKeyForEntity(entityOrKey) : null;
    writeTabActiveCharacter(active_character);
}

/**
 * Switches the currently selected character to the one with the given ID. (character index, not the character key!)
 *
 * If the character ID doesn't exist or if the chat is being saved, this function does nothing.
 * If the character is different from the currently selected one, it will clear the chat and reset the selected character.
 * @param {number} id The ID of the character to switch to.
 * @param {object} [options] Options for the switch.
 * @param {boolean} [options.switchMenu=true] Whether to switch the right menu to the character edit menu if the character is already selected.
 * @returns {Promise<void>} A promise that resolves when the character is switched.
 */
export async function selectCharacterById(id, options) {
    return selectCharacterInLifecycle(id, options);
}

/**
 * Patches a visible character row in place for a narrow set of safe metadata updates.
 * Returns true if patched, false if the row is not visible or conditions are not met.
 * @param {string|number} chid Character index
 * @param {object} patch Patch object with optional fields: fav, avatar, avatarTitle, description, tags, auxField
 * @returns {boolean}
 */
export function updateCharacterRow(chid, patch) {
    const character = characters[chid];
    if (!character || !document.getElementById(`CharID${chid}`)) return false;
    if (entitiesFilter.hasAnyFilter() || isBogusFolderOpen()) return false;
    if ('fav' in patch) {
        character.fav = patch.fav === true || patch.fav === 'true';
        if (character.data?.extensions) character.data.extensions.fav = character.fav;
    }
    if ('avatar' in patch) character.avatar = patch.avatar;
    if (character.data && 'description' in patch) character.data.creator_notes = patch.description;
    if (character.data && 'auxField' in patch) character.data.character_version = patch.auxField;
    void syncReactCharacterLibraryToolbarState().then(() => favsToHotswap());
    return true;
}

/**
 * Prints the global character list, optionally doing a full refresh of the list
 * Use this function whenever the reprinting of the character list is the primary focus, otherwise using `printCharactersDebounced` is preferred for a cleaner, non-blocking experience.
 *
 * The printing will also always reprint all filter options of the global list, to keep them up to date.
 *
 * @param {boolean} fullRefresh - If true, the list is fully refreshed and the navigation is being reset
 */
/** Checks the state of the current search, and adds/removes the search sorting option accordingly */
function verifyCharactersSearchSortRule() {
    const searchTerm = entitiesFilter.getFilterData(FILTER_TYPES.SEARCH);
    const selector = /** @type {HTMLSelectElement|null} */ (document.getElementById('emberdesk-react-character-sort'));
    if (optionsMenuModuleRef?.updateCharacterSearchSort(selector, searchTerm, { field: power_user.sort_field, order: power_user.sort_order })) {
        if (selector) flashHighlight(selector);
    }

    // Keep the late-mount legacy update call, but the React owner value now
    // comes from canonical settings rather than from the select's options.
    updateCharacterLibraryToolbarStateOwner({ sortValue: getSelectedCharacterLibrarySortValue() });
    void syncReactCharacterLibraryToolbarState();
}

export function getCharacterSource(chId = this_chid) {
    return getCharacterSourceFromCard(characters, chId);
}

const characterQueries = createCharacterQueries({
    getHeaders: getRequestHeaders,
    sanitizeName: name => DOMPurify.sanitize(name),
    fallbackChat: name => `${name} - ${humanizedDateTime()}`,
    parseList: parseCharacterLibraryFetchResponse,
});

export const { fetchAllCharactersDataOnly } = characterQueries;

function preserveLoadedCharacterChat(character) {
    const activeCharacter = characters[this_chid];
    // Preserve the requested target until its metadata has loaded successfully.
    if (activeCharacter?.avatar === character.avatar
        && (chat_metadata.integrity || shouldPreserveCharacterChatTarget(activeCharacter.avatar, activeCharacter.chat))) {
        character.chat = activeCharacter.chat;
    }
}

const characterListLifecycle = createCharacterListLifecycle({
    getCharacters: () => characters,
    getActiveAvatar: () => this_chid !== undefined ? characters[this_chid]?.avatar : null,
    preserveLoadedCharacterChat,
    prepareChatTransition: () => prepareChatTransition(),
    warnMissingActive: () => Popup.show.text(t`ERROR: The active character is no longer available.`, t`The page will be refreshed to prevent data loss. Press "OK" to continue.`),
    reload: () => location.reload(),
    setCharacterId,
    publishSnapshotEvent: () => document.dispatchEvent(new Event('emberdesk:character-library-snapshot')),
    selectCharacterById,
    printCharacters,
    reconcileAfterDelete: reconcileCharacterListAfterDelete,
    markMetric: markPerfInteractionMetric,
    fetchSnapshot: fetchAllCharactersDataOnly,
    replaceCharacters: nextCharacters => charactersOwner.replaceCharacters(nextCharacters),
    removeCharacters: deletedAvatars => charactersOwner.removeCharactersByAvatar(deletedAvatars),
    clearState: () => charactersOwner.clearCharacters(),
    isRealtimeRefreshBlocked: () => characterGroupOverlay.isRealtimeRefreshBlocked,
    warnOverflow: () => Popup.show.text(t`Character data length limit reached`, t`To resolve this, set "performance.lazyLoadCharacters" to "true" in config.jsonc and restart the server.`),
});

export function publishCharacterLibrarySnapshot(snapshot) {
    return characterListLifecycle.publish(snapshot);
}

installCharacterReadPorts({
    readCharacter: avatar => characterQueries.readCharacter(avatar),
    refreshCharacters: (...args) => characterListLifecycle.refresh(...args),
    preserveLoadedCharacterChat,
    replaceCharacterAt: (index, character) => charactersOwner.replaceCharacterAt(index, character),
    getCharacters: () => characters,
    getCharacterId: () => this_chid,
    warnCharacterMissingFromList: avatar => toastr.error(t`Character ${avatar} not found in the list`, t`Error`, { timeOut: 5000, preventDuplicates: true }),
});

async function replaceCurrentChat(isCurrent) {
    const avatar = characters[this_chid]?.avatar;
    const file = characters[this_chid]?.chat;
    const account = getCurrentUserHandle();
    if (!avatar || !isCurrent()) return;

    const chatsResponse = await fetch('/api/characters/chats', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ avatar_url: avatar }),
    });

    const chats = chatsResponse.ok ? Object.values(await chatsResponse.json()) : null;
    if (!isCurrent()) return;
    const session = getChatSessionVersion();
    if (await clearChat({ clearData: true, isCurrent }) === false) return;
    const character = characters[this_chid];
    if (getChatSessionVersion() !== session + 1 || getCurrentUserHandle() !== account
        || character?.avatar !== avatar || character.chat !== file) return;
    setChatMetadata({});

    if (chats) {
        chats.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));

        if (chats.length && typeof chats[0] === 'object') {
            // pick existing chat
            characters[this_chid].chat = chats[0].file_name.replace('.jsonl', '');
            const chatField = document.getElementById('selected_chat_pole');
            if (chatField) chatField.value = characters[this_chid].chat;
            saveCharacterDebounced();
            await getChat();
        } else {
            // start new chat
            characters[this_chid].chat = `${name2} - ${humanizedDateTime()}`;
            const chatField = document.getElementById('selected_chat_pole');
            if (chatField) chatField.value = characters[this_chid].chat;
            saveCharacterDebounced();
            await getChat();
        }
    }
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

function clearGenerationAutoRecoveryStatus(messageId) {
    setMainChatMessageUiState(messageId, {
        recoveryStatus: null,
        recoveryStage: null,
        failureNoticeVisible: false,
    });
}

function showGenerationAutoRecoveryStatus(messageId, status, recoveryStage = 'primary') {
    setMainChatMessageUiState(messageId, {
        recoveryStatus: String(status ?? ''),
        recoveryStage: recoveryStage === 'fallback' ? 'fallback' : 'primary',
        failureNoticeVisible: false,
    });
}

function clearGenerationAttemptMessage(messageId) {
    const message = chat[messageId];
    if (message && !message.is_user && !message.is_system) {
        message.mes = '';
        if (message.extra) {
            delete message.extra.reasoning;
            delete message.extra.reasoning_duration;
            delete message.extra.token_count;
            delete message.extra.time_to_first_token;
        }
    }

    clearMainChatMessageUiState(messageId);
    void mountReactMainChatMessageListPanel();
}

function isAssistantRecoveryMessageId(messageId) {
    const message = chat[messageId];
    return typeof messageId === 'number' && messageId >= 0 && message && !message.is_user && !message.is_system;
}

async function replaceAssistantRecoveryMessage(messageId, options) {
    return replaceGenerationRecoveryMessage(messageId, {
        ...options,
        render() {
            scheduleMainChatMessageListPanelRefresh();
        },
    });
}

function getGenerationLifecycleStatusLabels() {
    return {
        primaryRetry: t`正在重试`,
        fallback: t`正在使用备用服务商`,
    };
}

function showGenerationFailureRecovery(messageId) {
    setMainChatMessageUiState(messageId, {
        recoveryStatus: null,
        recoveryStage: null,
        failureNoticeVisible: true,
    });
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

/**
 * Cancels the debounced chat save if it is currently pending.
 */
export function cancelDebouncedChatSave() {
    chatSaveGuard.cancelDebouncedChatSave();
}


export async function deleteLastMessage() {
    return await deleteLastMessageService();
}

/** Deletes a message, optionally asking for confirmation. */
export async function deleteMessage(id, askConfirmation = false) {
    return await deleteMessageService(id, askConfirmation);
}

export const reloadChatMutex = new SimpleMutex(reloadCurrentChatUnsafe);
export const reloadCurrentChat = reloadChatMutex.update.bind(reloadChatMutex);

/**
 * Reloads the current chat unsafely, without mutex protection.
 * Use `reloadCurrentChat` instead to ensure thread safety.
 * @returns {Promise<void>} A promise that resolves when the chat is reloaded.
 */
export async function reloadCurrentChatUnsafe() {
    return reloadOperations.reloadCurrentChatUnsafe();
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
 * Send the message currently typed into the chat box.
 */
export function sendTextareaMessage(composerSubmission = getComposerSnapshot()) {
    return mainChatVisibleGenerationMutex.update(composerSubmission);
}

async function submitComposerMessage(composerSubmission) {
    return generationDispatch.submitComposerMessage(composerSubmission);
}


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
export { activateSendButtons, deactivateSendButtons };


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
 * @typedef {object} GenerateRawParams
 * @prop {string | object[]} [prompt] Prompt to generate a message from. Can be a string or an array of chat-style messages, i.e. [{role: '', content: ''}, ...]
 * @prop {string} [api] API to use. Main API is used if not specified.
 * @prop {boolean} [instructOverride] Deprecated no-op kept for compatibility (instruct mode retired).
 * @prop {boolean} [quietToLoud] true to generate a message in system mode, false to generate a message in character mode
 * @prop {string} [systemPrompt] System prompt to use.
 * @prop {number} [responseLength] Maximum response length. If unset, the global default value is used.
 * @prop {boolean} [trimNames] Whether to allow trimming "{{user}}:" and "{{char}}:" from the response.
 * @prop {string} [prefill] An optional prefill for the prompt.
 * @prop {JsonSchema} [jsonSchema] JSON schema to use for the structured generation. Usually requires a special instruction.
 */

/**
 * Generates a raw data object using the provided prompt.
 * This used to be part of `generateRaw`, but separating it out allows extensions to access other data such as reasoning message.
 * @param {GenerateRawParams} params Parameters for generating a message
 * @returns {Promise<object | string>} Raw API response data, or a JSON string extracted from the response when `jsonSchema` is provided.
 */
/**
 * Generates a message using the provided prompt.
 * If the prompt is an array of chat-style messages and not using chat completion, it will be converted to a text prompt.
 * @param {GenerateRawParams} params Parameters for generating a message
 * @returns {Promise<string>} Generated output: a cleaned-up message string when `jsonSchema` is not provided, or an extracted JSON string conforming to `jsonSchema` when it is.
 */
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

/**
 * @typedef {object} JsonSchema
 * @property {string} name Name of the schema.
 * @property {object} value JSON schema value.
 * @property {string} [description] Description of the schema.
 * @property {boolean} [strict] If true, the schema will be used in strict mode, meaning that only the fields defined in the schema will be allowed.
 * @property {boolean} [returnInvalid] If true, a string that can't be parsed as a JSON will be returned as is, instead of an empty object.
 *
 * @typedef {object} GenerateOptions
 * @property {boolean} [automatic_trigger] If the generation was triggered automatically.
 * @property {boolean} [force_name2] If a char name should be forced to add to the prompt's last line (Text Completion, non-Instruct only).
 * @property {string} [quiet_prompt] A system instruction to use for the quiet prompt.
 * @property {boolean} [quietToLoud] Whether the system instruction should be sent in background (quiet) or a foreground (loud) mode.
 * @property {boolean} [skipWIAN] Skip adding World Info and Author's Note to the prompt.
 * @property {AbortSignal} [signal] Abort signal to cancel the generation. If not provided, will create a new AbortController.
 * @property {string} [quietImage] Image URL to use for the quiet prompt (defaults to empty string)
 * @property {string} [quietName] Name to use for the quiet prompt (defaults to "System:")
 * @property {number} [depth] Recursion depth for the generation. Used to prevent infinite loops in tool calls.
 * @property {JsonSchema} [jsonSchema] JSON schema to use for the structured generation. Usually requires a special instruction.
 * @property {(result: string, ownsRun: () => boolean) => Promise<void>} [onOwnedCompletion] Internal completion hook for quiet publication.
 */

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

function syncWorkspaceConnectivityBanner() {
    const actions = document.getElementById('chat_reply_actions');
    if (!actions) return;
    const status = workspaceConnectivity.getState();
    const reconnecting = workspaceGeneration.reconnecting();
    const visible = status !== 'online' || reconnecting;
    let badge = /** @type {HTMLOutputElement | null} */ (document.getElementById('workspace_connectivity_status'));
    if (!visible) {
        if (badge) badge.hidden = true;
        return;
    }
    if (!badge) {
        badge = document.createElement('output');
        badge.id = 'workspace_connectivity_status';
        badge.setAttribute('aria-live', 'polite');
        actions.appendChild(badge);
    }
    badge.textContent = status === 'offline'
        ? t`Connection lost — waiting to reconnect…`
        : t`Reconnecting session…`;
    badge.hidden = false;
}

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
        const source = new EventSource(`/api/chats/generation/${encodeURIComponent(id)}/events`);
        let watchdog;
        let closed = false;
        const stopWatchdog = () => {
            if (watchdog !== undefined) {
                clearTimeout(watchdog);
                watchdog = undefined;
            }
        };
        const resetWatchdog = () => {
            stopWatchdog();
            if (closed) return;
            watchdog = setTimeout(() => {
                if (closed) return;
                closed = true;
                source.close();
                workspaceConnectivity.notifyDisconnect();
                listener({ type: 'disconnected' });
            }, 45_000);
        };
        resetWatchdog();
        source.addEventListener('ping', () => {
            resetWatchdog();
            listener({ type: 'ping' });
        });
        for (const type of ['snapshot', 'delta', 'step', 'invocation', 'terminal']) {
            source.addEventListener(type, event => {
                resetWatchdog();
                listener(JSON.parse(event.data));
            });
        }
        source.addEventListener('error', () => {
            if (!closed && source.readyState === EventSource.CLOSED) {
                closed = true;
                stopWatchdog();
                workspaceConnectivity.notifyDisconnect();
                listener({ type: 'disconnected' });
            }
        });
        return () => {
            closed = true;
            stopWatchdog();
            source.close();
        };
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

let workspaceRealtime = null;
let lastWorkspaceConnectivityState = 'online';
const workspaceConnectivity = createWorkspaceConnectivityController({
    ping: async signal => {
        const response = await fetch('/api/ping', { cache: 'no-cache', signal });
        return response.ok;
    },
    refreshCsrf: () => refreshCsrfToken(),
    resyncGeneration: () => usesWorkspaceGeneration()
        ? workspaceGeneration.resync(getCurrentChatGenerationTarget())
        : Promise.resolve(false),
    retryPendingChats: () => retryPendingChatOperations(),
    isGenerationReconnecting: () => workspaceGeneration.reconnecting(),
    onStatusChange: () => {
        syncWorkspaceConnectivityBanner();
        const nextState = workspaceConnectivity.getState();
        if (lastWorkspaceConnectivityState !== 'online' && nextState === 'online') {
            workspaceRealtime?.reconnect?.();
        }
        lastWorkspaceConnectivityState = nextState;
    },
});
workspaceConnectivity.start();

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

const captureWorkspaceWorldRuntime = activations => captureWorkspaceWorldRuntimeWithPorts(activations, extension_prompts, getExtensionPromptByName);

function ownsWorkspaceComposer(snapshot) {
    const current = getComposerSnapshot();
    return current.contextKey === snapshot.contextKey && current.contextRevision === snapshot.contextRevision;
}

function flushWorkspaceGenerationSettings() {
    cancelDebounce(saveSettingsDebounced);
    return saveSettings(0, { strict: true });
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
    clearEditId: () => { this_edit_mes_id = undefined; },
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
installGenerationCompatFacade(generationCaller, generationDispatch, {
    mainApi: () => main_api,
    abortController: () => abortController,
    streamingProcessor: () => streamingProcessor,
    sendOpenAIRequest: (...args) => sendOpenAIRequest(...args),
});

//MARK: Generate() ends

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

// Character greeting selection remains owned by character selection.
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
    return Boolean(optionsMenuModuleRef?.updateOptionsMenuState?.({ canRegenerate: Boolean(canRegenerate) }));
}

function hasContinuableReply() { return generationDispatch.hasContinuableReply(); }
function canContinueLastReply() { return generationDispatch.canContinueLastReply(); }
function continueLastReply() { return generationDispatch.continueLastReply(); }

function syncOptionsMenuContinueAvailability() {
    optionsMenuModuleRef?.updateOptionsMenuState({ canContinue: canContinueLastReply() });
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

/**
 * Inserts a user message into the chat history.
 * @param {string} messageText Message text.
 * @param {string} messageBias Message bias.
 * @param {number} [insertAt] Optional index to insert the message at.
 * @param {boolean} [compact] Send as a compact display message.
 * @param {string} [name] Name of the user sending the message. Defaults to name1.
 * @param {string} [avatar] Avatar of the user sending the message. Defaults to user_avatar.
 * @returns {Promise<any>} A promise that resolves to the message when it is inserted.
 */
/**
 * Builds the user message object that sendMessageAsUser would insert, without
 * touching chat state, storage, attachments, or events. Shared by the real
 * send path and the prompt-inspector preview so both produce identical text.
 * @param {string} messageText Raw composer text.
 * @param {string} messageBias Message bias string.
 * @param {object} [options] Options.
 * @param {boolean} [options.compact] Render the message as a compact system-style entry.
 * @param {string} [options.name] Sender name.
 * @returns {Promise<object>} The normalized (but not attached/saved) message.
 */
const userMessageService = createUserMessageService({
    getChat: () => chat,
    getComposerSnapshot,
    regexUserInput: text => getRegexedString(text, regex_placement.USER_INPUT),
    timestamp: getMessageTimeStamp,
    substitute: text => substituteParams(text),
    uuid: uuidv4,
    removeMacros,
    populateAttachment: (message, isCurrent) => populateFileAttachment(message, 'file_form_input', { isCurrent }),
    taint: () => { chat_metadata.tainted = true; },
    save: isCurrent => saveChatConditional(isCurrent),
    emitSent: id => eventSource.emit(event_types.MESSAGE_SENT, id),
    emitRendered: id => eventSource.emit(event_types.USER_MESSAGE_RENDERED, id),
    reload: () => reloadCurrentChat(),
    addMessage: message => addOneMessage(message),
});

export async function buildUserMessage(messageText, messageBias, { compact = false, name = name1 } = {}) {
    return userMessageService.buildUserMessage(messageText, messageBias, { compact, name });
}

export async function sendMessageAsUser(messageText, messageBias, insertAt = null, compact = false, name = name1, { signal } = {}) {
    return userMessageService.sendMessageAsUser(messageText, messageBias, insertAt, compact, name, { signal });
}

/**
 * Gets the maximum context token limit (the full context window size before subtracting response length).
 * @returns {number} The maximum context token limit for the current API.
 */
const promptTokenUtilities = createPromptTokenUtilities(() => ({
    context: main_api == 'openai' ? oai_settings.openai_max_context : max_context,
    response: main_api == 'openai' ? oai_settings.openai_max_tokens : amount_gen,
}));

export function getMaxContextTokens() { return promptTokenUtilities.getMaxContextTokens(); }

/**
 * Gets the maximum response token limit (the max generation/reply length).
 * @returns {number} The maximum response token limit for the current API.
 */
export function getMaxResponseTokens() { return promptTokenUtilities.getMaxResponseTokens(); }

/**
 * Gets the maximum usable prompt size for the current API.
 * @param {number|null} overrideResponseLength Optional override for the response length.
 * @returns {number} Maximum usable prompt size.
 */
export function getMaxPromptTokens(overrideResponseLength = null) { return promptTokenUtilities.getMaxPromptTokens(overrideResponseLength); }


function addChatsSeparator(mesSendString) {
    // chat_start is retired as a data field; the shipped default ('***') is fixed.
    return substituteParams('***\n') + mesSendString;
}

/**
 * Duplicates a character.
 * @param {object} [options={}] - Options
 * @param {string} [options.avatar] - Avatar key of the character to duplicate. Uses current character if not provided.
 * @param {boolean} [options.silent=false] - Whether to skip the confirmation popup
 * @returns {Promise<string>} The avatar key of the duplicated character, or empty string if cancelled/failed
 */
export async function duplicateCharacter(options) {
    return duplicateCharacterInLifecycle(options);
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


export function resetChatState() {
    resetChatStateWithOptions();
}

function resetChatStateWithOptions({ clearCharacters = true } = {}) {
    const nextCharacterName = applyResetChatState({
        currentCharacterId: this_chid,
        neutralCharacterName,
        systemUserName,
        chat,
        safetyChat: SAFETY_CHAT,
        characters,
        setCharacterId,
        clearState: () => charactersOwner.clearCharacters(),
        clearCharacters,
    });
    setCharacterName(nextCharacterName);

    setChatMetadata({});
}

/** @param {'characters' | 'character_edit' | 'create'} value */
export function setMenuType(value) {
    authoringOwner.setMenuType(value);
    // Allow custom CSS to see which menu type is active
    document.getElementById('right-nav-panel').dataset.menuType = menu_type;
}

export function setExternalAbortController(controller) {
    setAbortController(controller);
}

/**
 * Sets a character array index.
 * @param {number|string|undefined} value
 */
export function setCharacterId(value) {
    const previousId = this_chid;
    charactersOwner.setCharacterId(normalizeCharacterId(value, characters));
    if (previousId !== this_chid) authoringOwner.invalidateAuthoringDraft();
}

export function setCharacterName(value) {
    charactersOwner.setCharacterName(value);
    syncTemporaryChatStatus();
}

function setTemporaryChatStatus(isTemporary) {
    const status = document.getElementById('temporary_chat_status');
    if (!status) return;
    status.hidden = !isTemporary;
    status.setAttribute('aria-hidden', String(!isTemporary));
}

function syncTemporaryChatStatus() {
    setTemporaryChatStatus(this_chid === undefined && name2 === neutralCharacterName);
}

/**
 * Sets the API connection status of the application
 * @param {string|'no_connection'} value Connection status value
 */
export function setOnlineStatus(value) {
    const previousStatus = settingsOwner.getOnlineStatus();
    settingsOwner.setOnlineStatus(String(value ?? 'no_connection'));
    syncWorkspaceSessionOnlineStatus(String(value ?? 'no_connection'));
    syncWorkspaceRuntimeState({ onlineStatus: String(value ?? 'no_connection') });
    void mountReactMainChatMessageListPanel();
    if (previousStatus !== settingsOwner.getOnlineStatus()) {
        eventSource.emitAndWait(event_types.ONLINE_STATUS_CHANGED, settingsOwner.getOnlineStatus());
    }
}

export function setEditedMessageId(value) {
    this_edit_mes_id = value;
}

export function setSendButtonState(value) {
    setSending(value);
}


/**
 * Crops a file for the current authoring session without modifying the saved card identity.
 * @param {File} file
 * @returns {Promise<string|undefined>}
 */
async function processCharacterAvatarFile(file) {
    return await authoringCharacterOperations.processCharacterAvatarFile(file);
}

export function buildAvatarList(block, entities, { templateId = 'inline_avatar_template', empty = true, interactable = false, highlightFavs = true } = {}) {
    return authoringCharacterOperations.buildAvatarList(block, entities, { templateId, empty, interactable, highlightFavs });
}

async function getChatResult({ switchMenu = true, reconciledChatVersion } = {}) {
    return chatResultOperations.getChatResult({ switchMenu, reconciledChatVersion });
}

function getFirstMessage(selectedText, { recordGreetingIdentity = false } = {}) {
    return firstMessageFactory.getFirstMessage(selectedText, { recordGreetingIdentity });
}

export function changeMainAPI(api = null) {
    return settingsLifecycle.changeMainAPI(api);
}

function requestSettings() {
    return fetch('/api/settings/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({}),
        cache: 'no-cache',
    });
}

export async function getSettings() {
    return measureStartupStage('getSettings', () => settingsLifecycle.getSettings());
}

const runtimeSettingsPersistence = createRuntimeSettingsPersistence({
    conflict: runtimeSettingsConflict,
    isReady: () => settingsReady,
    schedule: (...args) => saveSettingsDebounced(...args),
    isResponseCustomized: () => generationCaller.TempResponseLength.isCustomized(),
    restoreResponse: () => generationCaller.TempResponseLength.restore(null),
    version: () => deferredStartup.version(),
    ensureVersion: () => deferredStartup.ensureVersion(),
    persistedCurrentVersion: () => resolvePersistedCurrentVersion({ currentVersion: deferredStartup.version(), settingsVersion: settings?.currentVersion ?? null }),
    accountStorage: () => accountStorage.getState(), activeCharacter: () => active_character,
    amountGen: () => amount_gen, maxContext: () => max_context, mainApi: () => main_api,
    worldInfoSettings: () => getWorldInfoSettings(), powerUser: () => power_user,
    featureSettings: () => feature_settings, tags: () => tags, tagMap: () => tag_map,
    oaiSettings: () => oai_settings, background: () => backgroundSettingsController.getSettings(),
    getRevision: runtimeSettingsConflict.getRevision,
    setRevision: runtimeSettingsConflict.observeRevision,
    setDocument: value => settingsOwner.setSettings(value),
    beginSnapshot: beginSettingsSaveSnapshot,
    finishSnapshot: finishSettingsSaveSnapshot,
    compress: compressRequest,
    headers: getRequestHeaders,
    post: request => fetchWithCsrfRecovery('/api/settings/save', {
        ...request,
        headers: withWorkspaceTabHeader(request?.headers),
    }),
    fetchLatest: async () => {
        const response = await requestSettings();
        if (!response.ok) throw new Error('Failed to load current settings');
        const data = await response.json();
        const { settings: document } = resolveStartupSettingsPlan({ data });
        if (!document || !Number.isSafeInteger(data.settings_revision)) throw new Error('Current settings response is missing its revision');
        return { document, revision: data.settings_revision };
    },
    applyResolution: changes => settingsLifecycle.applyResolvedRuntimeSettings(changes),
    onConflict: (() => {
        let toast;
        return notify => {
            window.dispatchEvent(new Event('emberdesk:runtime-settings-conflict'));
            if (notify) {
                toast = toastr.warning(t`Open Settings to choose which values to keep.`, t`Settings conflict`, { timeOut: 0, extendedTimeOut: 0, closeButton: true });
            } else if (!runtimeSettingsConflict.hasConflict() && toast) {
                toastr.clear(toast, { force: true });
                toast = undefined;
            }
        };
    })(),
    onError: () => toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Settings could not be saved`),
    emitUpdated: () => eventSource.emit(event_types.SETTINGS_UPDATED),
});


function buildRuntimeSettingsPayload() {
    return runtimeSettingsPersistence.buildRuntimeSettingsPayload();
}
export async function saveSettings(loopCounter = 0) {
    return runtimeSettingsPersistence.saveSettings(loopCounter, arguments[1]);
}

export const setGenerationParamsFromPreset = createGenerationParamsController({
    document, setAmountGen, setMaxContext,
    getAmountGen: () => amount_gen,
    getMaxContext: () => max_context,
});

const settingsLifecycle = createWorkspaceSettingsLifecycle({
    resolution: {
        getOaiSettings: () => oai_settings,
        getPowerUser: () => power_user,
        getFeatureSettings: () => feature_settings,
        getAccountStorageState: () => accountStorage.getState(),
        getWorldInfoSettings: () => getWorldInfoSettings(),
        getBackgroundSettings: () => backgroundSettingsController.getSettings(),
        getTags: () => tags,
        getTagMap: () => structuredClone(tag_map),
        getAmountGen: () => amount_gen,
        getMaxContext: () => max_context,
        replaceAccountStorage: state => accountStorage.replaceState(state),
        loadTagsSettings,
        loadBackgroundSettings,
        setSelectedWorldInfo: value => setSelectedWorldInfo(value),
        setWorldInfoSettings: (settings, data) => setWorldInfoSettings(settings, data),
        applyPowerUserSettings,
        refreshOpenAIPresetService,
        forceCharacterEditorTokenize,
        emit: (event, value) => eventSource.emit(event, value),
        setGenerationParamsFromPreset: preset => setGenerationParamsFromPreset(preset),
        chatCompletionModelChangedEvent: event_types.CHATCOMPLETION_MODEL_CHANGED,
        worldNames: world_names,
    },
    owner: settingsOwner,
    conflict: runtimeSettingsConflict,
    getPersistence: () => runtimeSettingsPersistence,
    fetchSettings: requestSettings,
    resolveStartupSettingsPlan,
    document,
    debounce,
    saveEditTimeout: DEFAULT_SAVE_EDIT_TIMEOUT,
    measureStartupStage,
    startup: {
        initAccountStorage: value => accountStorage.init(value),
        setUserControls,
        dispatchRecoveryDraftsChanged: () => window.dispatchEvent(new Event('emberdesk:recovery-drafts-changed')),
        setRequestCompressionConfig,
        emitBefore: value => eventSource.emit(event_types.SETTINGS_LOADED_BEFORE, value),
        setAmountGen, setMaxContext, loadOpenAISettings, loadPowerUserSettings,
        applyPowerUserSettings, loadTagsSettings, loadBackgroundSettings,
        emitAfter: value => eventSource.emit(event_types.SETTINGS_LOADED_AFTER, value),
        getAmountGen: () => amount_gen,
        getMaxContext: () => max_context,
        setGenerationParamsFromPreset: preset => setGenerationParamsFromPreset(preset),
        setMainApi,
        changeMainAPI,
        readTabActiveCharacter,
        setActiveCharacter: value => { active_character = value; },
        setWorldInfoSettings,
        setSelectedButton: value => { selected_button = value; },
        initMacros,
        assignFeatureSettings: value => Object.assign(feature_settings, value),
    },
    afterStartupSettings: async () => {
        deferredStartup.configure();
        await validateDisabledSamplers();
    },
    emitSettingsLoaded: () => eventSource.emit(event_types.SETTINGS_LOADED),

    setOnlineStatus: value => setOnlineStatus(value),
    validateDisabledSamplers,
    setupChatCompletionPromptManager,
    forceCharacterEditorTokenize,
    oaiSettings: oai_settings,
});
saveSettingsDebounced = settingsLifecycle.saveSettingsDebounced;

workspaceRealtime = createWorkspaceRealtimeCoordinator({
    createClient: createWorkspaceRealtimeClient,
    onSettingsUpdated: listener => eventSource.on(event_types.SETTINGS_UPDATED, listener),
    publish: publishLocalWorkspaceEvent,
    hasSettingsConflict: () => runtimeSettingsConflict.hasConflict(),
    getSettingsRevision: () => runtimeSettingsConflict.getRevision(),
    syncSettingsRevision: revision => settingsLifecycle.syncRemoteSettingsRevision(revision),
    isChatSaving: () => isChatSaving,
    hasUnresolvedChatWrite,
    isGenerationBusy: () => workspaceGeneration.busy(),
    getChatTarget: getCurrentChatGenerationTarget,
    reloadChat: options => getChat(options),
    isSending: () => is_send_press,
    getSelectedButton: () => selected_button,
    refreshCharacters: () => getCharacters(),
});

/**
 * Sets the generation parameters from a preset object.
 * @param {{ genamt?: number, max_length?: number }} preset Preset object
 */

function applyMessageEditText(messageId, inputText) {
    return messageEditDeleteCommands.applyMessageEditText(messageId, inputText);
}

function openMessageDelete() {
    return messageEditDeleteCommands.openMessageDelete();
}

let chatMessageCommands;
const pendingMainChatEdits = new Set();

// The editor closes before its save completes. Regenerate must read the saved chat version.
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
        setEditingId: id => { this_edit_mes_id = id; },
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


/**
 * Fetches the contents of character chat files.
 *
 * The group argument remains for extension compatibility, but retired group
 * callers must not issue requests to the retired endpoint.
 */
export async function getChatsFromFiles(data, isGroupChat) {
    return chatHistoryOperations.getChatsFromFiles(data, isGroupChat, characters[this_chid] ? this_chid : undefined);
}


/**
 * Helper for `displayPastChats`, to make the same info consistently available for other functions
 */
export function getCurrentChatDetails() {
    return chatHistoryOperations.getCurrentChatDetails();
}

const selectChatSearchCommand = (...args) => pastChatsPresenter.getSelectChatSearchCommand()(...args);

export async function displayPastChats(hightlightNames = []) {
    return pastChatsPresenter.displayPastChats(hightlightNames);
}

export function selectRightMenuWithAnimation(selectedMenuId) {
    const displayModes = {
        'rm_characters_block': 'flex',
    };
    const reactAuthoringOwnsPanel = selectedMenuId === 'rm_ch_create_block'
        && Boolean(getWorkspaceReactFeatures()?.reactPanels?.characterAuthoring);
    setLegacyCharacterShellVisibility('#result_info', selectedMenuId === 'rm_ch_create_block' && !reactAuthoringOwnsPanel);
    setLegacyCharacterShellVisibility('#rm_button_selected_ch h2', !reactAuthoringOwnsPanel);
    document.querySelectorAll('#right-nav-panel .right_menu').forEach((menu) => {
        if (!(menu instanceof HTMLElement)) return;
        menu.style.display = 'none';
        menu.style.transition = 'none';
        menu.style.opacity = '0';

        if (selectedMenuId && selectedMenuId.replace('#', '') === menu.id) {
            const mode = displayModes[menu.id] ?? 'block';
            menu.style.display = mode;
            menu.style.transition = `opacity ${animation_duration}ms ${animation_easing}`;
            requestAnimationFrame(() => {
                if (menu.isConnected && menu.style.display !== 'none') {
                    menu.style.opacity = '1';
                }
            });
        }
    });
}

export function select_rm_info(type, charId, previousCharId = null) {
    if (!type) {
        toastr.error(t`Invalid process (no 'type')`);
        return;
    }
    const displayName = String(charId).replace('.png', '');

    if (type === 'char_delete') {
        toastr.warning(t`Character Deleted: ${displayName}`);
    }
    if (type === 'char_create') {
        toastr.success(t`Character Created: ${displayName}`);
    }
    if (type === 'char_import') {
        toastr.success(t`Character Imported: ${displayName}`);
    }

    selectRightMenuWithAnimation('rm_characters_block');

    // Set a timeout so multiple flashes don't overlap
    clearTimeout(importFlashTimeout);
    importFlashTimeout = setTimeout(function () {
        if (type === 'char_import' || type === 'char_create' || type === 'char_import_no_toast') {
            // Find the page at which the character is located
            const avatarFileName = charId;
            const charData = getEntitiesList({ doFilter: true });
            const charIndex = charData.findIndex((x) => x?.item?.avatar?.startsWith(avatarFileName));

            if (charIndex === -1) {
                console.log(`Could not find character ${charId} in the list`);
                return;
            }

            try {
                const perPage = Number(accountStorage.getItem('Characters_PerPage')) || per_page_default;
                const page = Math.floor(charIndex / perPage) + 1;
                const selector = `#rm_print_characters_block [title*="${avatarFileName}"]`;
                // Rebuild the page entities via the React pager path and refresh the cached snapshot,
                // so the waitUntilCondition poll sees the row once rendering completes.
                currentCharacterListEntitySnapshot = createCharacterListEntitySnapshot(charData);
                void requestCharacterListPage(page);

                waitUntilCondition(() => document.querySelector(selector) !== null).then(() => {
                    const elements = [...new Set(Array.from(document.querySelectorAll(selector), match => match.parentElement).filter(Boolean))];

                    if (elements.length === 0) {
                        console.log(`Could not find element for character ${charId}`);
                        return;
                    }

                    const firstParent = elements[0].parentElement;
                    if (!firstParent) return;
                    const scrollOffset = elements[0].getBoundingClientRect().top - firstParent.getBoundingClientRect().top;
                    const parents = new Set(elements.map(element => element.parentElement).filter(Boolean));
                    for (const parent of parents) parent.scrollTop = scrollOffset;
                    for (const element of elements) flashHighlight(element, 5000);
                });
            } catch (e) {
                console.error(e);
            }
        }
    }, 250);

    if (previousCharId) {
        const newId = characters.findIndex((x) => x.avatar == previousCharId);
        if (newId >= 0) {
            setCharacterId(newId);
        }
    }
}


/**
 * Selects the right menu for creating a new character.
 * @param {object} [options] Options for the switch
 * @param {boolean} [options.switchMenu=true] Whether to switch the menu
 */
function select_rm_create({ switchMenu = true } = {}) {
    if (switchMenu) {
        setMenuType('create');
    }


    if (switchMenu) {
        selectRightMenuWithAnimation('rm_ch_create_block');
    }

    setCharacterSelectionVisibility('#set_chat_character_settings', false);
    for (const id of ['delete_button_div', 'delete_button', 'export_button', 'world_button']) {
        const element = document.getElementById(id);
        if (element) element.style.display = 'none';
    }
    const createLabel = document.getElementById('create_button_label');
    if (createLabel) createLabel.style.display = '';
    document.getElementById('create_button')?.setAttribute('value', 'Create');
    setCharacterSelectionVisibility('#dupe_button', false);
    setCharacterSelectionVisibility('.character-detail-edit-action', false);

    //create text poles
    for (const id of ['rm_button_back', 'character_import_button']) {
        const element = document.getElementById(id);
        if (element) element.style.display = '';
    }
    const title = document.getElementById('character_popup-button-h3');
    if (title) title.textContent = 'Create character';
    const setCreateMirrorValues = values => {
        for (const [id, value] of Object.entries(values)) {
            const element = document.getElementById(id);
            if (element) element.value = String(value ?? '');
        }
    };
    setCreateMirrorValues({
        character_name_pole: create_save.name, description_textarea: create_save.description,
        character_world: create_save.world, creator_notes_textarea: create_save.creator_notes,
    });
    const notes = document.getElementById('creator_notes_spoiler');
    // CSS was already scoped by formatCreatorNotes; preserve its style elements
    // while sanitizing the resulting HTML at the final insertion boundary.
    if (notes) notes.innerHTML = DOMPurify.sanitize(formatCreatorNotes(create_save.creator_notes, ''), { ADD_TAGS: ['style'], FORCE_BODY: true });
    setCreateMirrorValues({
        post_history_instructions_textarea: create_save.post_history_instructions, system_prompt_textarea: create_save.system_prompt,
        tags_textarea: create_save.tags, creator_textarea: create_save.creator, character_version_textarea: create_save.character_version,
        firstmessage_textarea: create_save.first_message, scenario_pole: create_save.scenario,
        depth_prompt_prompt: create_save.depth_prompt_prompt, depth_prompt_depth: create_save.depth_prompt_depth,
        depth_prompt_role: create_save.depth_prompt_role, character_json_data: '',
    });
    const avatar = document.getElementById('avatar_div');
    if (avatar) avatar.style.display = 'flex';
    document.getElementById('avatar_load_preview')?.setAttribute('src', create_save.avatar?.preview ?? default_avatar);
    const rename = document.getElementById('renameCharButton');
    if (rename) rename.style.display = 'none';
    document.getElementById('name_div')?.classList.remove('displayNone');
    document.getElementById('name_div')?.classList.add('displayBlock');
    document.querySelectorAll('.open_alternate_greetings').forEach(control => { control.dataset.chid = '-1'; });
    const worldControl = document.getElementById('set_character_world');
    if (worldControl) worldControl.dataset.chid = '-1';
    setWorldInfoButtonClass(undefined, !!create_save.world);
    updateFavButtonState(false);
    checkEmbeddedWorld();

    document.getElementById('form_create')?.setAttribute('actiontype', 'createcharacter');
    setCharacterSelectionVisibility('.form_create_bottom_buttons_block .chat_lorebook_button', false);
}

function select_rm_characters() {
    const doFullRefresh = menu_type === 'characters';
    setMenuType('characters');
    selectRightMenuWithAnimation('rm_characters_block');
    printCharacters(doFullRefresh);
}

/**
 * Adds or updates the metadata for the currently active chat.
 * @param {Object} newValues An object with collection of new values to be added into the metadata.
 * @param {boolean} reset Should a metadata be reset by this call.
 */
export function updateChatMetadata(newValues, reset) {
    setChatMetadata(chatLifecycle.updateChatMetadata(chat_metadata, newValues, reset, getChatMetadataSession, chatMetadataSessions));
}


/**
 * Updates the state of the favorite button based on the provided state.
 * @param {boolean} state Whether the favorite button should be on or off.
 */
function updateFavButtonState(state) {
    // Update global state of the flag
    // TODO: This is bad and needs to be refactored.
    fav_ch_checked = state;
    const checkbox = /** @type {HTMLInputElement|null} */ (document.getElementById('fav_checkbox'));
    if (checkbox) checkbox.checked = Boolean(state);
    const button = document.getElementById('favorite_button');
    if (button) {
        // jQuery toggleClass(name, nonBoolean) toggles rather than forcing.
        if (typeof state === 'boolean') button.classList.toggle('fav_on', state);
        else button.classList.toggle('fav_on');
        button.classList.toggle('fav_off', !state);
    }
}

export async function setCharacterSettingsOverrides() {
    return await authoringCharacterOperations.setCharacterSettingsOverrides();
}

/**
 * Displays a blocking popup with a given text and type.
 * @param {JQuery<HTMLElement>|string|Element} text - Text to display in the popup.
 * @param {string} type
 * @param {string} inputValue - Value to set the input to.
 * @param {PopupOptions} options - Options for the popup.
 * @typedef {{okButton?: string, rows?: number, wide?: boolean, wider?: boolean, large?: boolean, allowHorizontalScrolling?: boolean, allowVerticalScrolling?: boolean, cropAspect?: number }} PopupOptions - Options for the popup.
 * @returns {Promise<any>} A promise that resolves when the popup is closed.
 * @deprecated Use `callGenericPopup` instead.
 */
function replaceDialogueContent(content) {
    const target = document.getElementById('dialogue_popup_text');
    if (!target) return;
    target.replaceChildren();
    if (typeof content === 'string') target.insertAdjacentHTML('beforeend', content);
    else if (content instanceof Node) target.append(content);
}

let legacyDialogueRuntime = createLegacyDialogueRuntime({
    controller: null,
    document,
    presentation: null,
    transitionOpacity,
    getAnimationDuration: () => animation_duration,
    getAnimationEasing: () => animation_easing,
    translate: (strings, ...values) => t(strings, ...values),
    isNode: content => content instanceof Node,
});

function runDialoguePopupCommand(command) {
    return legacyDialogueRuntime.runDialoguePopupCommand(command);
}

export function callPopup(text, type, inputValue = '', options = {}) {
    return legacyDialogueRuntime.callPopup(text, type, inputValue, options);
}




/**
 * Saves the chat to the server.
 * @param {FormData} formData Form data to send to the server.
 * @param {object} [options={}] Options for the import
 * @returns {Promise<string[]>} List of imported file names.
 */
export async function importCharacterChat(formData, { refresh = true } = {}) {
    const fileName = formData.get('avatar')?.name;
    const operation = createChatImportOperation(formData, {
        send: body => fetch('/api/chats/import', {
            method: 'POST', body, headers: getRequestHeaders({ omitContentType: true }), cache: 'no-cache',
        }),
    });
    const run = async () => {
        const result = await operation.run();
        if (result.ok) {
            if (refresh) await displayPastChats();
            return result.fileNames;
        }
        const completed = result.completed.length;
        let rejection;
        switch (result.error) {
            case 'parse-failed': rejection = t`The file could not be read as chat JSON.`; break;
            case 'invalid-jsonl-format': rejection = t`The JSONL file does not start with a chat header.`; break;
            case 'unsupported-format':
            case 'unsupported-json-format': rejection = t`This chat format is not supported.`; break;
            case 'empty_chat_import': rejection = t`No chats were found in the file.`; break;
            case 'unregistered_attachment': rejection = t`A referenced attachment is missing from this account. Add the missing attachment or correct the file before importing again.`; break;
        }
        if (rejection !== undefined) {
            toastr.error(t`${fileName || t`chat file`}: ${rejection} ${completed} chat(s) confirmed imported.`, t`Chat import`, { closeButton: true, escapeHtml: true });
            return [];
        }
        const reason = result.error === 'chat_conflict' ? 'A destination already exists' : result.error === 'chat_operation_mismatch' ? 'The import operation does not match' : 'The import could not be confirmed';
        toastr.error(`${fileName || 'chat file'}: ${reason}. ${completed} chat(s) confirmed imported; other results may be unknown. Close any open dialog, then click to retry the same upload. Keep this page open to retry.`, 'Chat import', {
            timeOut: 0, extendedTimeOut: 0, closeButton: true, escapeHtml: true,
            onclick: async () => {
                const names = await run();
                if (names.length) {
                    toastr.success(`Successfully imported ${names.length} chat(s).`);
                    if (!refresh) await displayPastChats(names);
                }
            },
        });
        return [];
    };
    return await run();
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

export function setGenerationProgress(progress) {
    const textarea = document.getElementById('send_textarea');
    if (!textarea) return;
    textarea.style.background = progress ? `linear-gradient(90deg, color-mix(in srgb, var(--success-green) 84%, transparent) ${progress}%, transparent ${progress}%)` : '';
    textarea.style.transition = progress ? '0.25s ease-in-out' : '';
}

export function cancelTtsPlay() {
    if ('speechSynthesis' in window) {
        speechSynthesis.cancel();
    }
}

function updateAlternateGreetingsHintVisibility(root) {
    authoringCharacterOperations.updateAlternateGreetingsHintVisibility(root);
}

async function openAlternateGreetings() {
    return await authoringCharacterOperations.openAlternateGreetings();
}

/**
 * Imports supported files dropped into the app window.
 * @param {File[]} files Array of files to process
 * @param {Map<File, string>} [data] Extra data to pass to the import function
 * @returns {Promise<string[]>} Saved avatar filenames
 */
export async function processDroppedFiles(files, data = new Map()) {
    return await characterImportExportOperations.processDroppedFiles(files, data);
}

// Character authoring/import-export domain (app/lib/characters): the classic
// composition root only wires live shell state into the factories and keeps
// thin delegates with the original export names/signatures.
const characterImportExportOperations = createCharacterImportExportOperations({
    toastr,
    t,
    fetch,
    getRequestHeaders,
    scanImportedCharacter,
    showUnifiedImportConfirm,
    applyImportChoices,
    buildSkipAllChoices,
    importTags,
    tag_import_setting,
    getCharacters,
    getCharactersList: () => characters,
    getThisChid: () => this_chid,
    getName1: () => name1,
    getIsSendPress: () => is_send_press,
    getThumbnailUrl,
    select_rm_info,
    resetCharacterSearch: () => applyCharacterLibrarySearch(''),
});
const characterCardOperations = createCharacterCardOperations({
    toastr,
    t,
    fetch,
    getRequestHeaders,
    escapeHtml,
    POPUP_RESULT,
    Popup,
    replaceCharacterCard,
    importFromExternalUrl,
    openCharacterChat,
    closeCharacterExportPopup,
    getOptionsMenuModuleRef: () => optionsMenuModuleRef,
    createOrEditCharacter,
    getCardTarget: getCharacterCardTarget,
    getSelectedAvatar: () => characters[this_chid]?.avatar,
    processDroppedFiles,
    openCharacterFilePicker,
});
const authoringCharacterOperations = createAuthoringCharacterOperations({
    toastr,
    t,
    fetch,
    getRequestHeaders,
    Popup,
    POPUP_TYPE,
    POPUP_RESULT,
    callGenericPopup,
    renderTemplateAsync,
    saveMetadata,
    getBase64Async,
    getThumbnailUrl,
    default_avatar,
    INTERACTABLE_CONTROL_CLASS,
    createOrEditCharacter,
    unshallowCharacter,
    getCharacterPatchVersion,
    acknowledgeLegacyCharacterWrite,
    setWorldInfoButtonClass,
    deleteCharacter,
    getThisChid: () => this_chid,
    getCharactersList: () => characters,
    getMenuType: () => menu_type,
    getCreateSave: () => create_save,
    getChatMetadata: () => chat_metadata,
    getAuthoringIdentity: () => getCharacterWorldDraftIdentity(),
    getAuthoringMode: getCurrentCharacterAuthoringMode,
    getAuthoringSource: getCurrentCharacterAuthoringSource,
    getCharacterCardTarget,
});

const characterCompatibility = createCharacterCompatibilityBindings({
    document, DragAndDropHandler,
    importFromURL: (...args) => characterImportExportOperations.importFromURL(...args),
    processDroppedFiles,
    confirmCharacterDeletion, duplicateCharacter, openCharacterWorldPopup,
    setCharacterSettingsOverrides, renameCharacter, importEmbeddedWorldInfo, saveCharacterDebounced,
    chooseCharacterReplacement, getCharacterCardTarget, getCharacterSource,
    importTags, getSelectedCharacter: () => characters[this_chid], tagImportAsk: tag_import_setting.ASK,
    toggleCharacterExportPopup, getVisibleCharacterExportTrigger,
    emitManagementDropdown: target => eventSource.emit(event_types.CHARACTER_MANAGEMENT_DROPDOWN, target),
});

/**
 * Imports tags for the given characters
 * @param {string[]} avatarFileNames character avatar filenames whose tags are to import
 * @param {object} [options]
 * @param {import('./scripts/tags.js').tag_import_setting} [options.importSetting] Override tag import setting
 */
async function importCharactersTags(avatarFileNames, { importSetting = null } = {}) {
    return await characterImportExportOperations.importCharactersTags(avatarFileNames, { importSetting });
}

/**
 * Show unified import confirmation dialog and apply choices for imported characters.
 * @param {string[]} avatarFileNames character avatar filenames
 */
async function handleUnifiedImport(avatarFileNames) {
    return await characterImportExportOperations.handleUnifiedImport(avatarFileNames);
}

/**
 * Selects the given imported char
 * @param {string} charId char to select
 */
function selectImportedChar(charId) {
    characterImportExportOperations.selectImportedChar(charId);
}

/**
 * Imports a character from a file.
 * @param {File} file File to import
 * @param {object} [options] - Options
 * @param {string} [options.preserveFileName] Whether to preserve original file name
 * @param {Boolean} [options.importTags=false] Whether to import tags
 * @returns {Promise<string | undefined>}
 */
async function importCharacter(file, { preserveFileName = '', importTags = false } = {}) {
    return await characterImportExportOperations.importCharacter(file, { preserveFileName, importTags });
}

function openCharacterFilePicker() {
    characterImportExportOperations.openCharacterFilePicker();
}

async function importSelectedCharacterFiles(files) {
    return await characterImportExportOperations.importSelectedCharacterFiles(files);
}

function getCharacterCardTarget() {
    return { avatar: characters[this_chid]?.avatar, chat: getCurrentChatId(), session: getChatMetadataSession(chat_metadata) };
}

function cancelCharacterReplacementFile() {
    return characterCardOperations.cancelCharacterReplacementFile();
}

async function chooseCharacterReplacement(target, source) {
    return await characterCardOperations.chooseCharacterReplacement(target, source);
}

async function replaceCharacterFromFile(file) {
    return await characterCardOperations.replaceCharacterFromFile(file);
}

async function runCharacterExportCommand(format, { avatar, presaved } = {}) {
    return await characterCardOperations.runCharacterExportCommand(format, { avatar, presaved });
}


export async function doNewChat(options) {
    return await doNewChatService(options);
}


/**
 * Renames the currently selected chat.
 * @param {string} oldFileName Old name of the chat (no JSONL extension)
 * @param {string} newName New name for the chat (no JSONL extension)
 */
export async function renameChat(oldFileName, newName) {
    return await renameChatService(oldFileName, newName);
}

/**
 * Closes the current chat, clearing all associated data and resetting the UI.
 * If a message generation is in progress, it prompts the user to stop it first.
 * @returns {Promise<boolean>} True if the chat was successfully closed, false otherwise.
 */
export async function closeCurrentChat() {
    return await closeCurrentChatService();
}

async function persistEmbeddedWorldLink(character, world) {
    return await authoringCharacterOperations.persistEmbeddedWorldLink(character, world);
}

/**
 * Forces the update of the chat name for a remote character.
 * @param {string|number} characterId Character ID to update chat name for
 * @param {string} newName New name for the chat
 * @returns {Promise<void>}
 */
export async function updateRemoteChatName(characterId, newName) {
    return await updateRemoteChatNameService(characterId, newName);
}


/**
 * Function to handle the deletion of a character, given a specific popup type and character ID.
 * If popup type equals "del_ch", it will proceed with deletion otherwise it will exit the function.
 * It fetches the delete character route, sending necessary parameters, and in case of success,
 * it proceeds to delete character from UI and saves settings.
 * In case of error during the fetch request, it logs the error details.
 *
 * @param {string} this_chid - The character ID to be deleted.
 * @param {boolean} delete_chats - Whether to delete chats or not.
 */
export async function handleDeleteCharacter(this_chid, delete_chats) {
    return await authoringCharacterOperations.handleDeleteCharacter(this_chid, delete_chats);
}


/**
 * Function to delete a character from UI after character deletion API success.
 * It manages necessary UI changes such as closing advanced editing popup, unsetting
 * panel, removing deleted characters from the in-memory list, and reprinting the list.
 * It also ensures to save the settings after all the operations.
 */
const removeCharacterFromUI = createCharacterDeleteReconciliation({
    captureList: () => createCharacterListEntitySnapshot(getEntitiesList({ doFilter: true })),
    markPendingDeletion: characterListLifecycle.markPendingDeletion,
    cancelListRender: () => cancelDebounce(printCharactersDebounced),
    preserveNeutralChat,
    clearChat,
    closeEditorAndResetChat: () => {
        document.getElementById('character_cross')?.click();
        resetChatStateWithOptions({ clearCharacters: false });
        document.querySelectorAll('#rm_button_selected_ch > h2').forEach(heading => { heading.textContent = ''; });
    },
    restoreNeutralChat,
    reconcile: characterListLifecycle.reconcileAfterDelete,
    printMessages,
    saveSettings: saveSettingsDebounced,
    notifyChatChanged: () => eventSource.emit(event_types.CHAT_CHANGED, getCurrentChatId()),
    recordDuration: duration => markPerfInteractionMetric('removeCharacterFromUIMs', duration),
});

/**
 * Creates a new assistant chat.
 * @param {object} params - Parameters for the new assistant chat
 * @param {boolean} [params.temporary=false] Deprecated: retained for caller compatibility; assistant chats are always temporary
 * @returns {Promise<void>} - A promise that resolves when the new assistant chat is created
 */
export async function newAssistantChat({ temporary: _temporary = false } = {}) {
    workspaceGeneration.close();
    await clearChat();
    chat.splice(0, chat.length);
    setChatMetadata({});
    setCharacterName(neutralCharacterName);
    setTemporaryChatStatus(true);
    sendSystemMessage(system_message_types.ASSISTANT_NOTE);
    await printMessages();
}

function addDebugFunctions() {
    const doBackfill = async () => {
        for (const message of chat) {
            // System messages are not counted
            if (message.is_system) {
                continue;
            }

            if (!message.extra) {
                message.extra = {};
            }

            const tokenCountText = (message?.extra?.reasoning || '') + message.mes;
            message.extra.token_count = await getTokenCountAsync(tokenCountText, 0);
        }

        await saveChatConditional();
        await reloadCurrentChat();
    };

    registerDebugFunction('backfillTokenCounts', 'Backfill token counters',
        `Recalculates token counts of all messages in the current chat to refresh the counters.
        Useful when you switch between models that have different tokenizers.
        This is a visual change only. Your chat will be reloaded.`, doBackfill);

    registerDebugFunction('generationTest', 'Send a generation request', 'Generates text using the currently selected API.', async () => {
        const text = prompt('Input text:', 'Hello');
        toastr.info('Working on it...');
        const message = await generateRaw({ prompt: text });
        alert(message);
    });
    registerDebugFunction('toggleEventTracing', 'Toggle event tracing', 'Useful to see what triggered a certain event.', () => {
        localStorage.setItem('eventTracing', localStorage.getItem('eventTracing') === 'true' ? 'false' : 'true');
        toastr.info('Event tracing is now ' + (localStorage.getItem('eventTracing') === 'true' ? 'enabled' : 'disabled'));
    });

    registerDebugFunction('copySetup', 'Copy ST setup to clipboard [WIP]', 'Useful data when reporting bugs', async () => {
        const getContextContents = getContext();
        const getSettingsContents = settings;
        //console.log(getSettingsContents);
        const logMessage = `
\`\`\`
API: ${getSettingsContents.main_api}
API Type: ${getSettingsContents[getSettingsContents.main_api + '_settings'].type}
API server: ${getSettingsContents.api_server}
Model: ${getContextContents.onlineStatus}
API Settings: ${JSON.stringify(getSettingsContents[getSettingsContents.main_api + '_settings'], null, 2)}
\`\`\`
    `;

        //console.log(getSettingsContents)
        //console.log(logMessage);

        try {
            await copyText(logMessage);
            toastr.info('Your ST API setup data has been copied to the clipboard.');
        } catch (error) {
            toastr.error('Failed to copy ST Setup to clipboard:', error);
        }
    });
}

function initCharacterSearch() {
    const pendingCharacterSearch = debounce((searchQuery) => {
        entitiesFilter.setFilterData(FILTER_TYPES.SEARCH, searchQuery);
        setCharacterSearchBusy(false);
    });

    function setCharacterSearchBusy(isBusy) {
        const reactSearchInput = document.getElementById('emberdesk-react-character-search');
        const reactSearchStatus = document.querySelector?.('[data-character-library-command="search-status"]');
        reactSearchInput?.setAttribute('aria-busy', String(isBusy));
        if (reactSearchStatus) reactSearchStatus.hidden = !isBusy;
    }

    // The React input mounts after this initializer, so the bridge owns the
    // command rather than a listener bound to an absent input element.
    globalThis.__emberDeskCharacterLibrarySearchCommand = function runSearchCommand(searchQuery) {
        const normalizedQuery = String(searchQuery ?? '');
        globalThis.__emberDeskCharacterLibrarySearchState ??= {};
        const previous = globalThis.__emberDeskCharacterLibrarySearchState;
        if (previous.query === normalizedQuery && !previous.force) {
            return;
        }

        previous.query = normalizedQuery;
        previous.force = false;
        setCharacterSearchBusy(true);
        pendingCharacterSearch(normalizedQuery);
    };
}

async function measureCharacterSearchForPerf(query) {
    const listElement = document.querySelector('#rm_print_characters_block');
    if (!listElement) {
        throw new Error('Character list element is unavailable.');
    }

    const searchInput = document.getElementById('emberdesk-react-character-search');
    const searchStatus = document.querySelector('[data-character-library-command="search-status"]');
    const normalizedQuery = String(query ?? '');
    const startedAt = performance.now();
    const pageLoadedPromise = new Promise(resolve => {
        let settled = false;
        const listener = () => {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            eventSource.removeListener(event_types.CHARACTER_PAGE_LOADED, listener);
            resolve(performance.now());
        };
        const timer = setTimeout(() => {
            if (settled) {
                return;
            }
            settled = true;
            eventSource.removeListener(event_types.CHARACTER_PAGE_LOADED, listener);
            resolve(null);
        }, 5000);
        eventSource.on(event_types.CHARACTER_PAGE_LOADED, listener);
    });

    if (searchInput) {
        searchInput.value = normalizedQuery;
        searchInput.setAttribute('aria-busy', 'true');
    }
    if (searchStatus) searchStatus.hidden = false;

    entitiesFilter.setFilterData(FILTER_TYPES.SEARCH, normalizedQuery, true);
    await printCharacters(false);
    const pageLoadedAt = await pageLoadedPromise;

    searchInput?.setAttribute('aria-busy', 'false');
    if (searchStatus) searchStatus.hidden = true;
    const busyClearedAt = performance.now();

    return {
        browserMs: performance.now() - startedAt,
        path: null,
        serverTiming: null,
        payload: {
            query: normalizedQuery,
            renderedCharacterCount: listElement.querySelectorAll('.character_select').length,
            busyCleared: true,
            pageLoaded: pageLoadedAt !== null,
            metrics: {
                filterInputToBusyClearMs: busyClearedAt - startedAt,
                filterInputToPageLoadedMs: pageLoadedAt === null ? null : pageLoadedAt - startedAt,
            },
        },
    };
}

/** Provides live commands before React commits the workspace panels. */
function getWorkspacePanelProps(workspace) {
    bulkDeleteController = workspace.getWorkspaceBulkDeleteController();
    const presetService = installOpenAIPresetService(workspace.createPresetService);
    installProviderConnectionService(workspace);
    installAuxiliaryPanelPorts({
        canOpen: kind => {
            if (kind === 'chatMemory' && !getContext().chatMemory.getView()) {
                toastr.info('请先打开一个可用的会话。', '对话记忆');
                return false;
            }
            return true;
        },
        captureFocus: () => {
            const active = document.activeElement;
            // Menu actions close the menu after dispatch; its focused item may
            // still have a layout box while the hide animation is pending.
            if (active instanceof HTMLElement && active.closest('#options')) {
                return document.getElementById('options_button');
            }
            return active instanceof HTMLElement ? active : null;
        },
        restoreFocus: focus => {
            // Dialog teardown can cancel focus after the close event; retry
            // once the current task and the next animation frame complete.
            const restore = () => {
                if (focus?.isConnected && focus.getClientRects().length) focus.focus();
                if (!focus || document.activeElement !== focus || focus === document.body) {
                    document.getElementById('options_button')?.focus();
                }
            };
            restore();
            queueMicrotask(restore);
            requestAnimationFrame(restore);
        },
        onError: (kind, error) => {
            if (kind === 'chatMemory') {
                console.error('Failed to mount or unmount chat memory panel:', error);
                toastr.error('对话记忆面板加载失败，请重试。');
            } else if (kind === 'wireLog') {
                console.error('Failed to mount or unmount wire log panel:', error);
            } else {
                console.error('Failed to mount prompt inspector:', error);
            }
        },
    });
    return {
        chrome: {
            state: getWorkspaceShellChromeState(),
            commands: getWorkspaceShellCommands(),
        },
        composer: {
            composer: { getComposerSnapshot, subscribeComposerState, setComposerValue, updateComposerInteraction, requestComposerFocus, setComposerDraftContext, renameComposerDraftContext },
            submit: sendTextareaMessage,
            stop: stopGeneration,
        },
        character: {
            onFieldInput: handleAuthoringMirrorInput,
            onClose: () => {
                const popup = document.getElementById('character_popup');
                transitionOpacity(popup, {
                    opacity: 0, duration: animation_duration, easing: animation_easing,
                    complete() { popup.style.display = 'none'; },
                });
            },
            onConfirm: () => { document.getElementById('character_popup').style.display = 'none'; },
        },
        library: {
            onNavigate: runCharacterNavigation,
            onFieldInput: handleAuthoringMirrorInput, onToggleFavorite: toggleCharacterFormFavorite,
            openCharacterFilePicker, openExternalCharacterImport: openCharacterLibraryExternalImportDialog, importSelectedCharacterFiles, replaceCharacterFromFile,
            onExport: toggleCharacterExportPopup,
        },
        prompt: { bridge: getPromptPanelBridge(presetService, workspace), presetService },
        dialogue: createWorkspaceDialogueProps(workspace),
        history: createWorkspaceHistoryProps(workspace),
        worldInfoSelector: worldInfoSelectorRuntime,
        options: {
            onCommand: runOptionsMenuCommand,
            getRuntime: () => {
                const button = document.getElementById('options_button');
                const menu = document.getElementById('options');
                if (!button || !menu) return;
                return {
                    button, menu, createPopper: Popper.createPopper,
                    getMotion: () => ({ duration: animation_duration, easing: animation_easing }),
                    onOpen: () => {
                        showBranchChatButtons();
                        setOptionsMenuRegenerateAvailability(canRegenerateLastReply());
                        syncOptionsMenuContinueAvailability();
                    },
                };
            },
        },
        bulkDelete: {
            controller: bulkDeleteController,
            deletingLabel: () => t`Deleting messages…`,
            deleteFrom: index => getChatMessageCommands().deleteFrom(index),
            requestComposerFocus,
        },
        exportCharacter: format => runCharacterExportCommand(format, characterExportPopupAdapter.getExportPopupTarget()),
    };
}

/**
 * Runtime bridge consumed by the React prompt-manager list inside
 * #completion_prompt_manager. It exposes prompt ordering, enablement, and
 * per-prompt field editing over the live oai_settings/promptManager state.
 * Preset selection is owned by the installed preset service over the same data.
 * getState results are cached until an invalidating event so
 * useSyncExternalStore sees stable snapshots.
 * @returns {object} Bridge object for the React prompt list
 */
function getPromptPanelBridge(presetService, workspace) {
    if (globalThis.__emberDeskPromptPanelBridge) return globalThis.__emberDeskPromptPanelBridge;
    const getOrderList = () => promptManager?.getPromptOrderForCharacter(promptManager.activeCharacter) ?? [];
    const ensureOrderList = () => {
        const order = getOrderList();
        if (order.length || !promptManager?.activeCharacter) return order;
        const exists = (promptManager.serviceSettings?.prompt_order ?? [])
            .some(list => String(list.character_id) === String(promptManager.activeCharacter.id));
        if (!exists) promptManager.addPromptOrderForCharacter(promptManager.activeCharacter, []);
        return getOrderList();
    };
    globalThis.__emberDeskPromptPanelBridge = workspace.createPromptPanelService({
        settings: () => oai_settings,
        order: getOrderList,
        ensureOrder: ensureOrderList,
        save: () => { void promptManager?.saveServiceSettings(); },
        syncTools: syncPipelineToolBindings,
        uuid: () => promptManager?.getUuidv4?.() ?? uuidv4(),
        dirty: isOpenAIPresetDirty,
        normalizePipeline: normalizeReplyPipeline,
        triggerTag: pipelineTriggerTag,
        toolNames: () => normalizeToolBindings(feature_settings.tool_bindings)
            .filter(binding => binding.enabled && !binding.stealth).map(binding => binding.name),
        modelNames: () => getOpenAIModelList().map(model => model.id).filter(id => typeof id === 'string'),
        count: countTokensOpenAIAsync,
        lastRunCounts: () => promptManager?.tokenHandler?.getCounts?.() ?? {},
        bindEvents: changed => {
            presetService.subscribe(changed);
            [event_types.OAI_PRESET_CHANGED_AFTER, event_types.PRESET_CHANGED, event_types.SETTINGS_UPDATED,
                event_types.CHAT_LOADED, event_types.CHAT_CHANGED, event_types.APP_INITIALIZED,
                event_types.CHAT_COMPLETION_PROMPT_READY].forEach(type => eventSource.on(type, changed));
        },
        openInspector: () => { void openPromptInspector(getPromptInspectorBridge()); },
    });
    return globalThis.__emberDeskPromptPanelBridge;
}

/**
 * Runtime bridge consumed by the React prompt inspector overlay. Presentation
 * stays React-owned; preview data is produced by the generation service's
 * shared assembly path and stays in memory only.
 * @returns {object} Bridge object for the inspector overlay
 */
function getPromptInspectorBridge() {
    if (globalThis.__emberDeskPromptInspectorBridge) {
        return globalThis.__emberDeskPromptInspectorBridge;
    }

    globalThis.__emberDeskPromptInspectorBridge = {
        actions: () => {
            const target = usesWorkspaceGeneration() && getWorkspaceGenerationTarget();
            const hasHistory = target && (target.temporary ? target.history.length : Boolean(target.version) && chat.length);
            return ['send', ...(hasHistory ? ['regenerate'] : []), ...(hasHistory && hasContinuableReply() ? ['continue'] : [])];
        },
        preview: (round = 0, action = 'send') => usesWorkspaceGeneration()
            ? previewWorkspaceGeneration(round, action) : previewNextGenerationRequest({ round }),
        close: () => closePromptInspector(),
    };
    return globalThis.__emberDeskPromptInspectorBridge;
}

async function openChatMemoryPanel() {
    await openChatMemory({
        ...getContext().chatMemory,
        close: () => closeChatMemoryPanel(),
        onDraftDiscarded: () => toastr.warning('会话已切换或面板已关闭，未应用的设置草稿已丢弃，未写入其他会话。', '对话记忆'),
    });
}

function closeChatMemoryPanel() {
    closeChatMemory();
}

/**
 * Runtime bridge for the wire log overlay. The panel only needs the chat the
 * workspace is currently showing (so the viewer defaults to that session's
 * records) and a way to close itself.
 * @returns {object} Bridge object for the wire log panel
 */
function getWireLogPanelBridge() {
    return {
        getChatId: () => getCurrentChatId() ?? null,
        onConfigChange: ({ enabled, captureBody, maxFileBytes, retentionDays, redact }) => {
            feature_settings.wire_log = { enabled, captureBody, maxFileBytes, retentionDays, redact };
        },
        close: () => closeWireLogPanel(),
    };
}

async function openWireLogPanel() {
    await openWireLog(getWireLogPanelBridge());
}

function closeWireLogPanel() {
    closeWireLog();
}


function getReactSelectChatListBridge(module) {
    return globalThis.__emberDeskSelectChatListBridge ??= {
        clearSearch() {
            selectChatSearchCommand('');
            selectChatPopupPresentation?.focusSearch();
        },
        highlightRow(row) { flashHighlight(row, debounce_timeout.extended); },
        listState: { currentChat: '', avatarImg: '' },
        setListState(value) { Object.assign(this.listState, value); },
        controller: (() => {
            const controller = module.createHistoryPanelController({
                load: async query => module.projectHistoryChats(
                    await fetchChatHistory(query),
                    (a, b) => sortMoments(timestampToMoment(a), timestampToMoment(b)),
                    value => timestampToMoment(value).format('lll'),
                ),
                focusSearch: () => selectChatPopupPresentation?.focusSearch(),
                restoreFocus: () => selectChatPopupPresentation?.close(),
                openChat: fileName => runHistoryRowCommand('openChat', fileName, false),
                renameChat: fileName => runHistoryRowCommand('renameChat', fileName),
                deleteChat: fileName => runHistoryRowCommand('deleteChat', fileName),
                saveChat: () => saveChatConditional(),
                exportChat: (fileName, format) => runHistoryRowCommand('exportChat', fileName, format, true),
            });

            controller.subscribe(() => {
                const container = document.getElementById('select_chat_div');
                if (container) container.setAttribute('aria-busy', String(controller.getSnapshot().busy));
            });
            return controller;
        })(),
        openChat(fileName) { return this.controller.openChat(fileName); },
        renameChat(fileName) { return this.controller.renameChat(fileName); },
        exportChat(fileName, format) { return this.controller.exportChat(fileName, format); },
        deleteChat(fileName) { return this.controller.deleteChat(fileName); },
    };
}

let selectChatPopupPresentation = null;
function createWorkspaceHistoryProps(module) {
    const { controller } = getReactSelectChatListBridge(module);
    const bridge = globalThis.__emberDeskSelectChatListBridge;
    const recovery = chatDomain.createHistoryRecoveryOperations({
        getAccount: getCurrentUserHandle,
        getSelectedIdentity: () => characters[this_chid],
        getDrafts: () => chatRecovery.drafts,
        getConditionalDelete: () => chatRecovery.conditionalDelete,
        delChat,
        deleteHistoryChatConditional,
        restoreDraft: (draft, account, send) => module.restoreChatRecoveryDraft(chatRecovery.drafts, account, draft.id, send),
        fetch,
        getRequestHeaders,
        writeDraftDownload: (fileName, content) => download(content, fileName, 'application/json'),
    });
    return {
        controller,
        listState: bridge.listState,
        listBridge: {
            clearSearch: () => bridge.clearSearch(),
            highlightRow: row => bridge.highlightRow(row),
            openChat: fileName => controller.openChat(fileName),
            renameChat: fileName => controller.renameChat(fileName),
            exportChat: (fileName, format) => controller.exportChat(fileName, format),
            deleteChat: fileName => controller.deleteChat(fileName),
        },
        onSearch: selectChatSearchCommand,
        onClose: () => runHistoryRowCommand('close'),
        onNewChat: () => runHistoryRowCommand('newChat'),
        onImportFile: input => runHistoryRowCommand('importFiles', input),
        registerPresentation: value => { selectChatPopupPresentation = value; },
        backupCommands: { restoreChatBackup },
        recovery,
        onClosed: () => {
            fixToastrForDialogs();
            document.getElementById('options_button')?.focus();
            controller.endSession();
        },
    };
}

let optionsMenuModuleRef = null;

/**
 * Projects branch-chat visibility into the React options menu. Returns false
 * when the React menu is not mounted so callers can keep the jQuery fallback.
 * @param {boolean} show - Whether "Back to parent chat" should be visible
 */
export function setOptionsMenuBranchVisibility(show) {
    return Boolean(optionsMenuModuleRef?.updateOptionsMenuState?.({ showBackToMain: Boolean(show) }));
}

function createWorkspaceDialogueProps(workspace) {
    const controller = workspace.createDialogueController();
    const dialogueController = controller;
    const shadow = document.getElementById('shadow_popup');
    let fadeOutFinished = Promise.resolve();
    const presentation = workspace.createDialoguePresentationController({
        show: () => { shadow.style.display = 'block'; },
        fadeIn: () => transitionOpacity(shadow, { opacity: 1, duration: animation_duration, easing: animation_easing }),
        fadeOut: () => {
            fadeOutFinished = new Promise(resolve => transitionOpacity(shadow, {
                opacity: 0, duration: animation_duration, easing: animation_easing, complete: resolve,
            }));
        },
        hide: kind => {
            const shadowPopup = document.getElementById('shadow_popup');
            const dialoguePopup = document.getElementById('dialogue_popup');
            if (shadowPopup) shadowPopup.style.display = 'none';
            dialoguePopup?.classList.remove('large_dialogue_popup');
            if (kind === 'confirm') dialoguePopup?.classList.remove('wide_dialogue_popup');
        },
        schedule: callback => { void fadeOutFinished.then(callback); },
    });
    const dialoguePresentation = {
        open: content => workspace.openDialoguePresentation(presentation, content),
        close: kind => presentation.close(kind),
    };
    legacyDialogueRuntime = createLegacyDialogueRuntime({
        controller,
        document,
        presentation: dialoguePresentation,
        transitionOpacity,
        getAnimationDuration: () => animation_duration,
        getAnimationEasing: () => animation_easing,
        translate: (strings, ...values) => t(strings, ...values),
        isNode: content => content instanceof Node,
    });
    return {
        input: { controller },
        content: { controller: presentation, renderContent: replaceDialogueContent },
        commands: {
            confirmDialoguePopup: () => runDialoguePopupCommand('confirmDialoguePopup'),
            cancelDialoguePopup: () => runDialoguePopupCommand('cancelDialoguePopup'),
        },
    };
}

// M1 composition-root bridge: public scripts consume typed runtime accessors
// instead of reverse-importing this module. Settings functions remain owned
// by the settings worker; this bridge only forwards existing local owners.
installWorkspaceRuntimeAccessors({
    saveChat: (...args) => saveChat(...args),
    openCharacterChat: (...args) => openCharacterChatLegacy(...args),
    closeCurrentChat: (...args) => closeCurrentChat(...args),
    selectCharacterById: (...args) => selectCharacterById(...args),
    getPastCharacterChats: (...args) => getPastCharacterChats(...args),
    printMessages: (...args) => printMessages(...args),
    clearChat: (...args) => clearChat(...args),
    getCurrentChatDetails: (...args) => getCurrentChatDetails(...args),
    updateChatMetadata: (...args) => updateChatMetadata(...args),
    getFirstDisplayedMessageId: (...args) => getFirstDisplayedMessageId(...args),
    reloadMarkdownProcessor: (...args) => reloadMarkdownProcessor(...args),
    setAnimationDuration: (...args) => setAnimationDuration(...args),
    getAnimationDurationDefault: () => ANIMATION_DURATION_DEFAULT,
    openWorkspaceChildSlotHost: (...args) => openWorkspaceChildSlotHost(...args),
    openWorkspaceShellPromptManager: (...args) => openWorkspaceShellPromptManager(...args),
    openWorkspaceShellWorldInfo: (...args) => openWorkspaceShellWorldInfo(...args),


    getExtensionPromptTypes: () => extension_prompt_types,
    isSendPress: () => is_send_press,
    getMenuType: () => menu_type,
    setActiveCharacter: (...args) => setActiveCharacter(...args),
    getEntitiesList: (...args) => getEntitiesList(...args),
    buildAvatarList: (...args) => buildAvatarList(...args),
    getOnlineStatus: () => settingsOwner.getOnlineStatus(),
    getMaxContext: () => max_context,
    setOptionsMenuBranchVisibility: (...args) => setOptionsMenuBranchVisibility(...args),
});
