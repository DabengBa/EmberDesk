export interface CharacterChatEntry {
    chat?: string;
}

export interface RenameCharacterChatParams {
    characterId: number | string | undefined;
    oldFileName: string;
    newFileName: string;
    loader: boolean;
}

export function getCurrentChatId(
    characters: Readonly<Record<string | number, CharacterChatEntry | undefined>> | readonly (CharacterChatEntry | undefined)[] | undefined,
    characterId: number | string | undefined,
): string | undefined {
    if (characterId !== undefined && characters) {
        return (characters as Record<string | number, CharacterChatEntry | undefined>)[characterId]?.chat;
    }
    return undefined;
}

export async function renameChat<T>(
    renameCharacterChat: (params: RenameCharacterChatParams) => Promise<T> | T,
    characterId: number | string | undefined,
    oldFileName: string,
    newName: string,
): Promise<T> {
    return await renameCharacterChat({
        characterId,
        oldFileName,
        newFileName: newName,
        loader: true,
    });
}
