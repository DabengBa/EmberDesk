export interface ResetChatStateOptions {
    currentCharacterId: string | undefined;
    neutralCharacterName: string;
    systemUserName: string;
    chat: any[];
    safetyChat: any[];
    characters: any[];
    setCharacterId: (value: undefined) => void;
    clearState?: () => void;
    clearCharacters?: boolean;
}

/**
 * Applies the shared chat-state reset mechanics used when leaving the current chat.
 */
export function applyResetChatState({
    currentCharacterId,
    neutralCharacterName,
    systemUserName,
    chat,
    safetyChat,
    characters,
    setCharacterId,
    clearState,
    clearCharacters = true,
}: ResetChatStateOptions): string {
    const nextCharacterName = (currentCharacterId === undefined && neutralCharacterName) ? neutralCharacterName : systemUserName;

    setCharacterId(undefined);
    chat.splice(0, chat.length, ...safetyChat);

    if (clearCharacters) {
        if (typeof clearState === 'function') {
            clearState();
        } else {
            characters.length = 0;
        }
    }

    return nextCharacterName;
}
