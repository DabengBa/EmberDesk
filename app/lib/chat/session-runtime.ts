import { substituteParams, name1 } from '../generation/prompt-runtime.js';
import toastr from '../notifications.ts';
import { characters, this_chid, name2, getCurrentChatId } from '../characters/workspace-characters.ts';
import { cancelDebouncedMetadataSave } from '../settings/feature-settings.ts';
import * as chatDomain from './index.ts';
import { createChatPublicationAccessors } from './index.ts';
import { chatHistoryOperations, pastChatsPresenter, displayPastChats } from './history-runtime.ts';
import { charactersOwner, setCharacterId, setCharacterName } from '../characters/lifecycle-ports.js';
import { humanizedDateTime, getMessageTimeStamp } from '../dom/RossAscends-mods.ts';
import { applyResetChatState } from './runtime/chat-state-reset.ts';
import { createChatImportOperation } from './runtime/chat-import-protocol.ts';
import { sortMoments, timestampToMoment, uuidv4 } from '../utils/index.ts';
import { systemUserName } from '../constants.ts';
import { getRegexedString, regex_placement } from '../regex/engine.ts';
import { t } from '../i18n/runtime.ts';
import { populateFileAttachment } from './runtime/chats.ts';
import { preserveNeutralChat, restoreNeutralChat } from './neutral-state.ts';
import { getCurrentUserHandle } from '../user.ts';
import {
    chat,
    chat_metadata,
    setChatMetadata,
} from '../../stores/chat-store.ts';
import { getComposerSnapshot } from '../../stores/composer-store.ts';
import { buildGreetingOptions } from './greetings.ts';
import { SAFETY_CHAT, sendSystemMessage, system_message_types } from './messages/system-messages.ts';
import { event_types, eventSource } from '../events.ts';
import { configureWorkspaceChatRecovery } from './runtime/chat-recovery-coordinator.ts';
import { getCharacters, select_selected_character } from '../characters/character-lifecycle-service.js';
import { addOneMessage } from './messages/message-service.ts';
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
} from './chat-ops-service.ts';
import { registerChatOpsShellContext } from './ops-shell-context.ts';
import { createChatOpsShellStatePorts } from './session-runtime-shell-state.ts';
import { getRequestHeaders } from '../request-context.ts';
import {
    mainChatMessageUiState,
} from '../../components/main-chat/main-chat-runtime.ts';
import { workspaceGeneration, removeMacros } from '../generation/runtime.js';
import { saveCharacterDebounced } from '../characters/authoring-runtime.js';

interface CharacterChatRecord {
    file_name: string;
    last_mes?: string;
}

function getSelectedCharacter() {
    return this_chid !== undefined ? characters[Number(this_chid)] : undefined;
}

const chatPublicationAccessors = createChatPublicationAccessors({
    getName1: () => name1,
    getChat: () => chat,
    getComposerSnapshot,
    regexUserInput: (text: string) => getRegexedString(text, regex_placement.USER_INPUT),
    timestamp: getMessageTimeStamp,
    substitute: (text: string) => substituteParams(text),
    uuid: uuidv4,
    removeMacros,
    populateAttachment: (message, isCurrent) => populateFileAttachment(message, 'file_form_input', { isCurrent }),
    taint: () => { chat_metadata.tainted = true; },
    save: isCurrent => saveChatConditional(isCurrent),
    emitSent: id => eventSource.emit(event_types.MESSAGE_SENT, id),
    emitRendered: id => eventSource.emit(event_types.USER_MESSAGE_RENDERED, id),
    addMessage: message => addOneMessage(message),
    preserveNeutralChat: (...args: Parameters<typeof preserveNeutralChat>) => preserveNeutralChat(...args),
    clearChat: (...args: Parameters<typeof clearChat>) => clearChat(...args),
    reloadChat: (...args: Parameters<typeof getChat>) => getChat(...args),
    resetChatState: () => resetChatState(),
    restoreNeutralChat: (...args: Parameters<typeof restoreNeutralChat>) => restoreNeutralChat(...args),
    getCharacters: (...args: Parameters<typeof getCharacters>) => getCharacters(...args),
    printMessages: (...args: Parameters<typeof printMessages>) => printMessages(...args),
    emitEvent: (...args: Parameters<typeof eventSource.emit>) => eventSource.emit(...args),
    getCurrentChatId: (...args: Parameters<typeof getCurrentChatId>) => getCurrentChatId(...args),
    eventTypes: event_types,
    state: {
        get this_chid() { return this_chid; },
    },
    getChatSaveTimeout: () => chatSaveTimeout,
    setChatSaveTimeout: value => { chatSaveTimeout = value; },
    cancelDebouncedMetadataSave: (...args: Parameters<typeof cancelDebouncedMetadataSave>) => cancelDebouncedMetadataSave(...args),
    refreshChat: async () => (await getChat({ strictReload: true })) !== false,
});

