import { getWorkspaceBulkDeleteController } from '/react/login/workspace/dialogue.js';
import { is_send_press, extension_prompts, setExtensionPrompts } from '/react/login/workspace/generation-compat.js';
import { characters, this_chid, name2, menu_type, getCurrentChatId } from '/react/login/workspace/characters.js';
import { selected_button, writeSelectedButton, setCharacterId, setCharacterName } from '../characters/lifecycle-ports.js';
import { power_user, applyStylePins } from '/scripts/power-user.js';
import {
    delay,
    sortMoments,
    timestampToMoment,
    waitUntilCondition,
    flashHighlight,
    isElementInViewport,
    uuidv4,
    equalsIgnoreCaseAndAccents,
    clamp,
} from '../utils/index.ts';
import { DEFAULT_SAVE_EDIT_TIMEOUT } from '../constants.ts';
import { cancelDebouncedMetadataSave } from '/scripts/feature-settings.js';
import { t } from '../i18n/runtime.ts';
import { saveTokenCache } from '../tokenizers/index.ts';
import { loader } from '../../compat/workspace-action-loader.js';
import {
    chat,
    chat_metadata,
    isChatSaving,
    setChatMetadata,
    setChatSaving,
    editedMessageId as this_edit_mes_id,
    setEditedMessageId,
} from '/react/login/workspace/chat-state.js';
import { POPUP_TYPE, Popup, callGenericPopup } from '/scripts/popup.js';
import { event_types, eventSource } from '../events.ts';
import { compressRequest } from '/scripts/request-compression.js';
import { unshallowCharacter } from '../characters/character-lifecycle-service.js';
import { openCharacterChatLegacy } from './chat-ops-service.js';
import {
    mainChatVisibleStartIndices,
    deleteMainChatMessageListScrollSnapshot,
    queueMainChatMessageListScrollRestore,
    hasMainChatMessageListScrollRestore,
    persistMainChatMessageListScrollSnapshotBeforeClear,
    getMainChatReactVisibleWindow,
    reactMainChatProjectionCleared,
    writeReactMainChatProjectionCleared,
    mainChatMessageUiState,
    mountReactMainChatMessageListPanel,
    chatRoot,
    redisplayChat,
    getChatMessageCommands,
    closeMessageEditor,
} from '../../components/main-chat/main-chat-runtime.js';
import { itemizedPrompts, generationCaller } from '../generation/runtime.js';
import { setActiveCharacter } from '../settings/runtime.js';
import { select_rm_characters } from '../characters/library-runtime.js';
import { syncWorkspaceSessionFromRuntime } from '/react/login/workspace/route-bridge.js';
import { getLastMessageId } from '/scripts/macros.js';
import { humanizedDateTime } from '/scripts/RossAscends-mods.js';
import { system_message_types } from '/scripts/system-messages.js';

function createShellState(ports) {
    const { neutralCharacterName, getChatSaveTimeout, setChatSaveTimeout } = ports;
    return {
        set chat_metadata(value) { setChatMetadata(value); },
        set extension_prompts(value) { setExtensionPrompts(value); },
        set selected_button(value) { writeSelectedButton(value); },
        set this_edit_mes_id(value) { setEditedMessageId(value); },
        get characters() { return characters; },
        get chat() { return chat; },
        get chatElement() { return chatRoot; },
        get chat_metadata() { return chat_metadata; },
        get extension_prompts() { return extension_prompts; },
        get is_delete_mode() { return getWorkspaceBulkDeleteController().getSnapshot().active; },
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
        get chatSaveTimeout() { return getChatSaveTimeout(); },
        set chatSaveTimeout(value) { setChatSaveTimeout(value); },
        get isChatSaving() { return isChatSaving; },
        set isChatSaving(value) { setChatSaving(value); },
        get generationPending() { return generationCaller.generationEntryPending || generationCaller.regenerateRequestInFlight; },
        get reactMainChatProjectionCleared() { return reactMainChatProjectionCleared; },
        set reactMainChatProjectionCleared(value) { writeReactMainChatProjectionCleared(value); },
    };
}

function createShellMethods(ports) {
    const { chatPublicationAccessors, chatRecovery, chatHistoryOperations, pastChatsPresenter,
        getChatResult, getFirstMessage, cancelDebouncedChatSave } = ports;
    const { captureChatSaveRecovery, preserveChatSaveConflict, beforeClearRecovery,
        deleteHistoryChatConditional, delChat } = chatRecovery;
    return {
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
        getCurrentChatDetails: chatHistoryOperations.getCurrentChatDetails,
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
        reloadCurrentChat: (...args) => chatPublicationAccessors.reloadCurrentChat(...args),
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
    };
}

// Pass the exact ports the shell context needs: every getter, setter, and
// forwarding method remains the same closure the former inline object used.
export function createChatOpsShellStatePorts(ports) {
    return {
        publishChatEvent: (type, ...args) => eventSource.emit(event_types[type], ...args),
        state: createShellState(ports),
        ...createShellMethods(ports),
    };
}
