import {
    getWorkspaceSessionStore,
    navigateWorkspaceRoute,
    parseWorkspaceRoutePath,
    type WorkspaceRouteTarget,
} from '../stores/workspace-session-store';
import { toSafeString } from './utils/string.ts';

export interface WorkspaceRouteCharactersOwner {
    getCharacters: () => readonly unknown[];
    getCharacterId: () => number | string | undefined;
    setActiveCharacter: (entityOrKey: unknown) => void;
    setCharacterId?: (value: number | string | undefined) => void;
}

export interface WorkspaceRouteChatStateOwner {
    getCurrentChatId: (characters: readonly unknown[], characterId: number | string | undefined) => unknown;
}

export interface WorkspaceRouteChatOperationsOwner {
    closeCurrentChat: () => Promise<unknown>;
    selectCharacterById: (id: number | string, options?: { switchMenu?: boolean }) => Promise<unknown>;
    getPastCharacterChats: (characterId: number | string | null) => Promise<Array<{ file_id?: unknown; file_name?: unknown }>>;
    openCharacterChat: (fileName: string) => Promise<unknown>;
}

export interface WorkspaceRouteDomainOwners {
    charactersOwner: WorkspaceRouteCharactersOwner;
    chatStateOwner: WorkspaceRouteChatStateOwner;
    chatOperationsOwner: WorkspaceRouteChatOperationsOwner;

}

let domainOwners: WorkspaceRouteDomainOwners = {
    charactersOwner: {
        getCharacters: () => [],
        getCharacterId: () => undefined,
        setActiveCharacter: () => {},
    },
    chatStateOwner: {

        getCurrentChatId: () => undefined,
    },
    chatOperationsOwner: {
        closeCurrentChat: async () => false,
        selectCharacterById: async () => undefined,
        getPastCharacterChats: async () => [],
        openCharacterChat: async () => undefined,
    },

};

export function installWorkspaceRouteDomainOwners(owners: WorkspaceRouteDomainOwners): void {
    domainOwners = owners;
}

export function resetWorkspaceRouteDomainOwners(): void {
    domainOwners = {
        charactersOwner: {
            getCharacters: () => [],
            getCharacterId: () => undefined,
            setActiveCharacter: () => {},
        },
        chatStateOwner: {

            getCurrentChatId: () => undefined,
        },
        chatOperationsOwner: {
            closeCurrentChat: async () => false,
            selectCharacterById: async () => undefined,
            getPastCharacterChats: async () => [],
            openCharacterChat: async () => undefined,
        },

    };
}

let routeRuntimeActive = false;
let applyingRouteNavigation = false;
let initialRouteTarget: WorkspaceRouteTarget | undefined;

export function syncWorkspaceSessionFromRuntime({ replace = false, forceNavigate = false } = {}): void {
    if (!routeRuntimeActive) {
        return;
    }
    const store = getWorkspaceSessionStore();
    const { charactersOwner, chatStateOwner } = domainOwners;
    const characters = charactersOwner.getCharacters() as Array<{ avatar?: unknown; chat?: unknown } | undefined>;
    const index = charactersOwner.getCharacterId();
    const character = typeof index === 'string' ? characters[Number(index)] : characters[index as number];
    const avatar = index !== undefined ? character?.avatar : undefined;
    const characterAvatar = typeof avatar === 'string' && avatar.length > 0 ? avatar : null;
    const characterIndex = characterAvatar && index !== undefined ? String(index) : null;
    const currentChatId = characterAvatar ? chatStateOwner.getCurrentChatId(characters, index) : undefined;
    const chatId = currentChatId ? toSafeString(currentChatId) : null;
    store.getState().setSelection({ characterAvatar, characterIndex, chatId });

    if (forceNavigate || store.getState().routeHydrated) {
        navigateWorkspaceRoute(
            { characterAvatar, chatId },
            { replace: replace || applyingRouteNavigation },
        );
    }
}

export async function applyWorkspaceRouteTargetFromRuntime(target: WorkspaceRouteTarget): Promise<void> {
    if (!routeRuntimeActive) {
        return;
    }
    applyingRouteNavigation = true;
    try {
        const { charactersOwner, chatStateOwner, chatOperationsOwner } = domainOwners;
        if (!target?.characterAvatar) {
            if (charactersOwner.getCharacterId() !== undefined) {
                await chatOperationsOwner.closeCurrentChat();
            }
            syncWorkspaceSessionFromRuntime({ replace: true, forceNavigate: true });
            return;
        }
        const characters = charactersOwner.getCharacters() as Array<{ avatar?: unknown; chat?: unknown } | undefined>;
        const chid = characters.findIndex(character => character?.avatar === target.characterAvatar);
        if (chid < 0) {
            syncWorkspaceSessionFromRuntime({ replace: true, forceNavigate: true });
            return;
        }
        if (String(charactersOwner.getCharacterId()) !== String(chid)) {
            await chatOperationsOwner.selectCharacterById(chid, { switchMenu: false });
            charactersOwner.setActiveCharacter(chid);
        }
        if (target.chatId && toSafeString(chatStateOwner.getCurrentChatId(characters, charactersOwner.getCharacterId()) ?? '') !== target.chatId) {
            const normalizeChatId = (value: unknown) => toSafeString(value ?? '').replace(/\.jsonl$/i, '');
            const pastChats = characters[chid]?.chat === target.chatId
                ? [{ file_name: target.chatId }]
                : await chatOperationsOwner.getPastCharacterChats(chid);
            if (pastChats.some(entry => normalizeChatId(entry?.file_id ?? entry?.file_name) === target.chatId)) {
                await chatOperationsOwner.openCharacterChat(target.chatId);
            } else {
                syncWorkspaceSessionFromRuntime({ replace: true, forceNavigate: true });
                return;
            }
        }
        syncWorkspaceSessionFromRuntime({ replace: true, forceNavigate: true });
    } finally {
        applyingRouteNavigation = false;
    }
}

export function captureWorkspaceInitialRouteTarget(pathname = globalThis.location?.pathname ?? '/'): void {
    initialRouteTarget = parseWorkspaceRoutePath(pathname);
}

export function activateWorkspaceRouteRuntime(): () => void {
    routeRuntimeActive = true;
    return () => {
        routeRuntimeActive = false;
        applyingRouteNavigation = false;
        initialRouteTarget = undefined;
    };
}

export function syncWorkspaceSessionOnlineStatus(value: string | null | undefined): void {
    if (!routeRuntimeActive) {
        return;
    }
    getWorkspaceSessionStore().getState().setOnlineStatus(String(value ?? 'no_connection'));
}

export async function completeWorkspaceRouteHydration(onlineStatus: string): Promise<void> {
    if (initialRouteTarget?.characterAvatar) {
        await applyWorkspaceRouteTargetFromRuntime(initialRouteTarget);
    }
    syncWorkspaceSessionOnlineStatus(onlineStatus);
    getWorkspaceSessionStore().getState().setRouteHydrated(true);
}
