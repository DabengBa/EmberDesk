import { getGenerationShellContext } from '/react/login/workspace/generation-runtime.js';
import { getCharacterLifecycleShellContext } from '/react/login/workspace/foundation.js';
import { callPopup } from '/react/login/workspace/chat.js';
import {
    getCharacters,
    getOneCharacter,
    unshallowCharacter,
} from '/react/login/workspace/character-lifecycle.js';
import {
    characters,
    this_chid,
    name2,
    default_user_avatar,
    getThumbnailUrl,
    getCharacterSource as getCharacterSourceFromCard,
    getCurrentChatId,
} from '/react/login/workspace/characters.js';
import {
    main_api,
    online_status,
    requestSettingsSave as saveSettingsDebounced,
} from '/react/login/workspace/settings.js';
import {
    chat,
    chat_metadata,
    updateChatMetadata,
} from '/react/login/workspace/chat-state.js';
import {
    extractMessageFromData,
    getCharacterCardFields,
    name1,
    setExtensionPrompt,
    substituteParams,
    substituteParamsExtended,
} from '/react/login/workspace/generation-runtime.js';
import {
    addOneMessage,
    appendMediaToMessage,
    ensureMessageMediaIsArray,
    getCharacterAvatar,
    getMediaDisplay,
    getMediaIndex,
    messageFormatting,
    saveReply,
    scrollOnMediaLoad,
    scrollChatToBottom,
    updateMessageBlock,
} from '/react/login/workspace/generation-runtime.js';
import { sendSystemMessage } from '/react/login/workspace/generation-runtime.js';
import {
    clearChat,
    deleteLastMessage,
    deleteMessage,
    openCharacterChat,
    printMessages,
    reloadCurrentChat,
    renameChat,
    saveChatConditional,
    saveMetadata,
} from '/react/login/workspace/chat-ops.js';
import { selectCharacterById } from '/react/login/workspace/character-lifecycle.js';
import { max_context, getChatCompletionModel, oai_settings } from '/react/login/workspace/generation-runtime.js';
import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { getRequestHeaders } from '/react/login/workspace/foundation.js';
import {
    feature_settings,
    renderFeatureTemplate,
    renderFeatureTemplateAsync,
    saveMetadataDebounced,
    UNSET_VALUE,
    writeExtensionField,
    writeExtensionFieldBulk,
} from './feature-settings.js';

import {
    extension_prompts,
    streamingProcessor,
    Generate,
    generateQuietPrompt,
    generateRaw,
    generateRawData,
    stopGeneration,
    sendGenerationRequest,
    sendStreamingRequest,
} from '/react/login/workspace/generation-runtime.js';
import { addLocaleData, getCurrentLocale, t, translate } from '/react/login/workspace/foundation.js';
import { hideLoader, showLoader } from './loader.js';
import { loader } from '/react/login/workspace/action-loader.js';
import { MacrosParser, macros } from '/react/login/workspace/generation-runtime.js';
import { callGenericPopup, Popup, POPUP_RESULT, POPUP_TYPE } from './popup.js';
import { power_user, registerDebugFunction } from './power-user.js';
import { getPresetManager } from '/react/login/workspace/generation-runtime.js';
import { humanizedDateTime, isMobile, shouldSendOnEnter } from './RossAscends-mods.js';

import { tag_map, tags, importTags } from '/react/login/workspace/characters.js';
import { tokenizers, getTextTokens, getTokenCount, getTokenCountAsync, getTokenizerModel } from '/react/login/workspace/foundation.js';
import { ToolManager } from '/react/login/workspace/generation-runtime.js';
import { accountStorage } from '/react/login/workspace/settings.js';
import { timestampToMoment, uuidv4, importFromExternalUrl } from './utils.js';
import { addGlobalVariable, addLocalVariable, decrementGlobalVariable, decrementLocalVariable, deleteGlobalVariable, deleteLocalVariable, existsGlobalVariable, existsLocalVariable, getGlobalVariable, getLocalVariable, incrementGlobalVariable, incrementLocalVariable, setGlobalVariable, setLocalVariable } from '/react/login/workspace/generation-runtime.js';
import { convertCharacterBook, getWorldInfoPrompt, loadWorldInfo, reloadEditor, saveWorldInfo, updateWorldInfoList, world_names } from '/react/login/workspace/characters.js';
import { ChatCompletionService } from '/react/login/workspace/generation-runtime.js';
import { updateReasoningUI, parseReasoningFromString, getChatMemoryView, runImmediateMemoryConsolidation, subscribeChatMemory, updateChatMemorySettings, regenerateChatMemoryTurn, retryChatMemoryTurn, setChatMemoryPinned } from '/react/login/workspace/generation-runtime.js';
import { IGNORE_SYMBOL } from '/react/login/workspace/foundation.js';

