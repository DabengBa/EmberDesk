import { createDeferredWorkspaceStartup, fixViewport } from '../lib/workspace-startup';
import { createWorkspaceStartupProfile, getWorkspaceStartupProfile } from '../lib/workspace-startup-profile.js';
import { exportCharacter, mergeAttachmentFiles } from '../lib/history-panel-service';
import { getInstalledWorkspaceDrawerService, openWorkspaceShellPromptManager } from '../lib/workspace-drawer-domain';
import { animation_duration, animation_easing } from '../lib/workspace-motion';
import { characters, getCharacterExportPopup, name2, this_chid } from './workspace-characters';
import { createCharacterExportCommand } from '../lib/characters/card-operations.js';
import { t } from '../lib/i18n/index.ts';
import { installCharacterLibrarySearch } from '../lib/characters/character-library-owner.js';
import { createChatCompatibilityBindings } from '../lib/chat/runtime-lifecycle.js';
import { createCharacterCompatibilityBindings } from '../lib/characters/authoring-ops.js';
import { installWorkspaceUiContexts } from '../lib/workspace-ui-contexts';
import { createPromptManagerDomain } from '../lib/prompt-manager';
import { createGenerationPromptBridges } from '../lib/generation/facade.js';
import { previewNextGenerationRequest } from '../lib/generation/service';
import { chat } from '../stores/chat-store';
import { getWorkspaceGenerationTarget, hasContinuableReply, previewWorkspaceGeneration, usesWorkspaceGeneration } from '../lib/generation/facade.js';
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

export let CLIENT_VERSION = 'EmberDesk:UNKNOWN:dev';

