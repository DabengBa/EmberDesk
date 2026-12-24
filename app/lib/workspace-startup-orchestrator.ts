import { fixViewport } from './workspace-startup';
import { CLIENT_VERSION, cancelWorkspaceSpeech, deferredStartup } from './workspace-startup-state';
import { exportCharacter, mergeAttachmentFiles } from './history-panel-service';
import { getInstalledWorkspaceDrawerService, openWorkspaceShellPromptManager } from './workspace-drawer-domain';
import { animation_duration, animation_easing } from './workspace-motion';
import { characters, getCharacterExportPopup, name2, this_chid } from './characters/workspace-characters';
import { createCharacterExportCommand } from './characters/card-operations.ts';
import { t } from './i18n/index.ts';
import { installCharacterLibrarySearch } from './characters/character-library-owner.ts';
import { createChatCompatibilityBindings } from './chat/runtime-lifecycle.ts';
import { createCharacterCompatibilityBindings } from './characters/authoring-ops.ts';
import { installWorkspaceUiContexts } from './workspace-ui-contexts';
import { createPromptManagerDomain } from './prompt-manager';
import { createGenerationPromptBridges } from './generation/facade.ts';
import { previewNextGenerationRequest } from './generation/service';
import { chat } from '../stores/chat-store';
import { getWorkspaceGenerationTarget, hasContinuableReply, previewWorkspaceGeneration, usesWorkspaceGeneration } from './generation/facade.ts';
import { createPromptPanelService } from './prompt-panel-service';
import { createToolBindingsService } from './tool-bindings-service';
import { createPresetService } from './preset-service';
import { connectProvider, testProviderConnection } from './provider-connection-service';
import { getWorkspaceSettingsOwner } from '../stores/workspace-settings-store';
import { requestSettingsSave } from './settings/save-entry';
import { publishOnlineStatus } from './settings/connection';
import { getInstalledWorkspaceSettingsLifecycle, refreshWorkspaceBackground } from './settings/workspace-settings';
import { withGeneratingModel } from './generation/shared-state';
import { closePromptInspector, installAuxiliaryPanelPorts, openPromptInspector } from './workspace/auxiliary-panels';

export { CLIENT_VERSION, cancelWorkspaceSpeech, deferredStartup };

