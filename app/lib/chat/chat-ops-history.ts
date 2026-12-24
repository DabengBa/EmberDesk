import { CHAT_TRUNCATION, debounce_timeout } from '../constants.ts';
import { formatLocaleDateTime } from '../i18n/ui-locale.ts';
import { getRequestHeaders, shell, state, publishChatEvent, cancelDebouncedChatSave, getChatMessageCommands, deleteMainChatMessageListScrollSnapshot, getCurrentChatId, getMainChatReactVisibleWindow, hasMainChatMessageListScrollRestore, humanizedDateTime, mountReactMainChatMessageListPanel, saveTokenCache, sortMoments, timestampToMoment, unshallowCharacter, waitUntilCondition } from './chat-ops-shell.ts';
import { createOrEditCharacter } from '../characters/character-lifecycle-service.ts';
import { scrollChatToBottom } from './messages/message-service.ts';
import { beginWorkspaceSessionScope } from '../workspace-session-scope.ts';
import { renameChat as renameChatOperation } from './chat-operations.ts';
import { chatVersions, pendingDeleteSaves, clearChat, currentChatSaveKey, getChat } from './chat-ops-session.ts';
import { saveChat } from './chat-ops-writes.ts';
import { renameCharacterChat } from './chat-ops-rename.ts';
import { updateRemoteChatName } from './chat-ops-lifecycle.ts';
import { toSafeString } from '../utils/string.ts';

/**
 * Deletes a character chat by its name.
 */
export async function deleteCharacterChatByName(characterId: string | number, fileName: string): Promise<void> {
    // Make sure all the data is loaded.
    await unshallowCharacter(characterId);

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
        const chats = Object.values(await chatsResponse.json()) as Array<{ last_mes?: string; file_name: string }>;
        chats.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));
        const newChatName = chats.length && typeof chats[0] === 'object' ? chats[0].file_name.replace('.jsonl', '') : `${character.name} - ${humanizedDateTime()}`;
        await updateRemoteChatName(characterId, newChatName);
    }

    await publishChatEvent('CHAT_DELETED', fileName);
}

/**
 * React-owned long-chat load-earlier command.
 * Expands the immutable projection window; React renders the resulting rows.
 */
export async function loadEarlierChatMessages(messagesToLoad: number | null = null): Promise<void> {
    const visibleWindow = getMainChatReactVisibleWindow(state.reactMainChatProjectionCleared ? [] : state.chat);
    const count = typeof messagesToLoad === 'number' && Number.isInteger(messagesToLoad) && messagesToLoad > 0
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

export async function printMessages(): Promise<void> {
    state.mainChatMessageUiState.clear();
    state.reactMainChatProjectionCleared = false;
    const shouldRestore = hasMainChatMessageListScrollRestore();
    void mountReactMainChatMessageListPanel();
    if (!shouldRestore && !globalThis.document?.getElementById('chat')?.hasAttribute('data-reply-viewport-following')) {
        scrollChatToBottom({ waitForFrame: true });
    }
}

export async function openCharacterChat(file_name: string, isCurrent: () => boolean = () => true): Promise<unknown> {
    return shell().openCharacterChat(file_name, isCurrent);
}

export async function openCharacterChatLegacy(file_name: string, isCurrent: () => boolean = () => true): Promise<void> {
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
    const selectedChatInput = globalThis.document?.getElementById('selected_chat_pole') as HTMLInputElement | null;
    if (selectedChatInput) selectedChatInput.value = file_name ?? '';
    await createOrEditCharacter(new CustomEvent('newChat'));
}

/**
 * Fetches the metadata of all past chats related to a specific character based on its avatar URL.
 */
export async function getPastCharacterChats(characterId: number | null = null): Promise<Array<{ file_name: string; [key: string]: any }>> {
    const resolvedCharacterId = characterId ?? parseInt(state.this_chid);
    if (!state.characters[resolvedCharacterId]) return [];

    const response = await fetch('/api/characters/chats', {
        method: 'POST',
        body: JSON.stringify({ avatar_url: state.characters[resolvedCharacterId].avatar }),
        headers: getRequestHeaders(),
    });

    if (!response.ok) {
        return [];
    }

    const data = await response.json();
    if (typeof data === 'object' && data.error === true) {
        return [];
    }

    const chats = Object.values(data) as Array<{ file_name: string; [key: string]: any }>;
    return chats.sort((a, b) => a.file_name.localeCompare(b.file_name)).reverse();
}

export async function fetchChatHistory(searchQuery: string): Promise<Array<Record<string, any>>> {
    const response = await fetch('/api/chats/search', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ query: searchQuery, avatar_url: state.characters[state.this_chid].avatar }),
    });
    if (!response.ok) throw new Error('Search failed');
    return response.json();
}

export async function loadChatHistory(searchQuery: string): Promise<Array<{
    fileName: string;
    fileSize: string;
    messageCount: number;
    preview: string;
    dateLabel: string;
}>> {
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

export async function displayChats(
    searchQuery: string,
    currentChat: string,
    _displayName: string,
    avatarImg: HTMLImageElement | string | null | undefined,
    highlightNames?: string[],
): Promise<unknown> {
    return shell().displayHistoryCompat(searchQuery, String(currentChat ?? ''), toSafeString(avatarImg ?? ''), Array.isArray(highlightNames) ? highlightNames : []);
}

export async function saveMetadata(): Promise<boolean> {
    return await saveChatConditional();
}

export async function saveChatConditional(shouldSave: () => boolean = () => true): Promise<boolean> {
    const key = currentChatSaveKey();
    if (pendingDeleteSaves.has(key) || chatVersions.get(key)?.deleting) return false;
    try {
        await waitUntilCondition(() => !state.isChatSaving, state.DEFAULT_SAVE_EDIT_TIMEOUT, 100);
    } catch {
        console.warn('Timeout waiting for chat to save');
        return false;
    }

    if (key !== currentChatSaveKey() || pendingDeleteSaves.has(key) || chatVersions.get(key)?.deleting || !shouldSave()) return false;
    try {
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

export async function renameChat(oldFileName: string, newName: string): Promise<boolean | undefined> {
    return await renameChatOperation(renameCharacterChat, state.this_chid, oldFileName, newName);
}

export async function deleteLastMessage(): Promise<unknown> {
    const chat = state.chat;
    return getChatMessageCommands().deleteRange(chat.length - 1, 1, { taint: false });
}

export async function deleteMessage(id: number, askConfirmation = false): Promise<unknown> {
    return getChatMessageCommands().deleteMessage(id, askConfirmation);
}

export async function deleteMessagesFrom(index: number): Promise<boolean> {
    return Boolean(await getChatMessageCommands().deleteFrom(index));
}
