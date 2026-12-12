import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

const {
    installWorkspaceRouteDomainOwners,
    resetWorkspaceRouteDomainOwners,
} = await import('../app/lib/workspace-route-bridge.ts');
const {
    applyWorkspaceRouteTarget,
    getWorkspaceSessionStore,
    installWorkspaceRouteNavigator,
} = await import('../app/stores/workspace-session-store.ts');
const { resetCharactersOwner } = await import('../app/stores/characters-store.ts');
const {
    applyWorkspaceRouteTargetFromRuntime,
    activateWorkspaceRouteRuntime,
    captureWorkspaceInitialRouteTarget,
    completeWorkspaceRouteHydration,
    syncWorkspaceSessionFromRuntime,
    syncWorkspaceSessionOnlineStatus,
} = await import('../app/lib/workspace-route-bridge.ts');

let deactivateRouteRuntime;
let originalWindow;
let originalLocation;

function resetSession() {
    getWorkspaceSessionStore().getState().reset();
}

function setPathname(pathname) {
    globalThis.window.location.pathname = pathname;
    globalThis.location = globalThis.window.location;
}

function installAccessors({
    characters = [],
    index = undefined,
    chatId = undefined,

    pastChats = [],
    closeCurrentChat = async () => true,
} = {}) {
    const state = { index };
    const order = [];
    const domainOwners = {
        charactersOwner: {
            getCharacters: jest.fn(() => characters),
            getCharacterId: jest.fn(() => state.index),
            setActiveCharacter: jest.fn(id => order.push(`active:${id}`)),
        },
        chatStateOwner: {

            getCurrentChatId: jest.fn((cards, characterId) => {
                if (characterId !== undefined) return cards?.[characterId]?.chat;
            }),
        },
        chatOperationsOwner: {
            closeCurrentChat: jest.fn(async () => {
                order.push('close');
                state.index = undefined;
                await syncWorkspaceSessionFromRuntime({ replace: false });
                return await closeCurrentChat();
            }),
            selectCharacterById: jest.fn(async (id, options) => {
                order.push(`select:${id}:${options?.switchMenu === false ? 'quiet' : 'menu'}`);
                state.index = id;
            }),
            getPastCharacterChats: jest.fn(async id => {
                order.push(`past:${id}`);
                return pastChats;
            }),
            openCharacterChat: jest.fn(async fileName => {
                order.push(`open:${fileName}`);
                characters[state.index] = { ...characters[state.index], chat: fileName };
            }),
        },

    };
    installWorkspaceRouteDomainOwners(domainOwners);
    return { domainOwners, order, state, characters };
}

beforeEach(() => {
    resetWorkspaceRouteDomainOwners();
    resetSession();
    resetCharactersOwner();
    originalWindow = globalThis.window;
    originalLocation = globalThis.location;
    globalThis.window = { location: { pathname: '/' } };
    globalThis.location = globalThis.window.location;
});

afterEach(() => {
    deactivateRouteRuntime?.();
    deactivateRouteRuntime = undefined;
    globalThis.window = originalWindow;
    globalThis.location = originalLocation;
    resetWorkspaceRouteDomainOwners();
    resetSession();
    resetCharactersOwner();
});

