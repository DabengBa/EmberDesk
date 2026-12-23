/**
 * Single controlled test & performance harness bridge for the single-entry React SPA.
 *
 * Only loaded lazily via `globalThis.__emberDeskTest` when running under browser
 * automation (`navigator.webdriver === true`) or explicit opt-in query flags
 * (`?emberdesk_test_hooks=1` / `?emberdesk_perf_hooks=1`). Normal production
 * sessions never download or execute this module.
 */

type ModuleLoader = () => Promise<Record<string, unknown>>;

async function loadFoundationModule(): Promise<Record<string, unknown>> {
    const parts = await Promise.all([
        import('./constants'),
        import('./request-context'),
        import('./event-emitter'),
        import('./events'),
        import('./i18n/ui-locale'),
        import('./i18n/data'),
        import('./i18n/runtime'),
        import('./user'),
        import('./templates'),
        import('./tokenizers/index'),
        import('./utils/index'),
        import('./shared-libs'),
        import('./indexeddb-kv'),
        import('./regex/engine.ts'),
        import('./regex/shell-context.ts'),
        import('./world-info/ui-ports.js'),
        import('../stores/composer-store'),
        import('./chat/ui-motion'),
        import('./tool-bindings-core'),
        import('./characters/external-media-authorization'),
        import('./keyboard'),
        import('./chat/ops-shell-context'),
        import('./chat/external-media-policy'),
        import('./chat/message-shell-context'),
        import('./chat/message-css-policy'),
        import('./chat/purify-hooks'),
        import('./chat/pending-attachment'),
        import('./chat/neutral-state'),
        import('./characters/authoring-save-result'),
        import('./characters/book-entry-ids'),
        import('./characters/card-replacement'),
        import('./characters/lifecycle-shell-context'),
        import('./characters/sort-save-guard'),
        import('./characters/version'),
        import('./characters/delete-preflight'),
        import('./characters/external-import'),
    ]);
    return Object.assign({}, ...parts) as Record<string, unknown>;
}

type ContextModules = {
    foundation: Record<string, unknown>;
    chatMod: typeof import('./chat/index.js');
    charLifecycle: typeof import('./characters/character-lifecycle-service.js');
    charsMod: typeof import('./characters/workspace-characters');
    settingsMod: typeof import('./settings/workspace-settings');
    chatState: typeof import('../stores/chat-store');
    genRuntime: typeof import('./generation/runtime.js');
    chatOps: typeof import('./chat/chat-ops-service.js');
    settingsRuntime: typeof import('./settings/runtime.ts');
    actionLoader: typeof import('./dom/action-loader.ts');
};

let cachedContextModules: Promise<ContextModules> | null = null;

function loadContextModules(): Promise<ContextModules> {
    cachedContextModules ??= Promise.all([
        loadFoundationModule(),
        import('./chat/index.js'),
        import('./characters/character-lifecycle-service.js'),
        import('./characters/workspace-characters'),
        import('./settings/workspace-settings'),
        import('../stores/chat-store'),
        import('./generation/runtime.js'),
        import('./chat/chat-ops-service.js'),
        import('./settings/runtime.ts'),
        import('./dom/action-loader.ts'),
    ]).then(([
        foundation,
        chatMod,
        charLifecycle,
        charsMod,
        settingsMod,
        chatState,
        genRuntime,
        chatOps,
        settingsRuntime,
        actionLoader,
    ]) => ({
        foundation,
        chatMod,
        charLifecycle,
        charsMod,
        settingsMod,
        chatState,
        genRuntime,
        chatOps,
        settingsRuntime,
        actionLoader,
    }));
    return cachedContextModules;
}

