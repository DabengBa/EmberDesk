import { getWorkspaceBulkDeleteController } from './dialogue-store.ts';
import { is_send_press, extension_prompts, setExtensionPrompts } from '../generation/facade.ts';
import { characters, this_chid, name2, menu_type, getCurrentChatId } from '../characters/workspace-characters.ts';
import { selected_button, writeSelectedButton, setCharacterId, setCharacterName } from '../characters/lifecycle-ports.ts';
import { power_user, applyStylePins } from '../settings/power-user.ts';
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
import { cancelDebouncedMetadataSave } from '../settings/feature-settings.ts';
import { t } from '../i18n/runtime.ts';
import { saveTokenCache } from '../tokenizers/index.ts';
import { loader } from '../dom/action-loader.ts';
import {
    chat,
    chat_metadata,
    isChatSaving,
    setChatMetadata,
    setChatSaving,
    editedMessageId as this_edit_mes_id,
    setEditedMessageId,
} from '../../stores/chat-store.ts';
import { POPUP_TYPE, Popup, callGenericPopup } from '../dialogs/popup.ts';
import { event_types, eventSource } from '../events.ts';
import { compressRequest } from '../generation/request-compression.ts';
import { unshallowCharacter } from '../characters/character-lifecycle-service.ts';
import { openCharacterChatLegacy } from './chat-ops-service.ts';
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
    getChatRoot,
    redisplayChat,
    getChatMessageCommands,
    closeMessageEditor,
} from '../../components/main-chat/main-chat-runtime.ts';
import { itemizedPrompts, generationCaller } from '../generation/runtime.ts';
import { setActiveCharacter } from '../settings/runtime.ts';
import { select_rm_characters } from '../characters/library-runtime.ts';
import { syncWorkspaceSessionFromRuntime } from '../workspace-route-sync.ts';
import { getLastMessageId } from '../macros/legacy-macros.ts';
import { humanizedDateTime } from '../dom/RossAscends-mods.ts';
import { system_message_types } from './messages/system-messages.ts';
import { toSafeString } from '../utils/string.ts';

export interface ChatOpsShellStatePortsInput {
    neutralCharacterName: string;
    getChatSaveTimeout: () => ReturnType<typeof setTimeout> | null | undefined;
    setChatSaveTimeout: (value: ReturnType<typeof setTimeout> | null | undefined) => void;
    chatPublicationAccessors: {
        reloadCurrentChat: (...args: never[]) => unknown;
    };
    chatRecovery: {
        beginChatRecovery: (...args: never[]) => unknown;
        captureChatSaveRecovery: (...args: never[]) => unknown;
        preserveChatSaveConflict: (...args: never[]) => unknown;
        beforeClearRecovery: (...args: never[]) => unknown;
        deleteHistoryChatConditional: (...args: never[]) => unknown;
        delChat: (...args: never[]) => unknown;
    };
    chatHistoryOperations: {
        getCurrentChatDetails: (...args: never[]) => unknown;
    };
    pastChatsPresenter: {
        displayHistoryCompat: (...args: never[]) => unknown;
    };
    getChatResult: (...args: never[]) => unknown;
    getFirstMessage: (...args: never[]) => unknown;
    cancelDebouncedChatSave: () => void;
}

function createShellState(ports: ChatOpsShellStatePortsInput) {
    const { neutralCharacterName, getChatSaveTimeout, setChatSaveTimeout } = ports;
    return {
        set chat_metadata(value: typeof chat_metadata) { setChatMetadata(value); },
        set extension_prompts(value: Record<string, unknown>) { setExtensionPrompts(value); },
        set selected_button(value: unknown) { writeSelectedButton(toSafeString(value ?? '')); },
        set this_edit_mes_id(value: Parameters<typeof setEditedMessageId>[0]) { setEditedMessageId(value); },
        get characters() { return characters; },
        get chat() { return chat; },
        get chatElement() { return getChatRoot(); },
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
        set chatSaveTimeout(value: ReturnType<typeof setTimeout> | null | undefined) { setChatSaveTimeout(value); },
        get isChatSaving() { return isChatSaving; },
        set isChatSaving(value: boolean) { setChatSaving(value); },
        get generationPending() { return generationCaller.generationEntryPending || generationCaller.regenerateRequestInFlight; },
        get reactMainChatProjectionCleared() { return reactMainChatProjectionCleared; },
        set reactMainChatProjectionCleared(value: boolean) { writeReactMainChatProjectionCleared(value); },
    };
}