const chatResultOperations = chatDomain.createChatResultOperations({
    getChatState: () => ({ chat, thisChid: this_chid, name2 }),
    getCharacterState: () => ({ characters, thisChid: this_chid, name2 }),
    setCharacterName: (...args: Parameters<typeof setCharacterName>) => setCharacterName(...args),
    getFirstMessage: (...args: Parameters<typeof getFirstMessage>) => getFirstMessage(...args),
    saveChatConditional: (...args: Parameters<typeof saveChatConditional>) => saveChatConditional(...args),
    printMessages: (...args: Parameters<typeof printMessages>) => printMessages(...args),
    selectCharacter: (...args: Parameters<typeof select_selected_character>) => select_selected_character(...args),
    emitEvent: (...args: Parameters<typeof eventSource.emit>) => eventSource.emit(...args),
    getCurrentChatId: (...args: Parameters<typeof getCurrentChatId>) => getCurrentChatId(...args),
    eventTypes: event_types,
});

const firstMessageFactory = chatDomain.createFirstMessageFactory({
    getCharacterState: () => ({ characters, thisChid: this_chid, name2 }),
    getRegexedString: (...args: Parameters<typeof getRegexedString>) => getRegexedString(...args),
    regexPlacement: regex_placement,
    getMessageTimeStamp: (...args: Parameters<typeof getMessageTimeStamp>) => getMessageTimeStamp(...args),
    buildGreetingOptions: (...args: Parameters<typeof buildGreetingOptions>) => buildGreetingOptions(...args),
});

const chatRecovery = configureWorkspaceChatRecovery({
    snapshot: () => ({ messages: chat, metadata: chat_metadata, editor: Array.from(mainChatMessageUiState.entries()), composer: getComposerSnapshot() }),
    getSelectedCharacter: () => {
        const selected = getSelectedCharacter();
        return selected?.avatar ? { avatar: selected.avatar, chat: selected.chat } : undefined;
    },
    getChatSessionVersion,
    shouldPreserveCharacterChatTarget, withCurrentChatDeleteVersion, suspendCurrentChatSaveForDelete,
    leaveTemporary: () => workspaceGeneration.leaveTemporary(),
    replaceCurrentChat,
});

const { deleteHistoryChatConditional, delChat } = chatRecovery;

export function installChatSessionRuntime() {
    registerChatOpsShellContext(createChatOpsShellStatePorts({
        chatPublicationAccessors, chatRecovery, chatHistoryOperations, pastChatsPresenter,
        getChatResult, getFirstMessage, neutralCharacterName,
        getChatSaveTimeout: () => chatSaveTimeout,
        setChatSaveTimeout: value => { chatSaveTimeout = value; },
        cancelDebouncedChatSave,
    }));
}

export const neutralCharacterName = 'Assistant';

let chatSaveTimeout: ReturnType<typeof setTimeout> | null | undefined;