describe('workspace route ownership', () => {

    test('sync is inert before activation, then preserves hydration and history ordering', () => {
        const { domainOwners, state, characters } = installAccessors({
            characters: [{ avatar: 'alice.png' }],
            index: 0,

        });
        characters[0].chat = 'chat-1';
        const navigate = jest.fn();
        const uninstallNavigator = installWorkspaceRouteNavigator(navigate);

        syncWorkspaceSessionFromRuntime({ forceNavigate: true });
        expect(getWorkspaceSessionStore().getState()).toMatchObject({
            characterAvatar: null,
            characterIndex: null,
            chatId: null,
        });

        deactivateRouteRuntime = activateWorkspaceRouteRuntime();
        syncWorkspaceSessionFromRuntime();
        expect(getWorkspaceSessionStore().getState()).toMatchObject({
            characterAvatar: 'alice.png',
            characterIndex: '0',
            chatId: 'chat-1',
        });
        expect(navigate).not.toHaveBeenCalled();

        getWorkspaceSessionStore().getState().setRouteHydrated(true);
        characters[0].chat = 'chat-2';
        setPathname('/c/alice.png/chat-1');
        syncWorkspaceSessionFromRuntime();
        expect(navigate).toHaveBeenCalledWith('/c/alice.png/chat-2', { replace: false });

        navigate.mockClear();
        syncWorkspaceSessionFromRuntime({ replace: true });
        expect(navigate).toHaveBeenCalledWith('/c/alice.png/chat-2', { replace: true });
        expect(domainOwners.charactersOwner.getCharacters).toHaveBeenCalled();
        uninstallNavigator();
    });

    test('applies a URL target through existing runtime owners without reordering side effects', async () => {
        const { domainOwners, order } = installAccessors({
            characters: [{ avatar: 'alice.png', chat: 'chat-1' }, { avatar: 'bob.png' }],
            index: 0,
            pastChats: [{ file_name: 'past-chat' }],
        });
        const navigate = jest.fn();
        const uninstallNavigator = installWorkspaceRouteNavigator(navigate);
        deactivateRouteRuntime = activateWorkspaceRouteRuntime();
        getWorkspaceSessionStore().getState().setRouteHydrated(true);
        setPathname('/c/bob.png/past-chat');
        globalThis.window.location.pathname = '/old-route';

        await applyWorkspaceRouteTargetFromRuntime({ characterAvatar: 'bob.png', chatId: 'past-chat' });

        expect(domainOwners.chatOperationsOwner.selectCharacterById).toHaveBeenCalledWith(1, { switchMenu: false });
        expect(domainOwners.charactersOwner.setActiveCharacter).toHaveBeenCalledWith(1);
        expect(domainOwners.chatOperationsOwner.getPastCharacterChats).toHaveBeenCalledWith(1);
        expect(domainOwners.chatOperationsOwner.openCharacterChat).toHaveBeenCalledWith('past-chat');
        expect(order).toEqual(['select:1:quiet', 'active:1', 'past:1', 'open:past-chat']);
        expect(navigate).toHaveBeenCalledWith('/c/bob.png/past-chat', { replace: true });
        uninstallNavigator();
    });

    test('root target closes the active chat and forces replace through nested session sync', async () => {
        installAccessors({
            characters: [{ avatar: 'alice.png' }],
            index: 0,

        });
        const navigate = jest.fn();
        const uninstallNavigator = installWorkspaceRouteNavigator(navigate);
        deactivateRouteRuntime = activateWorkspaceRouteRuntime();
        getWorkspaceSessionStore().getState().setRouteHydrated(true);
        setPathname('/c/alice.png/chat-1');

        await applyWorkspaceRouteTargetFromRuntime({ characterAvatar: null, chatId: null });

        expect(navigate).toHaveBeenCalledWith('/', { replace: true });
        expect(getWorkspaceSessionStore().getState()).toMatchObject({
            characterAvatar: null,
            characterIndex: null,
            chatId: null,
        });
        uninstallNavigator();
    });

    test('captures the initial route before init and hydrates only after applying it', async () => {
        const { domainOwners, order } = installAccessors({
            characters: [{ avatar: 'alice.png', chat: 'chat-1' }, { avatar: 'bob.png' }],
            index: 0,
            pastChats: [{ file_name: 'deep-chat' }],
        });
        setPathname('/c/bob.png/deep-chat');
        captureWorkspaceInitialRouteTarget();
        deactivateRouteRuntime = activateWorkspaceRouteRuntime();

        const sessionStates = [];
        const unsubscribe = getWorkspaceSessionStore().subscribe(state => {
            sessionStates.push({
                characterAvatar: state.characterAvatar,
                chatId: state.chatId,
                onlineStatus: state.onlineStatus,
                routeHydrated: state.routeHydrated,
            });
        });

        await completeWorkspaceRouteHydration('ready');

        expect(domainOwners.chatOperationsOwner.openCharacterChat).toHaveBeenCalledWith('deep-chat');
        expect(order).toContain('open:deep-chat');
        expect(getWorkspaceSessionStore().getState()).toMatchObject({
            characterAvatar: 'bob.png',
            chatId: 'deep-chat',
            onlineStatus: 'ready',
            routeHydrated: true,
        });
        const applyIndex = order.indexOf('open:deep-chat');
        const onlineIndex = sessionStates.findIndex(state => state.onlineStatus === 'ready');
        const hydratedIndex = sessionStates.findIndex(state => state.routeHydrated);
        expect(applyIndex).toBeGreaterThanOrEqual(0);
        expect(onlineIndex).toBeGreaterThanOrEqual(0);
        expect(hydratedIndex).toBeGreaterThanOrEqual(0);
        expect(onlineIndex).toBeLessThan(hydratedIndex);
        unsubscribe();
    });

    test('online status changes use the app-owned session store after activation', () => {
        installAccessors();
        syncWorkspaceSessionOnlineStatus(null);
        expect(getWorkspaceSessionStore().getState().onlineStatus).toBe('no_connection');

        deactivateRouteRuntime = activateWorkspaceRouteRuntime();
        syncWorkspaceSessionOnlineStatus('connected');
        expect(getWorkspaceSessionStore().getState().onlineStatus).toBe('connected');
    });
});