function buildSyncTestContext(mods: ContextModules): Record<string, unknown> {
    const {
        foundation,
        chatMod,
        charLifecycle,
        charsMod,
        settingsMod,
        chatState,
        genRuntime,
        chatOps,
        settingsRuntime,
        actionLoader,
    } = mods;

    const getCharacterLifecycleShellContext = foundation.getCharacterLifecycleShellContext as () => {
        state: { menu_type: unknown; create_save: unknown };
    };
    const getCharacterSource = (chId: unknown = charsMod.this_chid) =>
        charsMod.getCharacterSource(charsMod.characters, chId as number);

    return {
        accountStorage: settingsMod.accountStorage,
        chat: chatState.chat,
        characters: charsMod.characters,
        name1: genRuntime.name1,
        name2: charsMod.name2,
        characterId: charsMod.this_chid,
        chatId: charsMod.this_chid === undefined ? undefined : charsMod.characters[Number(charsMod.this_chid)]?.chat,
        getCurrentChatId: charsMod.getCurrentChatId,
        getRequestHeaders: foundation.getRequestHeaders,
        reloadCurrentChat: chatOps.reloadCurrentChat,
        renameChat: chatOps.renameChat,
        saveSettingsDebounced: settingsMod.requestSettingsSave,
        onlineStatus: settingsMod.online_status,
        maxContext: Number(genRuntime.max_context),
        chatMetadata: chatState.chat_metadata,
        saveMetadataDebounced: settingsRuntime.saveMetadataDebounced,
        streamingProcessor: genRuntime.streamingProcessor,
        eventSource: foundation.eventSource,
        eventTypes: foundation.event_types,
        addOneMessage: genRuntime.addOneMessage,
        deleteLastMessage: chatOps.deleteLastMessage,
        deleteMessage: chatOps.deleteMessage,
        generate: genRuntime.Generate,
        sendStreamingRequest: genRuntime.sendStreamingRequest,
        sendGenerationRequest: genRuntime.sendGenerationRequest,
        stopGeneration: genRuntime.stopGeneration,
        tokenizers: foundation.tokenizers,
        getTextTokens: foundation.getTextTokens,
        getTokenCount: foundation.getTokenCount,
        getTokenCountAsync: foundation.getTokenCountAsync,
        extensionPrompts: genRuntime.extension_prompts,
        setExtensionPrompt: genRuntime.setExtensionPrompt,
        updateChatMetadata: chatState.updateChatMetadata,
        saveChat: chatOps.saveChatConditional,
        openCharacterChat: chatOps.openCharacterChat,
        saveMetadata: chatOps.saveMetadata,
        sendSystemMessage: genRuntime.sendSystemMessage,
        activateSendButtons: (...args: unknown[]) => (genRuntime.getGenerationShellContext().activateSendButtons as (...a: unknown[]) => unknown)(...args),
        deactivateSendButtons: (...args: unknown[]) => (genRuntime.getGenerationShellContext().deactivateSendButtons as (...a: unknown[]) => unknown)(...args),
        saveReply: genRuntime.saveReply,
        substituteParams: genRuntime.substituteParams,
        substituteParamsExtended: genRuntime.substituteParamsExtended,
        timestampToMoment: foundation.timestampToMoment,
        registerHelper: () => {},
        registerMacro: genRuntime.MacrosParser.registerMacro.bind(genRuntime.MacrosParser),
        unregisterMacro: genRuntime.MacrosParser.unregisterMacro.bind(genRuntime.MacrosParser),
        registerFunctionTool: genRuntime.ToolManager.registerFunctionTool.bind(genRuntime.ToolManager),
        unregisterFunctionTool: genRuntime.ToolManager.unregisterFunctionTool.bind(genRuntime.ToolManager),
        isToolCallingSupported: genRuntime.ToolManager.isToolCallingSupported.bind(genRuntime.ToolManager),
        canPerformToolCalls: genRuntime.ToolManager.canPerformToolCalls.bind(genRuntime.ToolManager),
        ToolManager: genRuntime.ToolManager,
        registerDebugFunction: settingsRuntime.registerDebugFunction,
        callPopup: chatMod.callPopup,
        callGenericPopup: settingsRuntime.callGenericPopup,
        showLoader: settingsRuntime.showLoader,
        hideLoader: settingsRuntime.hideLoader,
        mainApi: settingsMod.main_api,
        featureSettings: settingsRuntime.feature_settings,
        getTokenizerModel: foundation.getTokenizerModel,
        generateQuietPrompt: genRuntime.generateQuietPrompt,
        generateRaw: genRuntime.generateRaw,
        generateRawData: genRuntime.generateRawData,
        writeExtensionField: settingsRuntime.writeExtensionField,
        writeExtensionFieldBulk: settingsRuntime.writeExtensionFieldBulk,
        getThumbnailUrl: charsMod.getThumbnailUrl,
        selectCharacterById: charLifecycle.selectCharacterById,
        messageFormatting: genRuntime.messageFormatting,
        shouldSendOnEnter: settingsRuntime.shouldSendOnEnter,
        isMobile: settingsRuntime.isMobile,
        t: foundation.t,
        translate: foundation.translate,
        getCurrentLocale: foundation.getCurrentLocale,
        addLocaleData: foundation.addLocaleData,
        tags: charsMod.tags,
        tagMap: charsMod.tag_map,
        menuType: getCharacterLifecycleShellContext().state.menu_type,
        createCharacterData: getCharacterLifecycleShellContext().state.create_save,
        event_types: foundation.event_types,
        Popup: settingsRuntime.Popup,
        POPUP_TYPE: settingsRuntime.POPUP_TYPE,
        POPUP_RESULT: settingsRuntime.POPUP_RESULT,
        chatCompletionSettings: genRuntime.oai_settings,
        powerUserSettings: settingsRuntime.power_user,
        getUserAvatarUrl: () => charsMod.default_user_avatar,
        getCharacterAvatarUrl: (characterId: unknown = charsMod.this_chid) => genRuntime.getCharacterAvatar(characterId as number),
        getCharacters: charLifecycle.getCharacters,
        getOneCharacter: charLifecycle.getOneCharacter,
        getCharacterCardFields: genRuntime.getCharacterCardFields,
        getCharacterSource,
        importFromExternalUrl: settingsRuntime.importFromExternalUrl,
        importTags: charsMod.importTags,
        uuidv4: foundation.uuidv4,
        humanizedDateTime: settingsRuntime.humanizedDateTime,
        updateMessageBlock: genRuntime.updateMessageBlock,
        appendMediaToMessage: genRuntime.appendMediaToMessage,
        ensureMessageMediaIsArray: genRuntime.ensureMessageMediaIsArray,
        getMediaDisplay: genRuntime.getMediaDisplay,
        getMediaIndex: genRuntime.getMediaIndex,
        scrollChatToBottom: genRuntime.scrollChatToBottom,
        scrollOnMediaLoad: genRuntime.scrollOnMediaLoad,
        macros: genRuntime.macros,
        loader: actionLoader.loader,
        variables: {
            local: {
                get: genRuntime.getLocalVariable,
                set: genRuntime.setLocalVariable,
                del: genRuntime.deleteLocalVariable,
                add: genRuntime.addLocalVariable,
                inc: genRuntime.incrementLocalVariable,
                dec: genRuntime.decrementLocalVariable,
                has: genRuntime.existsLocalVariable,
            },
            global: {
                get: genRuntime.getGlobalVariable,
                set: genRuntime.setGlobalVariable,
                del: genRuntime.deleteGlobalVariable,
                add: genRuntime.addGlobalVariable,
                inc: genRuntime.incrementGlobalVariable,
                dec: genRuntime.decrementGlobalVariable,
                has: genRuntime.existsGlobalVariable,
            },
        },
        loadWorldInfo: charsMod.loadWorldInfo,
        saveWorldInfo: charsMod.saveWorldInfo,
        reloadWorldInfoEditor: charsMod.reloadEditor,
        updateWorldInfoList: charsMod.updateWorldInfoList,
        convertCharacterBook: charsMod.convertCharacterBook,
        getWorldInfoPrompt: charsMod.getWorldInfoPrompt,
        getWorldInfoNames: () => Array.isArray(charsMod.world_names) ? [...charsMod.world_names] : [],
        extractMessageFromData: genRuntime.extractMessageFromData,
        getPresetManager: genRuntime.getPresetManager,
        getChatCompletionModel: genRuntime.getChatCompletionModel,
        printMessages: chatOps.printMessages,
        clearChat: chatOps.clearChat,
        ChatCompletionService: genRuntime.ChatCompletionService,
        updateReasoningUI: genRuntime.updateReasoningUI,
        parseReasoningFromString: genRuntime.parseReasoningFromString,
        unshallowCharacter: charLifecycle.unshallowCharacter,
        chatMemory: {
            getView: genRuntime.getChatMemoryView,
            subscribe: genRuntime.subscribeChatMemory,
            updateSettings: genRuntime.updateChatMemorySettings,
            regenerate: genRuntime.regenerateChatMemoryTurn,
            retry: genRuntime.retryChatMemoryTurn,
            setPinned: genRuntime.setChatMemoryPinned,
            runImmediateConsolidation: genRuntime.runImmediateMemoryConsolidation,
        },
        symbols: {
            ignore: foundation.IGNORE_SYMBOL,
        },
        constants: {
            unset: settingsRuntime.UNSET_VALUE,
        },
    };
}

