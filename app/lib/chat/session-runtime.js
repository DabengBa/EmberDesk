import { substituteParams, name1 } from '/react/login/workspace/prompt-runtime.js';
import toastr from '/scripts/notifications.js';
import { syncWorkspaceSessionFromRuntime } from '/react/login/workspace/route-bridge.js';
import { getWorkspaceBulkDeleteController } from '/react/login/workspace/dialogue.js';
import { is_send_press, extension_prompts, setExtensionPrompts } from '/react/login/workspace/generation-compat.js';
import { characters, this_chid, name2, menu_type, getCurrentChatId } from '/react/login/workspace/characters.js';
import * as chatDomain from '/scripts/chat-domain.js';
import { createChatPublicationAccessors } from '/react/login/workspace/chat.js';
import { chatHistoryOperations, pastChatsPresenter, displayPastChats } from './history-runtime.js';
import { charactersOwner, selected_button, writeSelectedButton, setCharacterId, setCharacterName } from '../characters/lifecycle-ports.js';
import { humanizedDateTime, getMessageTimeStamp } from '/scripts/RossAscends-mods.js';
import { applyResetChatState } from '/scripts/chat-state-reset.js';
import { createChatImportOperation } from '/scripts/chat-import-protocol.js';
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
} from '/scripts/utils.js';
import { DEFAULT_SAVE_EDIT_TIMEOUT, systemUserName } from '/scripts/constants.js';
import { cancelDebouncedMetadataSave } from '/scripts/feature-settings.js';
import { getRegexedString, regex_placement } from '/scripts/extensions/regex/engine.js';
import { t } from '/scripts/i18n.js';
import { saveTokenCache } from '/scripts/tokenizers.js';
import { loader } from '/scripts/action-loader.js';
import { populateFileAttachment, preserveNeutralChat, restoreNeutralChat } from '/scripts/chats.js';
import { getLastMessageId } from '/scripts/macros.js';
import { getCurrentUserHandle } from '/scripts/user.js';
import { POPUP_TYPE, Popup, callGenericPopup } from '/scripts/popup.js';
import {
    chat,
    chat_metadata,
    isChatSaving,
    setChatMetadata,
    setChatSaving,
    editedMessageId as this_edit_mes_id,
    setEditedMessageId,
} from '/react/login/workspace/chat-state.js';
import { getComposerSnapshot } from '/scripts/main-chat-composer-service.js';
import { buildGreetingOptions } from '/scripts/main-chat-greetings.js';
import { SAFETY_CHAT, sendSystemMessage, system_message_types } from '/scripts/system-messages.js';
import { event_types, eventSource } from '/scripts/events.js';
import { configureWorkspaceChatRecovery } from '/scripts/chat-recovery-coordinator.js';
import { compressRequest } from '/scripts/request-compression.js';
import { getCharacters, unshallowCharacter, select_selected_character } from '/scripts/character-lifecycle-service.js';
import { addOneMessage } from '/scripts/message-service.js';
import {
    clearChat,
    closeCurrentChat as closeCurrentChatService,
    doNewChat as doNewChatService,
    getChat,
    shouldPreserveCharacterChatTarget,
    suspendCurrentChatSaveForDelete,
    withCurrentChatDeleteVersion,
    getChatSessionVersion,
    printMessages,
    renameChat as renameChatService,
    saveChatConditional,
    openCharacterChatLegacy,
} from '/scripts/chat-ops-service.js';
import { registerChatOpsShellContext } from '/scripts/chat-ops-shell-context.js';
import { getRequestHeaders } from '/scripts/request-context.js';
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
import { itemizedPrompts, workspaceGeneration, generationCaller, removeMacros } from '../generation/runtime.js';
import { setActiveCharacter } from '../settings/runtime.js';
import { saveCharacterDebounced } from '../characters/authoring-runtime.js';
import { select_rm_characters } from '../characters/library-runtime.js';