function createShellMethods(ports: ChatOpsShellStatePortsInput) {
    const {
        chatPublicationAccessors,
        chatRecovery,
        chatHistoryOperations,
        pastChatsPresenter,
        getChatResult,
        getFirstMessage,
        cancelDebouncedChatSave,
    } = ports;
    const {
        captureChatSaveRecovery,
        preserveChatSaveConflict,
        beforeClearRecovery,
        deleteHistoryChatConditional,
        delChat,
    } = chatRecovery;
    return {
        applyStylePins: (...args: Parameters<typeof applyStylePins>) => applyStylePins(...args),
        callGenericPopup: (...args: Parameters<typeof callGenericPopup>) => callGenericPopup(...args),
        cancelDebouncedChatSave: () => cancelDebouncedChatSave(),
        cancelDebouncedMetadataSave: (...args: Parameters<typeof cancelDebouncedMetadataSave>) => cancelDebouncedMetadataSave(...args),
        beforeClearRecovery: (...args: Parameters<typeof beforeClearRecovery>) => beforeClearRecovery(...args),
        beginChatRecovery: (...args: Parameters<typeof chatRecovery.beginChatRecovery>) => chatRecovery.beginChatRecovery(...args),
        captureChatSaveRecovery: (...args: Parameters<typeof captureChatSaveRecovery>) => captureChatSaveRecovery(...args),
        preserveChatSaveConflict: (...args: Parameters<typeof preserveChatSaveConflict>) => preserveChatSaveConflict(...args),
        deleteCurrentChatWithRecovery: (...args: Parameters<typeof delChat>) => delChat(...args),
        deleteHistoryChatConditional: (...args: Parameters<typeof deleteHistoryChatConditional>) => deleteHistoryChatConditional(...args),
        clamp: (...args: Parameters<typeof clamp>) => clamp(...args),
        closeMessageEditor: (...args: Parameters<typeof closeMessageEditor>) => closeMessageEditor(...args),
        getChatMessageCommands: () => getChatMessageCommands(),
        compressRequest: (...args: Parameters<typeof compressRequest>) => compressRequest(...args),
        delay: (...args: Parameters<typeof delay>) => delay(...args),
        deleteMainChatMessageListScrollSnapshot: (...args: Parameters<typeof deleteMainChatMessageListScrollSnapshot>) => deleteMainChatMessageListScrollSnapshot(...args),
        equalsIgnoreCaseAndAccents: (...args: Parameters<typeof equalsIgnoreCaseAndAccents>) => equalsIgnoreCaseAndAccents(...args),
        flashHighlight: (...args: Parameters<typeof flashHighlight>) => flashHighlight(...args),
        getChatResult: (...args: Parameters<typeof getChatResult>) => getChatResult(...args),
        getCurrentChatDetails: chatHistoryOperations.getCurrentChatDetails,
        openCharacterChat: (...args: Parameters<typeof openCharacterChatLegacy>) => openCharacterChatLegacy(...args),
        getFirstMessage: (...args: Parameters<typeof getFirstMessage>) => getFirstMessage(...args),
        getCurrentChatId: (...args: Parameters<typeof getCurrentChatId>) => getCurrentChatId(...args),
        getLastMessageId: (...args: Parameters<typeof getLastMessageId>) => getLastMessageId(...args),
        getMainChatReactVisibleWindow: (...args: Parameters<typeof getMainChatReactVisibleWindow>) => getMainChatReactVisibleWindow(...args),
        hasMainChatMessageListScrollRestore: (...args: Parameters<typeof hasMainChatMessageListScrollRestore>) => hasMainChatMessageListScrollRestore(...args),
        humanizedDateTime: (...args: Parameters<typeof humanizedDateTime>) => humanizedDateTime(...args),
        isElementInViewport: (...args: Parameters<typeof isElementInViewport>) => isElementInViewport(...args),
        mountReactMainChatMessageListPanel: (...args: Parameters<typeof mountReactMainChatMessageListPanel>) => mountReactMainChatMessageListPanel(...args),
        persistMainChatMessageListScrollSnapshotBeforeClear: (...args: Parameters<typeof persistMainChatMessageListScrollSnapshotBeforeClear>) => persistMainChatMessageListScrollSnapshotBeforeClear(...args),
        queueMainChatMessageListScrollRestore: (...args: Parameters<typeof queueMainChatMessageListScrollRestore>) => queueMainChatMessageListScrollRestore(...args),
        redisplayChat: (...args: Parameters<typeof redisplayChat>) => redisplayChat(...args),
        reloadCurrentChat: (...args: Parameters<typeof chatPublicationAccessors.reloadCurrentChat>) => chatPublicationAccessors.reloadCurrentChat(...args),
        displayHistoryCompat: (...args: Parameters<typeof pastChatsPresenter.displayHistoryCompat>) => pastChatsPresenter.displayHistoryCompat(...args),
        saveTokenCache: (...args: Parameters<typeof saveTokenCache>) => saveTokenCache(...args),
        select_rm_characters: (...args: Parameters<typeof select_rm_characters>) => select_rm_characters(...args),
        syncWorkspaceSessionFromRuntime: (...args: Parameters<typeof syncWorkspaceSessionFromRuntime>) => syncWorkspaceSessionFromRuntime(...args),
        setActiveCharacter: (...args: Parameters<typeof setActiveCharacter>) => setActiveCharacter(...args),
        setCharacterId: (...args: Parameters<typeof setCharacterId>) => setCharacterId(...args),
        setCharacterName: (...args: Parameters<typeof setCharacterName>) => setCharacterName(...args),
        sortMoments: (...args: Parameters<typeof sortMoments>) => sortMoments(...args),
        t: (...args: Parameters<typeof t>) => t(...args),
        timestampToMoment: (...args: Parameters<typeof timestampToMoment>) => timestampToMoment(...args),
        unshallowCharacter: (...args: Parameters<typeof unshallowCharacter>) => unshallowCharacter(...args),
        uuidv4: (...args: Parameters<typeof uuidv4>) => uuidv4(...args),
        waitUntilCondition: (...args: Parameters<typeof waitUntilCondition>) => waitUntilCondition(...args),
        get Popup() { return Popup; },
        get POPUP_TYPE() { return POPUP_TYPE; },
    };
}

// Pass the exact ports the shell context needs: every getter, setter, and
// forwarding method remains the same closure the former inline object used.
export function createChatOpsShellStatePorts(ports: ChatOpsShellStatePortsInput) {
    return {
        publishChatEvent: (type: keyof typeof event_types, ...args: unknown[]) => eventSource.emit(event_types[type], ...args),
        state: createShellState(ports),
        ...createShellMethods(ports),
    };
}
