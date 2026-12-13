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
        const path = new URL('/scripts/feature-settings.js', location.href).href;
        const { initCoreFeatures } = await import(/* @vite-ignore */ path);
        await initCoreFeatures();
    },
    notifyCoreFailure: async () => {
        const i18nPath = new URL('/scripts/i18n.js', location.href).href;
        const notificationsPath = new URL('/scripts/notifications.js', location.href).href;
        const [{ t }, { default: toastr }] = await Promise.all([
            import(/* @vite-ignore */ i18nPath), import(/* @vite-ignore */ notificationsPath),
        ]);
        toastr.error(t`Built-in features could not be loaded right now.`, t`Startup failed`);
    },
    logError: (message, error) => console.error(message, error),
    requestIdle: callback => requestIdleCallback(callback),
    ensureWorldInfo: async () => {
        const path = new URL('/scripts/deferred-panels.js', location.href).href;
        const { ensurePanel } = await import(/* @vite-ignore */ path);
        await ensurePanel('world-info-body');
    },
});

function nativeStartupPaths() {
const eventsPath = new URL('/scripts/events.js', location.href).href;
const secretsPath = new URL('/scripts/secrets.js', location.href).href;
const systemMessagesPath = new URL('/scripts/system-messages.js', location.href).href;
const messageServicePath = new URL('/scripts/message-service.js', location.href).href;
const promptRuntimePath = new URL('/react/login/workspace/prompt-runtime.js', location.href).href;
const tokenizersPath = new URL('/scripts/tokenizers.js', location.href).href;
const keyboardPath = new URL('/scripts/keyboard.js', location.href).href;
const dynamicStylesPath = new URL('/scripts/dynamic-styles.js', location.href).href;
const tagsPath = new URL('/scripts/tags.js', location.href).href;
const branchPath = new URL('/scripts/chat-branch.js', location.href).href;
const utilsPath = new URL('/scripts/utils.js', location.href).href;
const chatsPath = new URL('/scripts/chats.js', location.href).href;
const openAiPath = new URL('/scripts/openai.js', location.href).href;
const presetsPath = new URL('/scripts/preset-manager.js', location.href).href;
const promptManagerPath = new URL('/scripts/PromptManager.js', location.href).href;
const toolBindingsPath = new URL('/scripts/tool-bindings.js', location.href).href;
const samplersPath = new URL('/scripts/samplerSelect.js', location.href).href;
const a11yPath = new URL('/scripts/a11y.js', location.href).href;
const framesPath = new URL('/scripts/frontend-frame-controller.js', location.href).href;
const composerPath = new URL('/scripts/main-chat-composer-service.js', location.href).href;
const messageEffectsPath = new URL('/scripts/message-dom-effects.js', location.href).href;
const popupPath = new URL('/scripts/popup.js', location.href).href;
const wheelPath = new URL('/scripts/numeric-input-wheel.js', location.href).href;
const browserFixesPath = new URL('/scripts/browser-fixes.js', location.href).href;
const autocompletePath = new URL('/scripts/autocomplete/MacroAutoComplete.js', location.href).href;
const panelsPath = new URL('/scripts/deferred-panels.js', location.href).href;
const worldInfoPath = new URL('/scripts/world-info.js', location.href).href;
const bulkEditPath = new URL('/scripts/bulk-edit.js', location.href).href;
const reasoningPath = new URL('/scripts/reasoning.js', location.href).href;
const memoryPath = new URL('/scripts/chat-memory-service.js', location.href).href;
const notificationsPath = new URL('/scripts/notifications.js', location.href).href;
const rossPath = new URL('/scripts/RossAscends-mods.js', location.href).href;
const actionsPath = new URL('/scripts/chat-message-actions-controller.js', location.href).href;
const filtersPath = new URL('/scripts/filters.js', location.href).href;
const dragDropPath = new URL('/scripts/dragdrop.js', location.href).href;
const chatOpsPath = new URL('/react/login/workspace/chat-ops.js', location.href).href;
const characterLifecyclePath = new URL('/react/login/workspace/character-lifecycle.js', location.href).href;
const chatRecoveryPath = new URL('/scripts/chat-recovery-coordinator.js', location.href).href;
const interactionCommandsPath = new URL('/scripts/workspace-interaction-commands.js', location.href).href;
const pipelineCorePath = new URL('/scripts/reply-pipeline-core.js', location.href).href;
const toolBindingsCorePath = new URL('/scripts/tool-bindings-core.js', location.href).href;
const featureSettingsPath = new URL('/scripts/feature-settings.js', location.href).href;
const importConfirmPath = new URL('/scripts/import-confirm-dialog.js', location.href).href;
    return { eventsPath, secretsPath, systemMessagesPath, messageServicePath, promptRuntimePath, tokenizersPath, keyboardPath, dynamicStylesPath, tagsPath, branchPath, utilsPath, chatsPath, openAiPath, presetsPath, promptManagerPath, toolBindingsPath, samplersPath, a11yPath, framesPath, composerPath, messageEffectsPath, popupPath, wheelPath, browserFixesPath, autocompletePath, panelsPath, worldInfoPath, bulkEditPath, reasoningPath, memoryPath, notificationsPath, rossPath, actionsPath, filtersPath, dragDropPath, chatOpsPath, characterLifecyclePath, chatRecoveryPath, interactionCommandsPath, pipelineCorePath, toolBindingsCorePath, featureSettingsPath, importConfirmPath };
}
async function importNativeStartupModules() {
    const { eventsPath, secretsPath, systemMessagesPath, messageServicePath, promptRuntimePath, tokenizersPath, keyboardPath, dynamicStylesPath, tagsPath, branchPath, utilsPath, chatsPath, openAiPath, presetsPath, promptManagerPath, toolBindingsPath, samplersPath, a11yPath, framesPath, composerPath, messageEffectsPath, popupPath, wheelPath, browserFixesPath, autocompletePath, panelsPath, worldInfoPath, bulkEditPath, reasoningPath, memoryPath, notificationsPath, rossPath, actionsPath, filtersPath, dragDropPath, chatOpsPath, characterLifecyclePath, chatRecoveryPath, interactionCommandsPath, pipelineCorePath, toolBindingsCorePath, featureSettingsPath, importConfirmPath } = nativeStartupPaths();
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
    importConfirm,
] = await Promise.all([
    import(/* @vite-ignore */ eventsPath),
    import(/* @vite-ignore */ secretsPath),
    import(/* @vite-ignore */ systemMessagesPath),
    import(/* @vite-ignore */ tokenizersPath),
    import(/* @vite-ignore */ keyboardPath),
    import(/* @vite-ignore */ dynamicStylesPath),
    import(/* @vite-ignore */ tagsPath),
    import(/* @vite-ignore */ branchPath),
    import(/* @vite-ignore */ utilsPath),
    import(/* @vite-ignore */ chatsPath), import(/* @vite-ignore */ openAiPath),
    import(/* @vite-ignore */ presetsPath), import(/* @vite-ignore */ samplersPath),
    import(/* @vite-ignore */ a11yPath), import(/* @vite-ignore */ framesPath),
    import(/* @vite-ignore */ composerPath), import(/* @vite-ignore */ messageEffectsPath),
    import(/* @vite-ignore */ popupPath), import(/* @vite-ignore */ wheelPath), import(/* @vite-ignore */ browserFixesPath),
    import(/* @vite-ignore */ autocompletePath), import(/* @vite-ignore */ panelsPath), import(/* @vite-ignore */ worldInfoPath),
    import(/* @vite-ignore */ bulkEditPath), import(/* @vite-ignore */ reasoningPath), import(/* @vite-ignore */ memoryPath),
    import(/* @vite-ignore */ notificationsPath),
    import(/* @vite-ignore */ rossPath), import(/* @vite-ignore */ actionsPath),
    import(/* @vite-ignore */ filtersPath),
    import(/* @vite-ignore */ dragDropPath), import(/* @vite-ignore */ chatOpsPath),
    import(/* @vite-ignore */ promptManagerPath), import(/* @vite-ignore */ toolBindingsPath),
    import(/* @vite-ignore */ messageServicePath), import(/* @vite-ignore */ promptRuntimePath),
    import(/* @vite-ignore */ chatRecoveryPath),
    import(/* @vite-ignore */ interactionCommandsPath),
    import(/* @vite-ignore */ characterLifecyclePath),
    import(/* @vite-ignore */ pipelineCorePath),
    import(/* @vite-ignore */ toolBindingsCorePath),
    import(/* @vite-ignore */ featureSettingsPath),
    import(/* @vite-ignore */ importConfirmPath),
]);
const { initOpenAI, installOpenAIContext, installOpenAIPresetService, installProviderConnectionService } = openAI;
const { setComposerDraftContext, renameComposerDraftContext, subscribeComposerState, requestComposerFocus } = composer;
eventSource.on(event_types.CHAT_CHANGED, refreshWorkspaceBackground);
const characterFiles = installCharacterFileOperations({ importFromExternalUrl, importTags, tag_import_setting, ...importConfirm });
    return { eventsPath, secretsPath, systemMessagesPath, messageServicePath, promptRuntimePath, tokenizersPath, keyboardPath, dynamicStylesPath, tagsPath, branchPath, utilsPath, chatsPath, openAiPath, presetsPath, promptManagerPath, toolBindingsPath, samplersPath, a11yPath, framesPath, composerPath, messageEffectsPath, popupPath, wheelPath, browserFixesPath, autocompletePath, panelsPath, worldInfoPath, bulkEditPath, reasoningPath, memoryPath, notificationsPath, rossPath, actionsPath, filtersPath, dragDropPath, chatOpsPath, characterLifecyclePath, chatRecoveryPath, interactionCommandsPath, pipelineCorePath, toolBindingsCorePath, featureSettingsPath, importConfirmPath, eventSource, event_types, initSecrets, readSecretState, initSystemMessages, system_message_types, initTokenizers, countTokensOpenAIAsync, initKeyboard, initDynamicStyles, initTags, importTags, tag_import_setting, initBranchUI, showBranchChatButtons, delay, debounce, uuidv4, importFromExternalUrl, initChatUtilities, addDOMPurifyHooks, initPresetManager, installPresetManagerContext, initCustomSelectedSamplers, initAccessibility, initFrontendFrameController, bindMessageEditAutofit, bindMessageAvatarPreview, installPopupRuntime, Popup, bindNumericInputWheel, applyBrowserFixes, initMacroAutoComplete, registerPanelHook, initWorldInfo, rehydrateWorldInfoPanel, openWorkspaceShellWorldInfo, worldInfoSelectorRuntime, importEmbeddedWorldInfo, initBulkEdit, initReasoning, initChatMemory, getChatMemoryView, toastr, initRossMods, createChatMessageActionsController, DragAndDropHandler, loadEarlierChatMessages, installPromptManagerDomain, installToolBindingsServiceFactory, syncPipelineToolBindings, getMediaDisplay, getMediaIndex, name1, extension_prompt_roles, extension_prompt_types, getExtensionPrompt, getExtensionPromptMaxDepth, substituteParams, installChatRecovery, runHistoryRowCommand, runOptionsMenuCommand, openAlternateGreetings, getCharacterPreparationCommands, installCharacterFileOperations, normalizeReplyPipeline, pipelineTriggerTag, normalizeToolBindings, feature_settings, initOpenAI, installOpenAIContext, installOpenAIPresetService, installProviderConnectionService, setComposerDraftContext, renameComposerDraftContext, subscribeComposerState, requestComposerFocus, openAI, composer, filters, importConfirm, characterFiles };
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
    const { eventSource, event_types, countTokensOpenAIAsync, uuidv4, syncPipelineToolBindings, normalizeReplyPipeline, pipelineTriggerTag, normalizeToolBindings, feature_settings, openAI } = deps;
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
        dirty: openAI.isOpenAIPresetDirty,
        normalizePipeline: normalizeReplyPipeline,
        triggerTag: pipelineTriggerTag,
        toolNames: () => normalizeToolBindings(feature_settings.tool_bindings)
            .filter((binding: { enabled: boolean; stealth: boolean }) => binding.enabled && !binding.stealth)
            .map((binding: { name: string }) => binding.name),
        modelNames: () => openAI.getOpenAIModelList().map((model: { id: unknown }) => model.id)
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