async function importNativeStartupModules() {
    const [
        { eventSource, event_types }, { initSecrets, readSecretState }, { initSystemMessages, system_message_types }, { initTokenizers, countTokensOpenAIAsync },
        { initKeyboard }, { initDynamicStyles }, { initTags, importTags, tag_import_setting }, { initBranchUI, showBranchChatButtons }, { delay, debounce, uuidv4 }, { importFromExternalUrl, extractDataFromPng, checkOverwriteExistingData },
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
        import('./events.ts'),
        import('./generation/secrets.ts'),
        import('./chat/messages/system-messages.ts'),
        import('./tokenizers/index.ts'),
        import('./keyboard.ts'),
        import('./dom/dynamic-styles.ts'),
        import('./tags/index.ts'),
        import('./chat/runtime/chat-branch.ts'),
        import('./utils/index.ts'),
        import('./utils/utils.ts'),
        import('./chat/runtime/chats.ts'), import('./generation/openai/openai.ts'),
        import('./generation/presets/preset-manager.ts'), import('./generation/presets/samplerSelect.ts'),
        import('./dom/a11y.ts'), import('./frontend-frames/frontend-frame-controller.ts'),
        import('../stores/composer-store'), import('./chat/messages/message-dom-effects.ts'),
        import('./dialogs/popup.ts'), import('./dom/numeric-input-wheel.ts'), import('./dom/browser-fixes.ts'),
        import('./macros/autocomplete/MacroAutoComplete.ts'), import('./world-info/world-info.ts'),
        import('./characters/bulk-edit/bulk-edit.ts'), import('./chat/reasoning/reasoning.ts'), import('./chat/memory/chat-memory-service.ts'),
        import('./notifications.ts'),
        import('./dom/RossAscends-mods.ts'), import('./chat/messages/chat-message-actions-controller.ts'),
        import('./characters/filters.ts'),
        import('./dom/dragdrop.ts'), import('./chat/chat-ops-service.ts'),
        import('./generation/presets/PromptManager.ts'), import('./generation/tools/tool-bindings.ts'),
        import('./chat/messages/message-service.ts'), import('./generation/prompt-runtime.ts'),
        import('./chat/runtime/chat-recovery-coordinator.ts'),
        import('./workspace/interaction-commands.ts'),
        import('./characters/character-lifecycle-service.ts'),
        import('./generation/pipeline/reply-pipeline-core.ts'),
        import('./tool-bindings-core'),
        import('./settings/feature-settings.ts'),
        import('./characters/import-confirm/dialog.ts'),
        import('./dialogs/local-dialogs.ts'),
        import('./settings/power-user.ts'),
    ]);
    registerFeatureSettingsContext(() => ({ characterId: this_chid, characters, saveMetadata }));
    registerHistoryRowCommand(runHistoryRowCommand);
    const { initOpenAI, installOpenAIContext, installOpenAIPresetService, installProviderConnectionService, getOpenAIModelList, isOpenAIPresetDirty } = openAI;
    const { setComposerDraftContext, renameComposerDraftContext, subscribeComposerState, requestComposerFocus } = composer;
    const [{ registerMacrosShellContext }, { registerWorldInfoUiPorts }, { registerReasoningShellContext }, { registerChatMessageUiPorts }, { registerGenerationUiPorts }] = await Promise.all([
        import('./macros/shell-context.ts'),
        import('./world-info/ui-ports.ts'),
        import('./chat/reasoning/shell-context.ts'),
        import('./chat/messages/ui-ports.ts'),
        import('./generation/ui-ports.ts'),
    ]);
    registerMacrosShellContext({ isMobile, feature_settings });
    registerWorldInfoUiPorts({ extractDataFromPng, checkOverwriteExistingData, DragAndDropHandler, callGenericPopup, Popup, POPUP_TYPE });
    registerReasoningShellContext({ chat_completion_sources: openAI.chat_completion_sources, getChatCompletionModel: openAI.getChatCompletionModel, oai_settings: openAI.oai_settings });
    registerChatMessageUiPorts({ callGenericPopup, Popup, POPUP_RESULT, POPUP_TYPE, isFrontendContent, getMessageTimeStamp, humanizedDateTime, DragAndDropHandler });
    registerGenerationUiPorts({ feature_settings, saveMetadataDebounced, showLocalDialog, callGenericPopup, Popup, POPUP_TYPE, POPUP_RESULT, getCustomStoppingStrings, forceCharacterEditorTokenize, getContext: () => { const id = this_chid; return { chatId: id !== undefined ? characters[Number(id)]?.chat : undefined, name2 }; } });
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
        createCharacterExport: ({ createOrEditCharacter, getRequestHeaders }: {
            createOrEditCharacter: () => Promise<unknown>;
            getRequestHeaders: () => HeadersInit;
        }) => {
            const popup = getCharacterExportPopup();
            const command = createCharacterExportCommand({
                toastr, t, fetch, getRequestHeaders, createOrEditCharacter, exportCharacter,
                closeCharacterExportPopup: popup.closeCharacterExportPopup,
                getSelectedAvatar: () => this_chid == null ? undefined : characters[Number(this_chid)]?.avatar,
            });
            return (format: string) => command(format, popup.getExportPopupTarget() as { avatar?: string; presaved?: boolean } | undefined);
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
                    eventSource.emitAndWait(event_types.ONLINE_STATUS_CHANGED, status);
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
                document, debounce: <T extends (...args: any[]) => unknown>(fn: T) => debounce(fn) as unknown as T,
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
            void initCustomSelectedSamplers();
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
