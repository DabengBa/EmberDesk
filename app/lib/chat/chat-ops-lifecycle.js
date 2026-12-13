import toastr from '../../../public/scripts/notifications.js';
import { debounce_timeout } from '../../../public/scripts/constants.js';
import { getRequestHeaders, shell, state, publishChatEvent, getCurrentChatId, humanizedDateTime, select_rm_characters, setActiveCharacter, setCharacterId, setCharacterName, t, waitUntilCondition } from './chat-ops-shell.js';
import { createOrEditCharacter, acknowledgeLegacyCharacterWrite } from '../../../public/scripts/character-lifecycle-service.js';
import { getCharacterPatchVersion } from '../../../public/scripts/character-version.js';
import { runDeleteCharacterClosePreflight } from '../../../public/scripts/delete-character-preflight.js';
import { activeCharacterChatLoad, failedCharacterChatLoad, chatSessionVersion, chatVersions, chatWriteQueues, clearChat, currentChatSaveKey, getChat } from './chat-ops-session.js';
import { saveChat } from './chat-ops-writes.js';
import { saveChatConditional } from './chat-ops-history.js';

export async function closeCurrentChatForDelete() {
    return await runDeleteCharacterClosePreflight({
        isGenerationInProgress: () => state.is_send_press !== false,
        onGenerationBlocked: () => {
            toastr.info(t`Please stop the message generation first.`);
        },
        waitForPendingChatSave: async () => {
            await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
        },
        clearCurrentChat: async () => {
            await clearChat({ clearData: true });
        },
        resetSelectionState: () => {
            setCharacterId(undefined);
            setCharacterName('');
            setActiveCharacter(null);
            state.this_edit_mes_id = undefined;
            state.chat_metadata = {};
            state.selected_button = 'characters';
        },
        selectCharactersView: () => {
            const selectedCharacterButton = globalThis.document?.getElementById('rm_button_selected_ch');
            for (const child of selectedCharacterButton?.children ?? []) {
                if (child.tagName === 'H2') child.textContent = '';
            }
            select_rm_characters();
        },
        emitChatChanged: async () => {
            await publishChatEvent('CHAT_CHANGED', getCurrentChatId());
        },
    });
}

export async function createDetachedCharacterChat() {
    const character = state.characters[state.this_chid];
    if (!character?.avatar || state.menu_type === 'create' || state.is_send_press) return null;
    const chatId = `${character.name} - ${humanizedDateTime()}`;
    if (chatId === character.chat) return null;
    const saved = await saveChat({ chatName: chatId, chatData: [], inheritMetadata: false });
    return saved === true ? { characterAvatar: character.avatar, chatId } : null;
}

export async function doNewChat({ deleteCurrentChat = false } = {}) {
    // Make a new chat for the selected character.
    if (state.this_chid === undefined || state.menu_type == 'create') {
        return;
    }

    await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
    await clearChat({ clearData: true });

    const chatFileForDelete = shell().getCurrentChatDetails()?.sessionName;

    // Make it easier to find in backups.
    if (deleteCurrentChat) {
        await saveChatConditional();
    }

    state.chat_metadata = {};
    const character = state.characters[state.this_chid];
    character.chat = `${state.name2} - ${humanizedDateTime()}`;

    const chatField = globalThis.document?.getElementById('selected_chat_pole');
    if (chatField) chatField.value = character.chat;
    await getChat();
    await createOrEditCharacter(new globalThis.CustomEvent('newChat'));
    if (deleteCurrentChat) await shell().deleteCurrentChatWithRecovery(`${chatFileForDelete}.jsonl`);

    // A new chat has multiple authored greetings: expose the choice immediately
    // instead of requiring the user to discover the small header selector. A
    // greeting selection can update the chat while this frame is pending, so
    // check the metadata both before and after waiting. A user interaction
    // with the newly rendered picker should not be interrupted by auto-open.
    if (!state.chat_metadata.greeting) {
        await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
        const trigger = globalThis.document?.querySelector('[data-greeting-picker-trigger]');
        const picker = trigger?.closest('[data-testid="main-chat-greeting-picker"]');
        if (!state.chat_metadata.greeting && picker?.dataset.userInteracted !== 'true') {
            trigger?.click();
        }
    }
}

/**
 * Closes the current chat, clearing all associated data and resetting the UI.
 * If a message generation is in progress, it prompts the user to stop it first.
 * @returns {Promise<boolean>} True if the chat was successfully closed, false otherwise.
 */
export async function closeCurrentChat() {
    if (state.is_send_press == false) {
        await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
        await clearChat({ clearData: true });
        setCharacterId(undefined);
        setCharacterName('');
        setActiveCharacter(null);
        shell().syncWorkspaceSessionFromRuntime({ replace: false });
        state.this_edit_mes_id = undefined;
        state.chat_metadata = {};
        state.selected_button = 'characters';
        const selectedCharacterButton = globalThis.document?.getElementById('rm_button_selected_ch');
        for (const heading of selectedCharacterButton?.children ?? []) {
            if (heading.tagName !== 'H2') continue;
            heading.textContent = '';
        }
        select_rm_characters();
        await publishChatEvent('CHAT_CHANGED', getCurrentChatId());
        return true;
    }
    toastr.info(t`Please stop the message generation first.`);
    return false;
}

/**
 * Forces the update of the chat name for a remote character.
 * @param {string|number} characterId Character ID to update chat name for
 * @param {string} newName New name for the chat
 * @returns {Promise<void>}
 */
export async function updateRemoteChatName(characterId, newName) {
    const character = state.characters[characterId];
    if (!character) {
        console.warn(`Character not found for ID: ${characterId}`);
        return;
    }
    character.chat = newName;
    const mergeRequest = {
        avatar: character.avatar,
        chat: newName,
        expected_card_json: await getCharacterPatchVersion(character),
    };
    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(mergeRequest),
    });
    if (!mergeResponse.ok) {
        console.error('Failed to save extension field', mergeResponse.statusText);
    } else {
        character.canonical_card_version = (await mergeResponse.json()).canonical_card_version;
        acknowledgeLegacyCharacterWrite(mergeRequest.avatar, mergeRequest.expected_card_json, character.canonical_card_version, { chat: mergeRequest.chat });
    }
}

/**
 * Retry a failed initial chat load or flush a pending idempotent save after
 * network recovery when the active session is still open.
 */
export async function retryPendingChatOperations() {
    const character = state.characters[state.this_chid];
    if (
        failedCharacterChatLoad
        && character?.avatar === failedCharacterChatLoad.avatar
        && character?.chat === failedCharacterChatLoad.chat
        && !activeCharacterChatLoad
    ) {
        return await getChat();
    }
    if (!character?.avatar || !character.chat) return false;
    const key = currentChatSaveKey();
    const record = chatVersions.get(key);
    if (
        record?.pending
        && !record.conflicted
        && !chatWriteQueues.has(key)
        && record.session === chatSessionVersion
        && record.chatReference === state.chat
    ) {
        return await saveChatConditional();
    }
    return false;
}
