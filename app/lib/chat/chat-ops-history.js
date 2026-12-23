import { CHAT_TRUNCATION, debounce_timeout } from '../constants.ts';
import { formatLocaleDateTime } from '../i18n/ui-locale.ts';
import { getRequestHeaders, shell, state, publishChatEvent, cancelDebouncedChatSave, getChatMessageCommands, deleteMainChatMessageListScrollSnapshot, getCurrentChatId, getMainChatReactVisibleWindow, hasMainChatMessageListScrollRestore, humanizedDateTime, mountReactMainChatMessageListPanel, saveTokenCache, sortMoments, timestampToMoment, unshallowCharacter, waitUntilCondition } from './chat-ops-shell.js';
import { createOrEditCharacter } from '../characters/character-lifecycle-service.js';
import { scrollChatToBottom } from './messages/message-service.ts';
import { beginWorkspaceSessionScope } from '../workspace-session-scope.ts';
import { renameChat as renameChatOperation } from './chat-operations.js';
import { chatVersions, pendingDeleteSaves, clearChat, currentChatSaveKey, getChat } from './chat-ops-session.js';
import { saveChat } from './chat-ops-writes.js';
import { renameCharacterChat } from './chat-ops-rename.js';
import { updateRemoteChatName } from './chat-ops-lifecycle.js';

/**
 * Deletes a character chat by its name.
 * @param {string} characterId Character ID to delete chat for
 * @param {string} fileName Name of the chat file to delete (without .jsonl extension)
 * @returns {Promise<void>} A promise that resolves when the chat is deleted.
 */
export async function deleteCharacterChatByName(characterId, fileName) {
    // Make sure all the data is loaded.
    await unshallowCharacter(characterId);

    /** @type {Character} */
    const character = state.characters[characterId];
    if (!character) {
        console.warn(`Character with ID ${characterId} not found.`);
        return;
    }

    if (String(characterId) === String(state.this_chid) && fileName === character.chat) {
        await shell().deleteCurrentChatWithRecovery(`${fileName}.jsonl`);
        return;
    }

    await shell().deleteHistoryChatConditional({ avatar: character.avatar, chat: fileName });

    if (fileName === character.chat) {
        const chatsResponse = await fetch('/api/characters/chats', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ avatar_url: character.avatar }),
        });
        const chats = Object.values(await chatsResponse.json());
        chats.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));
        const newChatName = chats.length && typeof chats[0] === 'object' ? chats[0].file_name.replace('.jsonl', '') : `${character.name} - ${humanizedDateTime()}`;
        await updateRemoteChatName(characterId, newChatName);
    }

    await publishChatEvent('CHAT_DELETED', fileName);
}

/**
 * React-owned long-chat load-earlier command.
 * Expands the immutable projection window; React renders the resulting rows.
 * @param {number|null} [messagesToLoad=null]
 * @returns {Promise<void>}
 */
export async function loadEarlierChatMessages(messagesToLoad = null) {
    const visibleWindow = getMainChatReactVisibleWindow(state.reactMainChatProjectionCleared ? [] : state.chat);
    const count = Number.isInteger(messagesToLoad) && messagesToLoad > 0
        ? messagesToLoad
        : CHAT_TRUNCATION;
    state.mainChatVisibleStartIndices.set(getCurrentChatId(), Math.max(
        0,
        (visibleWindow.visibleMessageIds.length > 0
            ? Number(visibleWindow.visibleMessageIds[0])
            : state.chat.length) - count,
    ));
    await publishChatEvent('MORE_MESSAGES_LOADED');
    void mountReactMainChatMessageListPanel();
}

export async function printMessages() {
    state.mainChatMessageUiState.clear();
    state.reactMainChatProjectionCleared = false;
    const shouldRestore = hasMainChatMessageListScrollRestore();
    void mountReactMainChatMessageListPanel();
    if (!shouldRestore && !document.getElementById('chat')?.hasAttribute('data-reply-viewport-following')) {
        scrollChatToBottom({ waitForFrame: true });
    }
}

export async function openCharacterChat(file_name, isCurrent = () => true) {
    return shell().openCharacterChat(file_name, isCurrent);
}

