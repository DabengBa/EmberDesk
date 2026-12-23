import { buildGreetingOptions, canSwitchGreeting, replaceGreeting } from './greetings.ts';
import { shell, state, publishChatEvent, cancelDebouncedChatSave, getCurrentChatId, mountReactMainChatMessageListPanel } from './chat-ops-shell.ts';
import { saveChat } from './chat-ops-writes.ts';

export async function selectChatGreeting({
    index,
    characterId,
    chatId,
}: {
    index: number;
    characterId: unknown;
    chatId: unknown;
}): Promise<boolean> {
    if (
        String(state.this_chid) !== String(characterId)
        || getCurrentChatId() !== chatId
        || state.is_send_press
        || state.generationPending
        || state.this_edit_mes_id !== undefined
        || state.chat_metadata.tainted === true
    ) {
        return false;
    }
    const normalizedCharacterId = typeof characterId === 'string' || typeof characterId === 'number'
        ? characterId
        : null;
    const eligible = state.chat.length === 0
        ? state.chat_metadata.tainted !== true
        : canSwitchGreeting({
            characterId: normalizedCharacterId,
            chat: state.chat,
            metadata: state.chat_metadata,
            isGenerating: state.is_send_press,
            isChatSaving: state.isChatSaving,
            isEditing: state.this_edit_mes_id !== undefined,
        });
    if (!eligible || state.isChatSaving) return false;

    const character = state.characters[state.this_chid];
    const selected = buildGreetingOptions(character).find(option => option.index === index);
    if (!character || !selected) {
        return false;
    }

    const metadata = state.chat_metadata;
    const original = state.chat[0];
    const message = shell().getFirstMessage(selected.text);
    const replaced = original
        ? replaceGreeting({ characterId: normalizedCharacterId, chat: state.chat, metadata, message })
        : null;
    if (original && !replaced) {
        return false;
    }
    const nextChat = replaced ? replaced.chat : [message];
    const nextMetadata = { ...metadata, greeting: { index, text: selected.text } };

    cancelDebouncedChatSave();
    state.isChatSaving = true;
    try {
        const saved = await saveChat({ chatData: nextChat, withMetadata: nextMetadata });
        if (saved !== true || getCurrentChatId() !== chatId || String(state.this_chid) !== String(characterId)
            || state.chat_metadata !== metadata || state.chat[0] !== original || state.chat.length > 1
            || metadata.tainted || state.is_send_press) {
            return false;
        }

        state.chat.splice(0, state.chat.length, ...nextChat);
        state.chat_metadata = nextMetadata;
        state.reactMainChatProjectionCleared = false;
        state.isChatSaving = false;
        await publishChatEvent('CHARACTER_FIRST_MESSAGE_SELECTED', index);
        await publishChatEvent('MESSAGE_RECEIVED', 0, 'first_message');
        await mountReactMainChatMessageListPanel();
        await publishChatEvent('CHARACTER_MESSAGE_RENDERED', 0, 'first_message');
        return true;
    } finally {
        state.isChatSaving = false;
        await mountReactMainChatMessageListPanel();
    }
}