export async function getWorkspaceTestContext(): Promise<Record<string, unknown>> {
    const mods = await loadContextModules();
    return buildSyncTestContext(mods);
}

const MODULE_LOADERS: Record<string, ModuleLoader> = {
    'st-context': async () => {
        const mods = await loadContextModules();
        return {
            getContext: () => buildSyncTestContext(mods),
        };
    },
    'foundation': loadFoundationModule,
    'action-loader': () => import('./dom/action-loader.ts') as Promise<Record<string, unknown>>,
    'notifications': () => import('./notifications.ts') as Promise<Record<string, unknown>>,
    'drawer-domain': () => import('./workspace-drawer-domain') as Promise<Record<string, unknown>>,
    'drawer-state': () => import('./workspace-drawer-state') as Promise<Record<string, unknown>>,
    'route-bridge': () => import('./workspace-route-sync') as Promise<Record<string, unknown>>,
    'startup-profile': () => import('./workspace-startup-profile.ts') as Promise<Record<string, unknown>>,
    'realtime': () => import('./workspace-realtime-coordinator.ts') as Promise<Record<string, unknown>>,
    'auxiliary-panels': () => import('./workspace/auxiliary-panels') as Promise<Record<string, unknown>>,
    'motion': () => import('./workspace-motion') as Promise<Record<string, unknown>>,
    'popup-panels': () => import('./workspace/popup-panels') as Promise<Record<string, unknown>>,
    'settings': () => import('./settings/workspace-settings') as Promise<Record<string, unknown>>,
    'characters': () => import('./characters/workspace-characters') as Promise<Record<string, unknown>>,
    'character-lifecycle': () => import('./characters/character-lifecycle-service.js') as Promise<Record<string, unknown>>,
    'chat': () => import('./chat/index.js') as Promise<Record<string, unknown>>,
    'chat-ops': () => import('./chat/chat-ops-service.js') as Promise<Record<string, unknown>>,
    'chat-render-model': () => import('./chat/chat-render-model.js') as Promise<Record<string, unknown>>,
    'chat-state': () => import('../stores/chat-store') as Promise<Record<string, unknown>>,
    'options-menu-state': () => import('../components/options-menu/options-menu-state') as Promise<Record<string, unknown>>,
    'generation-service': () => import('./generation/service') as Promise<Record<string, unknown>>,
    'generation-attempt': () => import('./generation/attempt-executor') as Promise<Record<string, unknown>>,
    'settings-runtime': () => import('./settings/runtime.ts') as Promise<Record<string, unknown>>,
    'character-library-runtime': () => import('./characters/library-runtime.js') as Promise<Record<string, unknown>>,
    'character-lifecycle-ports': () => import('./characters/lifecycle-ports.js') as Promise<Record<string, unknown>>,
    'chat-session-runtime': () => import('./chat/session-runtime.js') as Promise<Record<string, unknown>>,
    'chat-history-runtime': () => import('./chat/history-runtime.js') as Promise<Record<string, unknown>>,
    'main-chat-runtime': () => import('../components/main-chat/main-chat-runtime.ts') as Promise<Record<string, unknown>>,
    'generation-runtime': () => import('./generation/runtime.js') as Promise<Record<string, unknown>>,
    'world-info-panel': async () => {
        const [ui, store] = await Promise.all([
            import('./world-info/world-info-panel-ui.js'),
            import('./world-info/panel-store'),
        ]);
        return { ...ui, ...store };
    },
    'local-dialogs': () => import('./dialogs/local-dialogs.ts') as Promise<Record<string, unknown>>,
    'message-service': () => import('./chat/messages/message-service.js') as Promise<Record<string, unknown>>,
    'popup': () => import('./dialogs/popup.ts') as Promise<Record<string, unknown>>,
    'popup-runtime': () => import('../components/local-dialogs/PopupRuntime') as Promise<Record<string, unknown>>,
    'tags': () => import('./tags/index.ts') as Promise<Record<string, unknown>>,
    'world-info': () => import('./world-info/world-info.js') as Promise<Record<string, unknown>>,
    'world-info-state': () => import('./world-info/world-info-state.js') as Promise<Record<string, unknown>>,
    'world-info-service': () => import('./world-info/world-info-service.js') as Promise<Record<string, unknown>>,
    'world-info-import-ui': () => import('./world-info/world-info-import-ui.js') as Promise<Record<string, unknown>>,
    'workspace-interaction-commands': () => import('./workspace/interaction-commands.ts') as Promise<Record<string, unknown>>,
    'chats': () => import('./chat/runtime/chats.js') as Promise<Record<string, unknown>>,
    'power-user': () => import('./settings/power-user.ts') as Promise<Record<string, unknown>>,
    'feature-settings': () => import('./settings/feature-settings.ts') as Promise<Record<string, unknown>>,
    'workspace-panels-react-bridge': () => import('./workspace/panels-bridge.ts') as Promise<Record<string, unknown>>,
    'utils': () => import('./utils/utils.ts') as Promise<Record<string, unknown>>,
    'main-chat-failure': () => import('./chat/runtime/main-chat-failure.js') as Promise<Record<string, unknown>>,
    'frontend-frame': () => import('./frontend-frames/frontend-frame.ts') as Promise<Record<string, unknown>>,
    'system-messages': () => import('./chat/messages/system-messages.js') as Promise<Record<string, unknown>>,
    'chat-branch': () => import('./chat/runtime/chat-branch.js') as Promise<Record<string, unknown>>,
    'chat-message-render-service': () => import('./chat/messages/chat-message-render-service.js') as Promise<Record<string, unknown>>,
    'chat-message-actions-controller': () => import('./chat/messages/chat-message-actions-controller.js') as Promise<Record<string, unknown>>,
    'chat-memory-core': () => import('./chat/memory/chat-memory-core.js') as Promise<Record<string, unknown>>,
    'workspace-realtime': () => import('./realtime/workspace-realtime.ts') as Promise<Record<string, unknown>>,
    'macros': () => import('./macros/legacy-macros.js') as Promise<Record<string, unknown>>,
    'macros/macro-system': () => import('./macros/macro-system.js') as Promise<Record<string, unknown>>,
    'macros/engine/MacroEngine': () => import('./macros/engine/MacroEngine.js') as Promise<Record<string, unknown>>,
    'macros/engine/MacroEnvBuilder': () => import('./macros/engine/MacroEnvBuilder.js') as Promise<Record<string, unknown>>,
    'macros/engine/MacroRegistry': () => import('./macros/engine/MacroRegistry.js') as Promise<Record<string, unknown>>,
    'macros/engine/MacroBrowser': () => import('./macros/engine/MacroBrowser.js') as Promise<Record<string, unknown>>,
    'autocomplete/MacroAutoComplete': () => import('./macros/autocomplete/MacroAutoComplete.js') as Promise<Record<string, unknown>>,
    'autocomplete/MacroAutoCompleteOption': () => import('./macros/autocomplete/MacroAutoCompleteOption.js') as Promise<Record<string, unknown>>,
    'autocomplete/EnhancedMacroAutoCompleteOption': () => import('./macros/autocomplete/EnhancedMacroAutoCompleteOption.js') as Promise<Record<string, unknown>>,
};

export async function loadWorkspaceTestModule(key: string): Promise<Record<string, unknown>> {
    const loader = MODULE_LOADERS[key];
    if (!loader) {
        throw new Error(`Unknown workspace test module key: "${key}"`);
    }
    return loader();
}