export async function openCharacterChatLegacy(file_name, isCurrent = () => true) {
    const scope = beginWorkspaceSessionScope({ kind: 'chat', chat: file_name });
    const stillCurrent = () => scope.isCurrent() && isCurrent();
    await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
    if (!stillCurrent()) return;
    const currentChatId = getCurrentChatId();
    const isReopeningCurrentChat = typeof currentChatId === 'string' && currentChatId === file_name;
    if (isReopeningCurrentChat) {
        deleteMainChatMessageListScrollSnapshot(file_name);
        state.mainChatVisibleStartIndices.delete(file_name);
    }

    if (await clearChat({ clearData: true, preserveMainChatScrollSnapshot: !isReopeningCurrentChat, isCurrent: stillCurrent }) === false || !stillCurrent()) return;
    state.characters[state.this_chid].chat = file_name;
    state.chat_metadata = {};
    if (await getChat({ signal: scope.signal }) === false || !stillCurrent()) return;
    const selectedChatInput = globalThis.document?.getElementById('selected_chat_pole');
    if (selectedChatInput) selectedChatInput.value = file_name ?? '';
    await createOrEditCharacter(new CustomEvent('newChat'));
}

/**
 * Fetches the metadata of all past chats related to a specific character based on its avatar URL.
 * The function sends a POST request to the server to retrieve all chats for the character. It then
 * processes the received data, sorts it by the file name, and returns the sorted data.
 *
 * @param {null|number} [characterId=null] - When set, the function will use this character id instead of this_chid.
 *
 * @returns {Promise<Array>} - An array containing metadata of all past chats of the character, sorted
 * in descending order by file name. Returns an empty array if the fetch request is unsuccessful or the
 * response is an object with an `error` property set to `true`.
 */
export async function getPastCharacterChats(characterId = null) {
    characterId = characterId ?? parseInt(state.this_chid);
    if (!state.characters[characterId]) return [];

    const response = await fetch('/api/characters/chats', {
        method: 'POST',
        body: JSON.stringify({ avatar_url: state.characters[characterId].avatar }),
        headers: getRequestHeaders(),
    });

    if (!response.ok) {
        return [];
    }

    const data = await response.json();
    if (typeof data === 'object' && data.error === true) {
        return [];
    }

    const chats = Object.values(data);
    return chats.sort((a, b) => a.file_name.localeCompare(b.file_name)).reverse();
}

export async function fetchChatHistory(searchQuery) {
    const response = await fetch('/api/chats/search', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ query: searchQuery, avatar_url: state.characters[state.this_chid].avatar }),
    });
    if (!response.ok) throw new Error('Search failed');
    return response.json();
}

export async function loadChatHistory(searchQuery) {
    const filteredData = await fetchChatHistory(searchQuery);
    filteredData.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));
    return filteredData.map(chat => ({
        fileName: String(chat.file_name ?? ''),
        fileSize: String(chat.file_size ?? ''),
        messageCount: Number(chat.message_count) || 0,
        preview: String(chat.preview_message ?? ''),
        dateLabel: (() => {
            const momentDate = timestampToMoment(chat.last_mes);
            return momentDate.isValid() ? formatLocaleDateTime(momentDate.toDate()) : '';
        })(),
    }));
}

export async function displayChats(searchQuery, currentChat, displayName, avatarImg, highlightNames) {
    return shell().displayHistoryCompat(searchQuery, String(currentChat ?? ''), String(avatarImg ?? ''), Array.isArray(highlightNames) ? highlightNames : []);
}

export async function saveMetadata() {
    return await saveChatConditional();
}

export async function saveChatConditional(shouldSave = () => true) {
    const key = currentChatSaveKey();
    if (pendingDeleteSaves.has(key) || chatVersions.get(key)?.deleting) return false;
    try {
        await waitUntilCondition(() => !state.isChatSaving, state.DEFAULT_SAVE_EDIT_TIMEOUT, 100);
    } catch {
        console.warn('Timeout waiting for chat to save');
        return false;
    }

    try {
        if (key !== currentChatSaveKey() || pendingDeleteSaves.has(key) || chatVersions.get(key)?.deleting || !shouldSave()) return false;
        cancelDebouncedChatSave();

        state.isChatSaving = true;

        if (!shouldSave()) return false;
        const saved = await saveChat();
        if (saved !== true) return false;

        // Save token cache to IndexedDB storage
        saveTokenCache();
        return true;
    } catch (error) {
        console.error('Error saving chat', error);
        return false;
    } finally {
        state.isChatSaving = false;
    }
}

export async function renameChat(oldFileName, newName) {
    return await renameChatOperation(renameCharacterChat, state.this_chid, oldFileName, newName);
}

export async function deleteLastMessage() {
    const chat = state.chat;
    return getChatMessageCommands().deleteRange(chat.length - 1, 1, { taint: false });
}

export async function deleteMessage(id, askConfirmation = false) {
    return getChatMessageCommands().deleteMessage(id, askConfirmation);
}

export async function deleteMessagesFrom(index) {
    return getChatMessageCommands().deleteFrom(index);
}
