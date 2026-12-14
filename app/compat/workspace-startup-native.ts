import { createDeferredWorkspaceStartup, fixViewport } from '../lib/workspace-startup';
import { createWorkspaceStartupProfile, getWorkspaceStartupProfile } from '../lib/workspace-startup-profile.js';
import { exportCharacter, mergeAttachmentFiles } from '../lib/history-panel-service';
import { getInstalledWorkspaceDrawerService, openWorkspaceShellPromptManager } from '../lib/workspace-drawer-domain';
import { animation_duration, animation_easing } from '../lib/workspace-motion';
import { characters, getCharacterExportPopup, name2, this_chid } from './workspace-characters';
import { createCharacterExportCommand } from '../lib/characters/card-operations.js';
import { t } from './i18n.js';
import { installCharacterLibrarySearch } from '../lib/characters/character-library-owner.js';
import { createChatCompatibilityBindings } from '../lib/chat/compatibility-bindings.js';
import { createCharacterCompatibilityBindings } from '../lib/characters/compatibility-bindings.js';
import { installWorkspaceUiContexts } from '../lib/workspace-ui-contexts';
import { createPromptManagerDomain } from '../lib/prompt-manager';
import { createGenerationPromptBridges } from '../lib/generation/prompt-bridges.js';
import { previewNextGenerationRequest } from '../lib/generation/service';
import { chat } from '../stores/chat-store';
import { getWorkspaceGenerationTarget, hasContinuableReply, previewWorkspaceGeneration, usesWorkspaceGeneration } from './workspace-generation-compat.js';
import { createPromptPanelService } from '../lib/prompt-panel-service';
import { createToolBindingsService } from '../lib/tool-bindings-service';
import { createPresetService } from '../lib/preset-service';
import { connectProvider, testProviderConnection } from '../lib/provider-connection-service';
import { getWorkspaceSettingsOwner } from '../stores/workspace-settings-store';
import { requestSettingsSave } from '../lib/settings/save-entry';
import { publishOnlineStatus } from '../lib/settings/connection';
import { getInstalledWorkspaceSettingsLifecycle, refreshWorkspaceBackground } from './workspace-settings';
import { withGeneratingModel } from '../lib/generation/shared-state';
import { closePromptInspector, installAuxiliaryPanelPorts, openPromptInspector } from './auxiliary-panels';
import { applyWorldInfoNativeToolbarPresentation, applyWorldInfoNativeEditorPresentation } from './world-info-native-presentation';

export let CLIENT_VERSION = 'EmberDesk:UNKNOWN:dev';

