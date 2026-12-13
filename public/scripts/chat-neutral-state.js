import { chat, chat_metadata, updateChatMetadata } from '/react/login/workspace/chat-state.js';
import { name2, this_chid } from '/react/login/workspace/characters.js';

const NEUTRAL_CHARACTER_NAME = 'Assistant';
const NEUTRAL_CHAT_KEY = 'neutralChat';

export function preserveNeutralChat() {
    if (this_chid !== undefined || name2 !== NEUTRAL_CHARACTER_NAME) return;
    sessionStorage.setItem(NEUTRAL_CHAT_KEY, JSON.stringify({ chat, chat_metadata }));
}

export function restoreNeutralChat() {
    if (this_chid !== undefined || name2 !== NEUTRAL_CHARACTER_NAME) return;
    const neutralChat = sessionStorage.getItem(NEUTRAL_CHAT_KEY);
    if (!neutralChat) return;
    const { chat: neutralChatData, chat_metadata: neutralChatMetadata } = JSON.parse(neutralChat);
    chat.splice(0, chat.length, ...neutralChatData);
    updateChatMetadata(neutralChatMetadata, true);
    sessionStorage.removeItem(NEUTRAL_CHAT_KEY);
}
