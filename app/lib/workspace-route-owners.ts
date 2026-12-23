import { installWorkspaceRouteDomainOwners } from './workspace-route-sync.ts';
import { this_chid, getCurrentChatId } from './characters/workspace-characters.ts';
import { charactersOwner, setCharacterId } from './characters/lifecycle-ports.ts';
import { selectCharacterById as selectCharacterInLifecycle } from './characters/character-lifecycle-service.ts';
import { closeCurrentChat as closeCurrentChatService, getPastCharacterChats, openCharacterChatLegacy } from './chat/chat-ops-service.ts';
import { setActiveCharacter } from './settings/runtime.ts';

export function installWorkspaceRoutes(): void {
    installWorkspaceRouteDomainOwners({
        charactersOwner: {
            getCharacters: () => charactersOwner.getCharacters(),
            getCharacterId: () => this_chid,
            setCharacterId: (value: Parameters<typeof setCharacterId>[0]) => setCharacterId(value),
            setActiveCharacter: (entityOrKey: unknown) => setActiveCharacter(entityOrKey),
        },
        chatStateOwner: {
            getCurrentChatId: () => getCurrentChatId(),
        },
        chatOperationsOwner: {
            closeCurrentChat: () => closeCurrentChatService(),
            selectCharacterById: (...args: Parameters<typeof selectCharacterInLifecycle>) => selectCharacterInLifecycle(...args),
            getPastCharacterChats: (characterId: string | number | null) => getPastCharacterChats(characterId == null ? null : Number(characterId)),
            openCharacterChat: (fileName: string, options?: Parameters<typeof openCharacterChatLegacy>[1]) => openCharacterChatLegacy(fileName, options),
        },
    });
}