const chatPublicationAccessors = createChatPublicationAccessors({
    getName1: () => name1,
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
    addMessage: message => addOneMessage(message),
    preserveNeutralChat: (...args) => preserveNeutralChat(...args),
    clearChat: (...args) => clearChat(...args),
    reloadChat: (...args) => getChat(...args),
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
    getChatSaveTimeout: () => chatSaveTimeout,
    setChatSaveTimeout: value => { chatSaveTimeout = value; },
    cancelDebouncedMetadataSave: (...args) => cancelDebouncedMetadataSave(...args),
    refreshChat: async () => (await getChat({ strictReload: true })) !== false,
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

const chatRecovery = configureWorkspaceChatRecovery({
    snapshot: () => ({ messages: chat, metadata: chat_metadata, editor: Array.from(mainChatMessageUiState.entries()), composer: getComposerSnapshot() }),
    getSelectedCharacter: () => characters[this_chid],
    getChatSessionVersion,
    shouldPreserveCharacterChatTarget, withCurrentChatDeleteVersion, suspendCurrentChatSaveForDelete,
    leaveTemporary: () => workspaceGeneration.leaveTemporary(),
    replaceCurrentChat,
});

const { captureChatSaveRecovery, preserveChatSaveConflict, beforeClearRecovery, deleteHistoryChatConditional, delChat } = chatRecovery;

export function installChatSessionRuntime() {
    registerChatOpsShellContext({
        publishChatEvent: (type, ...args) => eventSource.emit(event_types[type], ...args),
        state: {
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
            get chatSaveTimeout() { return chatSaveTimeout; },
            set chatSaveTimeout(value) { chatSaveTimeout = value; },
            get isChatSaving() { return isChatSaving; },
            set isChatSaving(value) { setChatSaving(value); },
            get generationPending() { return generationCaller.generationEntryPending || generationCaller.regenerateRequestInFlight; },

            get reactMainChatProjectionCleared() { return reactMainChatProjectionCleared; },
            set reactMainChatProjectionCleared(value) { writeReactMainChatProjectionCleared(value); },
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
}

export const neutralCharacterName = 'Assistant';

let chatSaveTimeout;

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
 * Cancels the debounced chat save if it is currently pending.
 */
export function cancelDebouncedChatSave() {
    chatPublicationAccessors.cancelDebouncedChatSave();
}

export const reloadCurrentChat = (...args) => chatPublicationAccessors.reloadCurrentChat(...args);

export const reloadCurrentChatUnsafe = (...args) => chatPublicationAccessors.reloadCurrentChatUnsafe(...args);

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
export const buildUserMessage = (...args) => chatPublicationAccessors.buildUserMessage(...args);

export const sendMessageAsUser = (...args) => chatPublicationAccessors.sendMessageAsUser(...args);

function addChatsSeparator(mesSendString) {
    // chat_start is retired as a data field; the shipped default ('***') is fixed.
    return substituteParams('***\n') + mesSendString;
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

function setTemporaryChatStatus(isTemporary) {
    const status = document.getElementById('temporary_chat_status');
    if (!status) return;
    status.hidden = !isTemporary;
    status.setAttribute('aria-hidden', String(!isTemporary));
}

function syncTemporaryChatStatus() {
    setTemporaryChatStatus(this_chid === undefined && name2 === neutralCharacterName);
}

async function getChatResult({ switchMenu = true, reconciledChatVersion } = {}) {
    return chatResultOperations.getChatResult({ switchMenu, reconciledChatVersion });
}

function getFirstMessage(selectedText, { recordGreetingIdentity = false } = {}) {
    return firstMessageFactory.getFirstMessage(selectedText, { recordGreetingIdentity });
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

export {
    chatPublicationAccessors,
    chatRecovery,
    deleteHistoryChatConditional,
    delChat,
    addChatsSeparator,
    resetChatStateWithOptions,
    setTemporaryChatStatus,
    syncTemporaryChatStatus,
    getFirstMessage,
};