export function cancelWorkspaceSpeech(): void {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

export const deferredStartup = createDeferredWorkspaceStartup({
    fetchVersion: async () => (await fetch('/version')).json(),
    setClientVersion: version => { CLIENT_VERSION = version; },
    measure: (stage, task) => createWorkspaceStartupProfile(getWorkspaceStartupProfile()).measureStartupStage(stage, task),
    initCoreFeatures: async () => {
        const { initCoreFeatures } = await import('/scripts/feature-settings.js');
        await initCoreFeatures();
    },
    notifyCoreFailure: async () => {
        const [{ t }, { default: toastr }] = await Promise.all([
            import('/scripts/i18n.js'), import('/scripts/notifications.js'),
        ]);
        toastr.error(t`Built-in features could not be loaded right now.`, t`Startup failed`);
    },
    logError: (message, error) => console.error(message, error),
    requestIdle: callback => requestIdleCallback(callback),
    ensureWorldInfo: async () => {
        const { ensurePanel } = await import('/scripts/deferred-panels.js');
        await ensurePanel('world-info-body');
    },
});

function nativeStartupPaths() {
const promptRuntimePath = new URL('/react/login/workspace/prompt-runtime.js', location.href).href;
const chatOpsPath = new URL('/react/login/workspace/chat-ops.js', location.href).href;
const characterLifecyclePath = new URL('/react/login/workspace/character-lifecycle.js', location.href).href;
    return { promptRuntimePath, chatOpsPath, characterLifecyclePath };
}
async function importNativeStartupModules() {
    const { promptRuntimePath, chatOpsPath, characterLifecyclePath } = nativeStartupPaths();
const [
    { eventSource, event_types }, { initSecrets, readSecretState }, { initSystemMessages, system_message_types }, { initTokenizers, countTokensOpenAIAsync },
    { initKeyboard }, { initDynamicStyles }, { initTags, importTags, tag_import_setting }, { initBranchUI, showBranchChatButtons }, { delay, debounce, uuidv4, importFromExternalUrl },
    { initChatUtilities, addDOMPurifyHooks }, openAI, { initPresetManager, installPresetManagerContext },
    { initCustomSelectedSamplers }, { initAccessibility }, { initFrontendFrameController },
    composer, { bindMessageEditAutofit, bindMessageAvatarPreview },
    { installPopupRuntime, Popup }, { bindNumericInputWheel }, { applyBrowserFixes },
    { initMacroAutoComplete }, { registerPanelHook }, { initWorldInfo, rehydrateWorldInfoPanel, openWorkspaceShellWorldInfo, worldInfoSelectorRuntime, importEmbeddedWorldInfo },
    { initBulkEdit }, { initReasoning }, { initChatMemory, getChatMemoryView }, { default: toastr }, { initRossMods }, { createChatMessageActionsController },
    filters, { DragAndDropHandler }, { loadEarlierChatMessages }, { installPromptManagerDomain }, { installToolBindingsServiceFactory, syncPipelineToolBindings },
    { getMediaDisplay, getMediaIndex }, { name1, extension_prompt_roles, extension_prompt_types, getExtensionPrompt, getExtensionPromptMaxDepth, substituteParams },
    { installChatRecovery }, { runHistoryRowCommand, runOptionsMenuCommand },
    { openAlternateGreetings, getCharacterPreparationCommands, installCharacterFileOperations },
    { normalizeReplyPipeline, pipelineTriggerTag }, { normalizeToolBindings }, { feature_settings },
    { scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices },
] = await Promise.all([
    import('/scripts/events.js'),
    import('/scripts/secrets.js'),
    import('/scripts/system-messages.js'),
    import('/scripts/tokenizers.js'),
    import('/scripts/keyboard.js'),
    import('/scripts/dynamic-styles.js'),
    import('/scripts/tags.js'),
    import('/scripts/chat-branch.js'),
    import('/scripts/utils.js'),
    import('/scripts/chats.js'), import('/scripts/openai.js'),
    import('/scripts/preset-manager.js'), import('/scripts/samplerSelect.js'),
    import('/scripts/a11y.js'), import('/scripts/frontend-frame-controller.js'),
    import('/scripts/main-chat-composer-service.js'), import('/scripts/message-dom-effects.js'),
    import('/scripts/popup.js'), import('/scripts/numeric-input-wheel.js'), import('/scripts/browser-fixes.js'),
    import('/scripts/autocomplete/MacroAutoComplete.js'), import('/scripts/deferred-panels.js'), import('/scripts/world-info.js'),
    import('/scripts/bulk-edit.js'), import('/scripts/reasoning.js'), import('/scripts/chat-memory-service.js'),
    import('/scripts/notifications.js'),
    import('/scripts/RossAscends-mods.js'), import('/scripts/chat-message-actions-controller.js'),
    import('/scripts/filters.js'),
    import('/scripts/dragdrop.js'), import(/* @vite-ignore */ chatOpsPath),
    import('/scripts/PromptManager.js'), import('/scripts/tool-bindings.js'),
    import('/scripts/message-service.js'), import(/* @vite-ignore */ promptRuntimePath),
    import('/scripts/chat-recovery-coordinator.js'),
    import('/scripts/workspace-interaction-commands.js'),
    import(/* @vite-ignore */ characterLifecyclePath),
    import('/scripts/reply-pipeline-core.js'),
    import('/scripts/tool-bindings-core.js'),
    import('/scripts/feature-settings.js'),
    import('/scripts/import-confirm-dialog.js'),
]);
const { initOpenAI, installOpenAIContext, installOpenAIPresetService, installProviderConnectionService, getOpenAIModelList, isOpenAIPresetDirty } = openAI;
const { setComposerDraftContext, renameComposerDraftContext, subscribeComposerState, requestComposerFocus } = composer;
eventSource.on(event_types.CHAT_CHANGED, refreshWorkspaceBackground);
const characterFiles = installCharacterFileOperations({ importFromExternalUrl, importTags, tag_import_setting, scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices });
    return { promptRuntimePath, chatOpsPath, characterLifecyclePath, eventSource, event_types, initSecrets, readSecretState, initSystemMessages, system_message_types, initTokenizers, countTokensOpenAIAsync, initKeyboard, initDynamicStyles, initTags, importTags, tag_import_setting, initBranchUI, showBranchChatButtons, delay, debounce, uuidv4, importFromExternalUrl, initChatUtilities, addDOMPurifyHooks, initPresetManager, installPresetManagerContext, initCustomSelectedSamplers, initAccessibility, initFrontendFrameController, bindMessageEditAutofit, bindMessageAvatarPreview, installPopupRuntime, Popup, bindNumericInputWheel, applyBrowserFixes, initMacroAutoComplete, registerPanelHook, initWorldInfo, rehydrateWorldInfoPanel, openWorkspaceShellWorldInfo, worldInfoSelectorRuntime, importEmbeddedWorldInfo, initBulkEdit, initReasoning, initChatMemory, getChatMemoryView, toastr, initRossMods, createChatMessageActionsController, DragAndDropHandler, loadEarlierChatMessages, installPromptManagerDomain, installToolBindingsServiceFactory, syncPipelineToolBindings, getMediaDisplay, getMediaIndex, name1, extension_prompt_roles, extension_prompt_types, getExtensionPrompt, getExtensionPromptMaxDepth, substituteParams, installChatRecovery, runHistoryRowCommand, runOptionsMenuCommand, openAlternateGreetings, getCharacterPreparationCommands, installCharacterFileOperations, normalizeReplyPipeline, pipelineTriggerTag, normalizeToolBindings, feature_settings, initOpenAI, installOpenAIContext, installOpenAIPresetService, installProviderConnectionService, getOpenAIModelList, isOpenAIPresetDirty, setComposerDraftContext, renameComposerDraftContext, subscribeComposerState, requestComposerFocus, openAI, composer, filters, characterFiles };
}
function createNativeStartupTaskGroup1(deps: Record<string, any>) {
    const { showBranchChatButtons, openWorkspaceShellWorldInfo, worldInfoSelectorRuntime, toastr, requestComposerFocus, composer, characterFiles } = deps;
    return {
composer,
characterFiles,
createCharacterExport({ createOrEditCharacter, getRequestHeaders }: {
    createOrEditCharacter: () => Promise<unknown>;
    getRequestHeaders: () => HeadersInit;
}) {
    const popup = getCharacterExportPopup();
    const command = createCharacterExportCommand({
        toastr, t, fetch, getRequestHeaders, createOrEditCharacter, exportCharacter,
        closeCharacterExportPopup: popup.closeCharacterExportPopup,
        getSelectedAvatar: () => this_chid == null ? undefined : characters[Number(this_chid)]?.avatar,
    });
    return (format: string) => command(format, popup.getExportPopupTarget());
},
worldInfoSelector: worldInfoSelectorRuntime,
showBranchChatButtons,
openWorldInfo: openWorkspaceShellWorldInfo,
requestComposerFocus,
    };
}
function createNativeStartupTaskGroup2(deps: Record<string, any>) {
    const { eventSource, event_types, countTokensOpenAIAsync, uuidv4, syncPipelineToolBindings, normalizeReplyPipeline, pipelineTriggerTag, normalizeToolBindings, feature_settings, openAI, getOpenAIModelList, isOpenAIPresetDirty } = deps;
    return {
createPromptPanelProps() {
    const presetService = openAI.getOpenAIPresetService();
    const currentOrder = () => openAI.promptManager?.getPromptOrderForCharacter(openAI.promptManager.activeCharacter) ?? [];
    const bridges = createGenerationPromptBridges({
        usesWorkspaceGeneration,
        getWorkspaceGenerationTarget,
        hasContinuableReply,
        getChat: () => chat,
        previewWorkspaceGeneration,
        previewNextGenerationRequest,
        createPromptPanelService,
        settings: () => openAI.oai_settings,
        order: currentOrder,
        ensureOrder: () => {
            const manager = openAI.promptManager;
            const character = manager?.activeCharacter;
            const exists = (manager?.serviceSettings?.prompt_order ?? [])
                .some((list: { character_id: unknown }) => String(list.character_id) === String(character?.id));
            if (!exists) manager?.addPromptOrderForCharacter(character, []);
            return currentOrder();
        },
        save: () => { void openAI.promptManager?.saveServiceSettings(); },
        syncTools: syncPipelineToolBindings,
        uuid: () => openAI.promptManager?.getUuidv4?.() ?? uuidv4(),
        dirty: isOpenAIPresetDirty,
        normalizePipeline: normalizeReplyPipeline,
        triggerTag: pipelineTriggerTag,
        toolNames: () => normalizeToolBindings(feature_settings.tool_bindings)
            .filter((binding: { enabled: boolean; stealth: boolean }) => binding.enabled && !binding.stealth)
            .map((binding: { name: string }) => binding.name),
        modelNames: () => getOpenAIModelList().map((model: { id: unknown }) => model.id)
            .filter((id: unknown): id is string => typeof id === 'string'),
        count: countTokensOpenAIAsync,
        lastRunCounts: () => openAI.promptManager?.tokenHandler?.getCounts?.() ?? {},
        bindEvents: (service: typeof presetService, changed: () => void) => {
            service.subscribe(changed);
            [event_types.OAI_PRESET_CHANGED_AFTER, event_types.PRESET_CHANGED, event_types.SETTINGS_UPDATED,
                event_types.CHAT_LOADED, event_types.CHAT_CHANGED, event_types.APP_INITIALIZED,
                event_types.CHAT_COMPLETION_PROMPT_READY].forEach(type => eventSource.on(type, changed));
        },
        openInspector: () => { void openPromptInspector(bridges.getPromptInspectorBridge()); },
        characterSelected: () => Boolean(openAI.promptManager?.activeCharacter),
        closeInspector: closePromptInspector,
    });
    return { bridge: bridges.getPromptPanelBridge(presetService), presetService };
},
    };
}
function createNativeStartupTaskGroup3(deps: Record<string, any>) {
    const { getChatMemoryView, toastr, installOpenAIPresetService, installProviderConnectionService } = deps;
    return {
installOpenAIServices: () => {
    installOpenAIPresetService(createPresetService);
    installProviderConnectionService({ connectProvider, testProviderConnection });
},
installAuxiliaryPanels: () => installAuxiliaryPanelPorts({
    canOpen: kind => {
        if (kind === 'chatMemory' && !getChatMemoryView()) {
            toastr.info('请先打开一个可用的会话。', '对话记忆');
            return false;
        }
        return true;
    },
    captureFocus: () => {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return null;
        // The menu item may still have a layout box during its exit animation.
        return active.closest('#options') ? document.getElementById('options_button') : active;
    },
    restoreFocus: focus => {
        // Modal teardown can move focus after the close event.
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
}),
    };
}
function createNativeStartupTaskGroup4(deps: Record<string, any>) {
    const { eventSource, event_types, initSecrets, readSecretState, initSystemMessages, system_message_types, initTokenizers, importTags, tag_import_setting, initPresetManager, installPresetManagerContext, Popup, importEmbeddedWorldInfo, DragAndDropHandler, loadEarlierChatMessages, installPromptManagerDomain, installToolBindingsServiceFactory, getMediaDisplay, getMediaIndex, name1, extension_prompt_roles, extension_prompt_types, getExtensionPrompt, getExtensionPromptMaxDepth, substituteParams, installChatRecovery, runHistoryRowCommand, runOptionsMenuCommand, openAlternateGreetings, getCharacterPreparationCommands, installOpenAIContext } = deps;
    return {
installUiContexts: (refreshChat: () => void) => {
    const settingsOwner = getWorkspaceSettingsOwner();
    installWorkspaceUiContexts({
        installChatRecovery, installOpenAIContext, installPresetManagerContext, installPromptManagerDomain, installToolBindingsServiceFactory,
        createPromptManagerDomain, createToolBindingsService,
        getAbortStatusCheck: () => settingsOwner.getAbortStatusCheck(),
        getMainApi: () => settingsOwner.getMainApi(),
        getName1: () => name1,
        getName2: () => name2,
        getExtensionPromptRoles: () => extension_prompt_roles,
        getExtensionPromptTypes: () => extension_prompt_types,
        getSystemMessageTypes: () => system_message_types,
        getExtensionPrompt, getExtensionPromptMaxDepth, getMediaDisplay, getMediaIndex,
        saveSettingsDebounced: requestSettingsSave,
        saveSettings: (loopCounter?: number, options?: unknown) => getInstalledWorkspaceSettingsLifecycle().saveSettings(loopCounter, options),
        setOnlineStatus: (value: unknown) => publishOnlineStatus(value, refreshChat, status => {
            void eventSource.emitAndWait(event_types.ONLINE_STATUS_CHANGED, status);
        }),
        substituteParams, withGeneratingModel,
        getCharacters: () => characters,
        getThisChid: () => this_chid,
    });
},
initSecrets, readSecretState, initSystemMessages, initTokenizers, initPresetManager,
runOptionsMenuCommand,
getCharacterPreparationTasks: () => createCharacterCompatibilityBindings({
    ...getCharacterPreparationCommands(),
    toggleCharacterExportPopup: getCharacterExportPopup().toggleCharacterExportPopup,
    getVisibleCharacterExportTrigger: getCharacterExportPopup().getVisibleCharacterExportTrigger,
    document, DragAndDropHandler, importTags, importEmbeddedWorldInfo,
    getSelectedCharacter: () => characters[Number(this_chid)], tagImportAsk: tag_import_setting.ASK,
    emitManagementDropdown: (target: EventTarget) => eventSource.emit(event_types.CHARACTER_MANAGEMENT_DROPDOWN, target),
}),
getChatPreparationTasks: (openCharacterLibrary: () => unknown) => createChatCompatibilityBindings({
    openAlternateGreetings, openCharacterLibrary,
    document, Element, DragAndDropHandler, HTMLInputElement, loadEarlierChatMessages, runHistoryRowCommand,
    getCharacterLibraryPopup: (node: Element) => Popup.util.popups.find((popup: { dlg: HTMLElement }) => popup.dlg.contains(node)),
}),
    };
}
function createNativeStartupTaskGroup5(deps: Record<string, any>) {
    const { addDOMPurifyHooks, installPopupRuntime, bindNumericInputWheel, applyBrowserFixes, createChatMessageActionsController } = deps;
    return {
initMessageActions: (closeReactMenu: () => void, refreshChat: () => void) => {
    createChatMessageActionsController(document, {
        animationDuration: animation_duration,
        animationEasing: animation_easing,
        onReactOwnedOutsideClick: closeReactMenu,
        onStateChanged: refreshChat,
    }).init();
},
uiTasks: { installPopupRuntime, bindNumericInputWheel, addDOMPurifyHooks, applyBrowserFixes },
    };
}
function createNativeStartupTaskGroup6(deps: Record<string, any>) {
    const { initMacroAutoComplete, registerPanelHook, initWorldInfo, rehydrateWorldInfoPanel, openWorkspaceShellWorldInfo, initBulkEdit, initReasoning, initChatMemory, initRossMods, subscribeComposerState } = deps;
    return {
hydrateFeatures: ({ scheduleChatPresentation, refreshChatPresentation, ...drawerCommands }: {
    scheduleChatPresentation: () => void;
    refreshChatPresentation: () => void;
    openWorkspaceShellSettings: () => Promise<unknown>;
}) => {
    const sendForm = document.getElementById('send_form');
    const formShell = document.getElementById('form_sheld');
    subscribeComposerState(scheduleChatPresentation);
    const presentationAttributes = ['class', 'style', 'hidden', 'aria-hidden'];
    if (sendForm instanceof HTMLElement) {
        new MutationObserver(scheduleChatPresentation).observe(sendForm, {
            attributes: true, childList: true, subtree: true, attributeFilter: presentationAttributes,
        });
    }
    if (formShell instanceof HTMLElement) {
        new MutationObserver(scheduleChatPresentation).observe(formShell, {
            attributes: true, attributeFilter: presentationAttributes,
        });
    }
    if (document.body instanceof HTMLBodyElement) {
        new MutationObserver(scheduleChatPresentation).observe(document.body, {
            attributes: true, attributeFilter: ['data-generating'],
        });
    }
    scheduleChatPresentation();
    initMacroAutoComplete();
    registerPanelHook('world-info-body', () => {
        applyWorldInfoNativeToolbarPresentation(document.querySelector('[data-deferred-panel="world-info-body"]'));
        applyWorldInfoNativeEditorPresentation(document.querySelector('#entry_edit_template'));
        initWorldInfo();
        rehydrateWorldInfoPanel({ resetEmptyEditor: false });
        refreshChatPresentation();
    });
    initWorldInfo();
    initRossMods({ ...drawerCommands, openWorkspaceShellPromptManager, openWorkspaceShellWorldInfo, drawerService: getInstalledWorkspaceDrawerService() });
    initBulkEdit();
    initReasoning();
    initChatMemory();
},
    };
}
function createNativeStartupTaskGroup7(deps: Record<string, any>) {
    const { eventSource, event_types, initKeyboard, initDynamicStyles, initTags, initBranchUI, delay, debounce, initChatUtilities, initCustomSelectedSamplers, initAccessibility, initFrontendFrameController, bindMessageEditAutofit, bindMessageAvatarPreview, initOpenAI, setComposerDraftContext, renameComposerDraftContext, filters } = deps;
    return {
preparationTasks: {
    initCharacterSearch: () => installCharacterLibrarySearch({
        document, debounce,
        applyFilter: (query: string) => filters.entitiesFilter.setFilterData(filters.FILTER_TYPES.SEARCH, query),
    }),
    bindMessageEditAutofit,
    bindAvatarPreview: () => bindMessageAvatarPreview({ getCharacters: () => characters, getDuration: () => animation_duration }),
    on: (event: string, handler: (...args: any[]) => void) => eventSource.on(event, handler),
    events: {
        chatChanged: event_types.CHAT_CHANGED,
        chatRenamed: event_types.CHAT_RENAMED,
        chatLoaded: event_types.CHAT_LOADED,
        messageReceived: event_types.MESSAGE_RECEIVED,
        moreMessagesLoaded: event_types.MORE_MESSAGES_LOADED,
        userMessageRendered: event_types.USER_MESSAGE_RENDERED,
    },
    setDraft: setComposerDraftContext,
    renameDraft: renameComposerDraftContext,
},
registerCoreModules: () => {
    initChatUtilities(mergeAttachmentFiles);
    initOpenAI();
},
initLateNativeFeatures: () => {
    initCustomSelectedSamplers();
    initAccessibility();
    initFrontendFrameController();
},
bindPostSettingsUi: () => {
    initKeyboard();
    initDynamicStyles();
    initTags();
    initBranchUI();
},
emitAppInitialized: () => eventSource.emit(event_types.APP_INITIALIZED),
emitAppReady: () => eventSource.emit(event_types.APP_READY),
fixViewport: () => fixViewport(delay),
    };
}
export async function loadWorkspaceNativeStartupTasks() {
    const deps = await importNativeStartupModules();
    return {
    ...createNativeStartupTaskGroup1(deps),
    ...createNativeStartupTaskGroup2(deps),
    ...createNativeStartupTaskGroup3(deps),
    ...createNativeStartupTaskGroup4(deps),
    ...createNativeStartupTaskGroup5(deps),
    ...createNativeStartupTaskGroup6(deps),
    ...createNativeStartupTaskGroup7(deps),
    };
}