export function cancelWorkspaceSpeech(): void {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

export const deferredStartup = createDeferredWorkspaceStartup({
    fetchVersion: async () => (await fetch('/version')).json(),
    setClientVersion: version => { CLIENT_VERSION = version; },
    measure: (stage, task) => createWorkspaceStartupProfile(getWorkspaceStartupProfile()).measureStartupStage(stage, task),
    initCoreFeatures: async () => {
        const { initCoreFeatures } = await import('../lib/settings/feature-settings.js');
        await initCoreFeatures();
    },
    notifyCoreFailure: async () => {
        const [{ t }, { default: toastr }] = await Promise.all([
            import('../lib/i18n/runtime.ts'), import('./workspace-notifications.js'),
        ]);
        toastr.error(t`Built-in features could not be loaded right now.`, t`Startup failed`);
    },
    logError: (message, error) => console.error(message, error),
    requestIdle: callback => requestIdleCallback(callback),
});

async function importNativeStartupModules() {
    const chatOpsPath = new URL('/react/login/workspace/chat-ops.js', location.href).href;
    const characterLifecyclePath = new URL('/react/login/workspace/character-lifecycle.js', location.href).href;
    const [
        { eventSource, event_types }, { initSecrets, readSecretState }, { initSystemMessages, system_message_types }, { initTokenizers, countTokensOpenAIAsync },
        { initKeyboard }, { initDynamicStyles }, { initTags, importTags, tag_import_setting }, { initBranchUI, showBranchChatButtons }, { delay, debounce, uuidv4 }, { importFromExternalUrl, extractDataFromPng, checkOverwriteExistingData, getSortableDelay },
        { initChatUtilities, addDOMPurifyHooks }, openAI, { initPresetManager, installPresetManagerContext },
        { initCustomSelectedSamplers }, { initAccessibility }, { initFrontendFrameController, isFrontendContent },
        composer, { bindMessageEditAutofit, bindMessageAvatarPreview },
        { installPopupRuntime, Popup, callGenericPopup, POPUP_TYPE, POPUP_RESULT }, { bindNumericInputWheel }, { applyBrowserFixes },
        { initMacroAutoComplete }, { initWorldInfo, openWorkspaceShellWorldInfo, importEmbeddedWorldInfo },
        { initBulkEdit }, { initReasoning }, { initChatMemory, getChatMemoryView }, { default: toastr }, { initRossMods, registerHistoryRowCommand, isMobile, getMessageTimeStamp, humanizedDateTime }, { createChatMessageActionsController },
        filters, { DragAndDropHandler }, { loadEarlierChatMessages, saveMetadata }, { installPromptManagerDomain }, { installToolBindingsServiceFactory, syncPipelineToolBindings },
        { getMediaDisplay, getMediaIndex }, { name1, extension_prompt_roles, extension_prompt_types, getExtensionPrompt, getExtensionPromptMaxDepth, substituteParams },
        { installChatRecovery }, { runHistoryRowCommand, runOptionsMenuCommand },
        { openAlternateGreetings, getCharacterPreparationCommands, installCharacterFileOperations, installCharacterLifecycleEvents },
        { normalizeReplyPipeline, pipelineTriggerTag }, { normalizeToolBindings }, { feature_settings, saveMetadataDebounced, registerFeatureSettingsContext },
        { scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices },
        { showLocalDialog }, { getCustomStoppingStrings, forceCharacterEditorTokenize },
    ] = await Promise.all([
        import('../lib/events.ts'),
        import('../lib/generation/secrets.js'),
        import('../lib/chat/messages/system-messages.js'),
        import('../lib/tokenizers/index.ts'),
        import('../lib/keyboard.ts'),
        import('../lib/dom/dynamic-styles.js'),
        import('../lib/tags/index.js'),
        import('../lib/chat/runtime/chat-branch.js'),
        import('../lib/utils/index.ts'),
        import('../lib/utils/utils.js'),
        import('../lib/chat/runtime/chats.js'), import('../lib/generation/openai/openai.js'),
        import('../lib/generation/presets/preset-manager.js'), import('../lib/generation/presets/samplerSelect.js'),
        import('../lib/dom/a11y.js'), import('../lib/frontend-frames/frontend-frame-controller.js'),
        import('../stores/composer-store'), import('../lib/chat/messages/message-dom-effects.js'),
        import('../lib/dialogs/popup.js'), import('../lib/dom/numeric-input-wheel.js'), import('../lib/dom/browser-fixes.js'),
        import('../lib/macros/autocomplete/MacroAutoComplete.js'), import('../lib/world-info/world-info.js'),
        import('../lib/characters/bulk-edit/bulk-edit.js'), import('../lib/chat/reasoning/reasoning.js'), import('../lib/chat/memory/chat-memory-service.js'),
        import('./workspace-notifications.js'),
        import('../lib/dom/RossAscends-mods.js'), import('../lib/chat/messages/chat-message-actions-controller.js'),
        import('../lib/characters/filters.js'),
        import('../lib/dom/dragdrop.js'), import(/* @vite-ignore */ chatOpsPath),
        import('../lib/generation/presets/PromptManager.js'), import('../lib/generation/tools/tool-bindings.js'),
        import('../lib/chat/messages/message-service.js'), import('../lib/generation/prompt-runtime.js'),
        import('../lib/chat/runtime/chat-recovery-coordinator.js'),
        import('./workspace-interaction-commands.js'),
        import(/* @vite-ignore */ characterLifecyclePath),
        import('../lib/generation/pipeline/reply-pipeline-core.js'),
        import('../lib/tool-bindings-core'),
        import('../lib/settings/feature-settings.js'),
        import('../lib/characters/import-confirm/dialog.js'),
        import('../lib/dialogs/local-dialogs.js'),
        import('../lib/settings/power-user.js'),
    ]);
    registerFeatureSettingsContext(() => ({ characterId: this_chid, characters, saveMetadata }));
    registerHistoryRowCommand(runHistoryRowCommand);
    const { initOpenAI, installOpenAIContext, installOpenAIPresetService, installProviderConnectionService, getOpenAIModelList, isOpenAIPresetDirty } = openAI;
    const { setComposerDraftContext, renameComposerDraftContext, subscribeComposerState, requestComposerFocus } = composer;
    const [{ registerMacrosShellContext }, { registerWorldInfoUiPorts }, { registerReasoningShellContext }, { registerChatMessageUiPorts }, { registerGenerationUiPorts }] = await Promise.all([
        import('../lib/macros/shell-context.js'),
        import('../lib/world-info/ui-ports.js'),
        import('../lib/chat/reasoning/shell-context.js'),
        import('../lib/chat/messages/ui-ports.js'),
        import('../lib/generation/ui-ports.js'),
    ]);
    registerMacrosShellContext({ isMobile, feature_settings });
    registerWorldInfoUiPorts({ extractDataFromPng, checkOverwriteExistingData, DragAndDropHandler, callGenericPopup, Popup, POPUP_TYPE });
    registerReasoningShellContext({ chat_completion_sources: openAI.chat_completion_sources, getChatCompletionModel: openAI.getChatCompletionModel, oai_settings: openAI.oai_settings });
    registerChatMessageUiPorts({ callGenericPopup, Popup, POPUP_RESULT, POPUP_TYPE, isFrontendContent, getMessageTimeStamp, humanizedDateTime, DragAndDropHandler });
    registerGenerationUiPorts({ feature_settings, saveMetadataDebounced, showLocalDialog, callGenericPopup, Popup, POPUP_TYPE, POPUP_RESULT, getCustomStoppingStrings, forceCharacterEditorTokenize, getContext: () => { const id = this_chid; return { chatId: id !== undefined ? characters[Number(id)]?.chat : undefined, name2 }; }, getSortableDelay });
    eventSource.on(event_types.CHAT_CHANGED, refreshWorkspaceBackground);
    installCharacterLifecycleEvents((event: keyof typeof event_types, ...args: unknown[]) => eventSource.emit(event_types[event], ...args));
    const characterFiles = installCharacterFileOperations({ importFromExternalUrl, importTags, tag_import_setting, scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices });
    return {
        eventSource, event_types, initSecrets, readSecretState, initSystemMessages, system_message_types, initTokenizers, countTokensOpenAIAsync,
        initKeyboard, initDynamicStyles, initTags, importTags, tag_import_setting, initBranchUI, showBranchChatButtons, delay, debounce, uuidv4,
        initChatUtilities, addDOMPurifyHooks, initPresetManager, installPresetManagerContext, initCustomSelectedSamplers, initAccessibility, initFrontendFrameController,
        bindMessageEditAutofit, bindMessageAvatarPreview, installPopupRuntime, Popup, bindNumericInputWheel, applyBrowserFixes,
        initMacroAutoComplete, initWorldInfo, openWorkspaceShellWorldInfo, importEmbeddedWorldInfo, initBulkEdit, initReasoning, initChatMemory, getChatMemoryView,
        toastr, initRossMods, createChatMessageActionsController, DragAndDropHandler, loadEarlierChatMessages, installPromptManagerDomain, installToolBindingsServiceFactory,
        syncPipelineToolBindings, getMediaDisplay, getMediaIndex, name1, extension_prompt_roles, extension_prompt_types, getExtensionPrompt, getExtensionPromptMaxDepth,
        substituteParams, installChatRecovery, runHistoryRowCommand, runOptionsMenuCommand, openAlternateGreetings, getCharacterPreparationCommands,
        normalizeReplyPipeline, pipelineTriggerTag, normalizeToolBindings, feature_settings, initOpenAI, installOpenAIContext, installOpenAIPresetService,
        installProviderConnectionService, getOpenAIModelList, isOpenAIPresetDirty, setComposerDraftContext, renameComposerDraftContext, subscribeComposerState,
        requestComposerFocus, openAI, composer, filters, characterFiles,
    };
}

type NativeStartupDeps = Awaited<ReturnType<typeof importNativeStartupModules>>;

function buildPromptPanelPropsFactory(deps: NativeStartupDeps) {
    const { eventSource, event_types, countTokensOpenAIAsync, uuidv4, syncPipelineToolBindings, normalizeReplyPipeline, pipelineTriggerTag, normalizeToolBindings, feature_settings, openAI, getOpenAIModelList, isOpenAIPresetDirty } = deps;
    return () => {
        const presetService = openAI.getOpenAIPresetService();
        const getPromptManager = () => openAI.promptManager as Record<string, any> | null | undefined;
        const currentOrder = () => getPromptManager()?.getPromptOrderForCharacter(getPromptManager()?.activeCharacter) ?? [];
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
                const manager = getPromptManager();
                const character = manager?.activeCharacter;
                const exists = (manager?.serviceSettings?.prompt_order ?? [])
                    .some((list: { character_id: unknown }) => String(list.character_id) === String(character?.id));
                if (!exists) manager?.addPromptOrderForCharacter(character, []);
                return currentOrder();
            },
            save: () => { void getPromptManager()?.saveServiceSettings(); },
            syncTools: syncPipelineToolBindings,
            uuid: () => getPromptManager()?.getUuidv4?.() ?? uuidv4(),
            dirty: isOpenAIPresetDirty,
            normalizePipeline: normalizeReplyPipeline,
            triggerTag: pipelineTriggerTag,
            toolNames: () => normalizeToolBindings(feature_settings.tool_bindings)
                .filter((binding: { enabled: boolean; stealth: boolean }) => binding.enabled && !binding.stealth)
                .map((binding: { name: string }) => binding.name),
            modelNames: () => getOpenAIModelList().map((model: { id: unknown }) => model.id)
                .filter((id: unknown): id is string => typeof id === 'string'),
            count: countTokensOpenAIAsync,
            lastRunCounts: () => getPromptManager()?.tokenHandler?.getCounts?.() ?? {},
            bindEvents: (service: typeof presetService, changed: () => void) => {
                service.subscribe(changed);
                [event_types.OAI_PRESET_CHANGED_AFTER, event_types.PRESET_CHANGED, event_types.SETTINGS_UPDATED,
                    event_types.CHAT_LOADED, event_types.CHAT_CHANGED, event_types.APP_INITIALIZED,
                    event_types.CHAT_COMPLETION_PROMPT_READY].forEach(type => eventSource.on(type, changed));
            },
            openInspector: () => { void openPromptInspector(bridges.getPromptInspectorBridge()); },
            characterSelected: () => Boolean(getPromptManager()?.activeCharacter),
            closeInspector: closePromptInspector,
        });
        return { bridge: bridges.getPromptPanelBridge(presetService), presetService };
    };
}

