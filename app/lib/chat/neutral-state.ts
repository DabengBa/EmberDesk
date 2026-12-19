import { chat, chat_metadata, updateChatMetadata } from '../../stores/chat-store.ts';
import { getCharactersOwner } from '../../stores/characters-store.ts';

const NEUTRAL_CHARACTER_NAME = 'Assistant';
const NEUTRAL_CHAT_KEY = 'neutralChat';

export function preserveNeutralChat(): void {
    const charactersOwner = getCharactersOwner();
    if (charactersOwner.getCharacterId() !== undefined || charactersOwner.getCharacterName() !== NEUTRAL_CHARACTER_NAME) return;
    sessionStorage.setItem(NEUTRAL_CHAT_KEY, JSON.stringify({ chat, chat_metadata }));
}

export function restoreNeutralChat(): void {
    const charactersOwner = getCharactersOwner();
    if (charactersOwner.getCharacterId() !== undefined || charactersOwner.getCharacterName() !== NEUTRAL_CHARACTER_NAME) return;
    const neutralChat = sessionStorage.getItem(NEUTRAL_CHAT_KEY);
    if (!neutralChat) return;
    try {
        const parsed = JSON.parse(neutralChat);
        if (!parsed || !Array.isArray(parsed.chat)) return;
        chat.splice(0, chat.length, ...parsed.chat);
        updateChatMetadata(parsed.chat_metadata, true);
    } catch {
        // Ignore corrupted sessionStorage payload and clear it below.
    } finally {
        sessionStorage.removeItem(NEUTRAL_CHAT_KEY);
    }
}