// Builders keep the extension surface intact while staying within the
// complexity budget. Both read the module imports directly; no state is owned.
function buildExtensionApiContext() {
    return {
        accountStorage,
        chat,
        characters,
        name1,
        name2,
        characterId: this_chid,
        chatId: characters[this_chid]?.chat,
        getCurrentChatId,
        getRequestHeaders,
        reloadCurrentChat,
        renameChat,
        saveSettingsDebounced,
        onlineStatus: online_status,
        maxContext: Number(max_context),
        chatMetadata: chat_metadata,
        saveMetadataDebounced,
        streamingProcessor,
        eventSource,
        eventTypes: event_types,
        addOneMessage,
        deleteLastMessage,
        deleteMessage,
        generate: Generate,
        sendStreamingRequest,
        sendGenerationRequest,
        stopGeneration,
        tokenizers,
        /** Returns a Promise of token IDs. */
        getTextTokens,
        /** Returns a Promise of the token count. @deprecated Use getTokenCountAsync instead */
        getTokenCount,
        getTokenCountAsync,
        extensionPrompts: extension_prompts,
        setExtensionPrompt,
        updateChatMetadata,
        saveChat: saveChatConditional,
        openCharacterChat,
        saveMetadata,
        sendSystemMessage,
        activateSendButtons: (...args) => getGenerationShellContext().activateSendButtons(...args),
        deactivateSendButtons: (...args) => getGenerationShellContext().deactivateSendButtons(...args),
        saveReply,
        substituteParams,
        substituteParamsExtended,
        timestampToMoment,
        registerHelper: () => { }, // @deprecated Handlebars for extensions are no longer supported.
        /** @deprecated Use `macros.register(name, { handler, description })` from scripts/macros/macro-system.js instead. */
        registerMacro: MacrosParser.registerMacro.bind(MacrosParser),
        /** @deprecated Use `macros.registry.unregisterMacro(name)` from scripts/macros/macro-system.js instead. */
        unregisterMacro: MacrosParser.unregisterMacro.bind(MacrosParser),
        registerFunctionTool: ToolManager.registerFunctionTool.bind(ToolManager),
        unregisterFunctionTool: ToolManager.unregisterFunctionTool.bind(ToolManager),
        isToolCallingSupported: ToolManager.isToolCallingSupported.bind(ToolManager),
        canPerformToolCalls: ToolManager.canPerformToolCalls.bind(ToolManager),
        ToolManager,
        registerDebugFunction,
        renderFeatureTemplate, // @deprecated Use renderFeatureTemplateAsync instead.
        renderFeatureTemplateAsync,
        callPopup, // @deprecated Use callGenericPopup or Popup instead.
        callGenericPopup,
        showLoader, // @deprecated Use loader.show instead.
        hideLoader, // @deprecated Use loader.hide instead.
        mainApi: main_api,
        featureSettings: feature_settings,
        getTokenizerModel,
        generateQuietPrompt,
        generateRaw,
        generateRawData,
        writeExtensionField,
        writeExtensionFieldBulk,
        getThumbnailUrl,
        selectCharacterById,
        messageFormatting,
        shouldSendOnEnter,
        isMobile,
        t,
        translate,
        getCurrentLocale,
        addLocaleData,
    };
}

function buildLegacyCompatContext(getCharacterSource) {
    return {
        tags,
        tagMap: tag_map,
        menuType: getCharacterLifecycleShellContext().state.menu_type,
        createCharacterData: getCharacterLifecycleShellContext().state.create_save,
        /** @deprecated Legacy snake-case naming, compatibility with old extensions */
        event_types: event_types,
        Popup,
        POPUP_TYPE,
        POPUP_RESULT,
        chatCompletionSettings: oai_settings,
        powerUserSettings: power_user,
        getUserAvatarUrl: () => default_user_avatar,
        getCharacterAvatarUrl: (characterId = this_chid) => getCharacterAvatar(characterId),
        getCharacters,
        getOneCharacter,
        getCharacterCardFields,
        getCharacterSource,
        importFromExternalUrl,
        importTags,
        uuidv4,
        humanizedDateTime,
        updateMessageBlock,
        appendMediaToMessage,
        ensureMessageMediaIsArray,
        getMediaDisplay,
        getMediaIndex,
        scrollChatToBottom,
        scrollOnMediaLoad,
        macros,
        loader,
        variables: {
            local: {
                get: getLocalVariable,
                set: setLocalVariable,
                del: deleteLocalVariable,
                add: addLocalVariable,
                inc: incrementLocalVariable,
                dec: decrementLocalVariable,
                has: existsLocalVariable,
            },
            global: {
                get: getGlobalVariable,
                set: setGlobalVariable,
                del: deleteGlobalVariable,
                add: addGlobalVariable,
                inc: incrementGlobalVariable,
                dec: decrementGlobalVariable,
                has: existsGlobalVariable,
            },
        },
        loadWorldInfo,
        saveWorldInfo,
        reloadWorldInfoEditor: reloadEditor,
        updateWorldInfoList,
        convertCharacterBook,
        getWorldInfoPrompt,
        getWorldInfoNames: () => Array.isArray(world_names) ? [...world_names] : [],

        extractMessageFromData,
        getPresetManager,
        getChatCompletionModel,
        printMessages,
        clearChat,
        ChatCompletionService,
        updateReasoningUI,
        parseReasoningFromString,
        unshallowCharacter,
        chatMemory: {
            getView: getChatMemoryView,
            subscribe: subscribeChatMemory,
            updateSettings: updateChatMemorySettings,
            regenerate: regenerateChatMemoryTurn,
            retry: retryChatMemoryTurn,
            setPinned: setChatMemoryPinned,
            runImmediateConsolidation: runImmediateMemoryConsolidation,
        },
        symbols: {
            ignore: IGNORE_SYMBOL,
        },
        constants: {
            unset: UNSET_VALUE,
        },
    };
}

export function getContext() {
    const getCharacterSource = (chId = this_chid) => getCharacterSourceFromCard(characters, chId);
    return {
        ...buildExtensionApiContext(),
        ...buildLegacyCompatContext(getCharacterSource),
    };
}