function buildAuxiliaryPanelInstaller({ getChatMemoryView, toastr }: NativeStartupDeps) {
    return () => installAuxiliaryPanelPorts({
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
    });
}

function buildFeatureHydrator(deps: NativeStartupDeps) {
    const { initMacroAutoComplete, initWorldInfo, openWorkspaceShellWorldInfo, initBulkEdit, initReasoning, initChatMemory, initRossMods, subscribeComposerState } = deps;
    return ({ scheduleChatPresentation, refreshChatPresentation: _refreshChatPresentation, ...drawerCommands }: {
        scheduleChatPresentation: () => void;
        refreshChatPresentation?: () => void;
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
        initWorldInfo();
        initRossMods({ ...drawerCommands, openWorkspaceShellPromptManager, openWorkspaceShellWorldInfo, drawerService: getInstalledWorkspaceDrawerService() });
        initBulkEdit();
        initReasoning();
        initChatMemory();
    };
}

export async function loadWorkspaceNativeStartupTasks() {
    const deps = await importNativeStartupModules();
    const {
        eventSource, event_types, initSecrets, readSecretState, initSystemMessages, system_message_types, initTokenizers,
        initKeyboard, initDynamicStyles, initTags, importTags, tag_import_setting, initBranchUI, showBranchChatButtons, delay, debounce,
        initChatUtilities, addDOMPurifyHooks, initPresetManager, installPresetManagerContext, initCustomSelectedSamplers, initAccessibility, initFrontendFrameController,
        bindMessageEditAutofit, bindMessageAvatarPreview, installPopupRuntime, Popup, bindNumericInputWheel, applyBrowserFixes,
        openWorkspaceShellWorldInfo, importEmbeddedWorldInfo, toastr, createChatMessageActionsController, DragAndDropHandler, loadEarlierChatMessages,
        installPromptManagerDomain, installToolBindingsServiceFactory, getMediaDisplay, getMediaIndex, name1, extension_prompt_roles, extension_prompt_types,
        getExtensionPrompt, getExtensionPromptMaxDepth, substituteParams, installChatRecovery, runHistoryRowCommand, runOptionsMenuCommand,
        openAlternateGreetings, getCharacterPreparationCommands, initOpenAI, installOpenAIContext, installOpenAIPresetService, installProviderConnectionService,
        setComposerDraftContext, renameComposerDraftContext, requestComposerFocus, composer, filters, characterFiles,
    } = deps;

    return {
        composer,
        characterFiles,
        showBranchChatButtons,
        openWorldInfo: openWorkspaceShellWorldInfo,
        requestComposerFocus,
        initSecrets, readSecretState, initSystemMessages, initTokenizers, initPresetManager,
        runOptionsMenuCommand,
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
        createPromptPanelProps: buildPromptPanelPropsFactory(deps),
        installOpenAIServices: () => {
            installOpenAIPresetService(createPresetService);
            installProviderConnectionService({ connectProvider, testProviderConnection });
        },
        installAuxiliaryPanels: buildAuxiliaryPanelInstaller(deps),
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
        initMessageActions: (closeReactMenu: () => void, refreshChat: () => void) => {
            createChatMessageActionsController(document, {
                animationDuration: animation_duration,
                animationEasing: animation_easing,
                onReactOwnedOutsideClick: closeReactMenu,
                onStateChanged: refreshChat,
            }).init();
        },
        uiTasks: { installPopupRuntime, bindNumericInputWheel, addDOMPurifyHooks, applyBrowserFixes },
        hydrateFeatures: buildFeatureHydrator(deps),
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