async function replaceCurrentChat(isCurrent: () => boolean) {
    const initialCharacter = this_chid !== undefined ? characters[Number(this_chid)] : undefined;
    const avatar = initialCharacter?.avatar;
    const file = initialCharacter?.chat;
    const account = getCurrentUserHandle();
    if (!avatar || !isCurrent()) return;

    const chatsResponse = await fetch('/api/characters/chats', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ avatar_url: avatar }),
    });

    const chats = chatsResponse.ok ? Object.values(await chatsResponse.json() as Record<string, CharacterChatRecord>) : null;
    if (!isCurrent()) return;
    const session = getChatSessionVersion();
    if (await clearChat({ clearData: true, isCurrent }) === false) return;
    const character = this_chid !== undefined ? characters[Number(this_chid)] : undefined;
    if (getChatSessionVersion() !== session + 1 || getCurrentUserHandle() !== account
        || !character || character.avatar !== avatar || character.chat !== file) return;
    setChatMetadata({});

    if (chats && character) {
        chats.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));

        if (chats.length && typeof chats[0] === 'object') {
            // pick existing chat
            character.chat = chats[0].file_name.replace('.jsonl', '');
            if (typeof document !== 'undefined' && document) {
                const chatField = document.getElementById('selected_chat_pole');
                if (chatField && 'value' in chatField) (chatField as HTMLInputElement).value = character.chat;
            }
            if (typeof saveCharacterDebounced === 'function') saveCharacterDebounced();
            await getChat();
        } else {
            // start new chat
            character.chat = `${name2} - ${humanizedDateTime()}`;
            if (typeof document !== 'undefined' && document) {
                const chatField = document.getElementById('selected_chat_pole');
                if (chatField && 'value' in chatField) (chatField as HTMLInputElement).value = character.chat;
            }
            if (typeof saveCharacterDebounced === 'function') saveCharacterDebounced();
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

export const reloadCurrentChat = (...args: Parameters<typeof chatPublicationAccessors.reloadCurrentChat>) =>
    chatPublicationAccessors.reloadCurrentChat(...args);

export const reloadCurrentChatUnsafe = (...args: Parameters<typeof chatPublicationAccessors.reloadCurrentChatUnsafe>) =>
    chatPublicationAccessors.reloadCurrentChatUnsafe(...args);

/**
 * Builds the user message object that sendMessageAsUser would insert, without
 * touching chat state, storage, attachments, or events. Shared by the real
 * send path and the prompt-inspector preview so both produce identical text.
 */
export const buildUserMessage = (...args: Parameters<typeof chatPublicationAccessors.buildUserMessage>) =>
    chatPublicationAccessors.buildUserMessage(...args);

export const sendMessageAsUser = (...args: Parameters<typeof chatPublicationAccessors.sendMessageAsUser>) =>
    chatPublicationAccessors.sendMessageAsUser(...args);

function addChatsSeparator(mesSendString: string) {
    // chat_start is retired as a data field; the shipped default ('***') is fixed.
    return substituteParams('***\n') + mesSendString;
}

export function resetChatState() {
    resetChatStateWithOptions();
}

function resetChatStateWithOptions({ clearCharacters = true }: { clearCharacters?: boolean } = {}) {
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

function setTemporaryChatStatus(isTemporary: boolean) {
    if (typeof document === 'undefined' || !document) return;
    const status = document.getElementById('temporary_chat_status');
    if (!status) return;
    status.hidden = !isTemporary;
    status.setAttribute('aria-hidden', String(!isTemporary));
}

function syncTemporaryChatStatus() {
    setTemporaryChatStatus(this_chid === undefined && name2 === neutralCharacterName);
}

async function getChatResult({ switchMenu = true, reconciledChatVersion }: { switchMenu?: boolean; reconciledChatVersion?: number | null } = {}) {
    return chatResultOperations.getChatResult({ switchMenu, reconciledChatVersion });
}

function getFirstMessage(selectedText?: string, { recordGreetingIdentity = false }: { recordGreetingIdentity?: boolean } = {}) {
    return firstMessageFactory.getFirstMessage(selectedText, { recordGreetingIdentity });
}

/**
 * Saves the chat to the server.
 */
export async function importCharacterChat(formData: FormData, { refresh = true }: { refresh?: boolean } = {}): Promise<string[]> {
    const avatarEntry = formData.get('avatar');
    const fileName = avatarEntry instanceof File ? avatarEntry.name : undefined;
    const operation = createChatImportOperation(formData, {
        send: body => fetch('/api/chats/import', {
            method: 'POST', body, headers: getRequestHeaders({ omitContentType: true }), cache: 'no-cache',
        }),
    });
    const run = async (): Promise<string[]> => {
        const result = await operation.run();
        if (result.ok) {
            if (refresh) await displayPastChats();
            return result.fileNames;
        }
        const completed = result.completed.length;
        let rejection: string | undefined;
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

export async function doNewChat(options?: Parameters<typeof doNewChatService>[0]) {
    return await doNewChatService(options);
}

/**
 * Renames the currently selected chat.
 */
export async function renameChat(oldFileName: string, newName: string) {
    return await renameChatService(oldFileName, newName);
}

/**
 * Closes the current chat, clearing all associated data and resetting the UI.
 * If a message generation is in progress, it prompts the user to stop it first.
 */
export async function closeCurrentChat() {
    return await closeCurrentChatService();
}

/**
 * Creates a new assistant chat.
 */
export async function newAssistantChat({ temporary: _temporary = false }: { temporary?: boolean } = {}) {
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
