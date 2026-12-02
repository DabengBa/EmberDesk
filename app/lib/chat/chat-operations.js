export function getCurrentChatId(characters, characterId) {
    if (characterId !== undefined) {
        return characters?.[characterId]?.chat;
    }
}

export async function renameChat(renameCharacterChat, characterId, oldFileName, newName) {
    return await renameCharacterChat({
        characterId,
        oldFileName,
        newFileName: newName,
        loader: true,
    });
}
