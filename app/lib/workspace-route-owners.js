import { installWorkspaceRouteDomainOwners } from './workspace-route-bridge.ts';
import { this_chid, getCurrentChatId } from './characters/workspace-characters.ts';
import { charactersOwner, setCharacterId } from './characters/lifecycle-ports.js';
import { selectCharacterById as selectCharacterInLifecycle } from './characters/character-lifecycle-service.js';
import { closeCurrentChat as closeCurrentChatService, getPastCharacterChats, openCharacterChatLegacy } from './chat/chat-ops-service.js';
import { setActiveCharacter } from './settings/runtime.js';

export function installWorkspaceRoutes() {
    installWorkspaceRouteDomainOwners({
        charactersOwner: {
            getCharacters: () => charactersOwner.getCharacters(),
            getCharacterId: () => this_chid,
            setCharacterId: value => setCharacterId(value),
            setActiveCharacter: entityOrKey => setActiveCharacter(entityOrKey),
        },
        chatStateOwner: {
            getCurrentChatId: (cards, characterId) => getCurrentChatId(cards, characterId),
        },
        chatOperationsOwner: {
            closeCurrentChat: (...args) => closeCurrentChatService(...args),
            selectCharacterById: (...args) => selectCharacterInLifecycle(...args),
            getPastCharacterChats: (...args) => getPastCharacterChats(...args),
            openCharacterChat: (...args) => openCharacterChatLegacy(...args),
        },

    });
}
