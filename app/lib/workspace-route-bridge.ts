import {
    getWorkspaceChat,
    getWorkspaceCharacters,
    getWorkspaceCharacterIndex,
    getWorkspaceCurrentChatId,
    getWorkspaceMainApi,
    getWorkspacePastCharacterChats,
    requestWorkspaceCloseCurrentChat,
    requestWorkspaceOpenCharacterChat,
    requestWorkspaceSelectCharacterById,
    requestWorkspaceSetActiveCharacter,
    syncWorkspaceRuntimeState,
} from './workspace-runtime-commands';
import {
    getWorkspaceSessionStore,
    navigateWorkspaceRoute,
    parseWorkspaceRoutePath,
    type WorkspaceRouteTarget,
} from '../stores/workspace-session-store';

let routeRuntimeActive = false;
let applyingRouteNavigation = false;
let initialRouteTarget: WorkspaceRouteTarget | undefined;

export function syncWorkspaceSessionFromRuntime({ replace = false, forceNavigate = false } = {}): void {
    if (!routeRuntimeActive) {
        return;
    }
    const store = getWorkspaceSessionStore();
    const chat = getWorkspaceChat();
    const characters = getWorkspaceCharacters() as Array<{ avatar?: unknown } | undefined>;
    const index = getWorkspaceCharacterIndex();
    const character = typeof index === 'string' ? characters[Number(index)] : characters[index as number];
    const avatar = index !== undefined ? character?.avatar : undefined;
    const characterAvatar = typeof avatar === 'string' && avatar.length > 0 ? avatar : null;
    const characterIndex = characterAvatar && index !== undefined ? String(index) : null;
    const chatId = characterAvatar ? (getWorkspaceCurrentChatId() || null) : null;
    store.getState().setSelection({ characterAvatar, characterIndex, chatId });
    syncWorkspaceRuntimeState({
        mainApi: String(getWorkspaceMainApi() ?? 'openai'),
        chatMessageCount: Array.isArray(chat) ? chat.length : 0,
    });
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
        if (!target?.characterAvatar) {
            if (getWorkspaceCharacterIndex() !== undefined) {
                await requestWorkspaceCloseCurrentChat();
            }
            syncWorkspaceSessionFromRuntime({ replace: true, forceNavigate: true });
            return;
        }
        const characters = getWorkspaceCharacters() as Array<{ avatar?: unknown; chat?: unknown } | undefined>;
        const chid = characters.findIndex(character => character?.avatar === target.characterAvatar);
        if (chid < 0) {
            syncWorkspaceSessionFromRuntime({ replace: true, forceNavigate: true });
            return;
        }
        if (String(getWorkspaceCharacterIndex()) !== String(chid)) {
            await requestWorkspaceSelectCharacterById(chid, { switchMenu: false });
            requestWorkspaceSetActiveCharacter(chid);
        }
        if (target.chatId && getWorkspaceCurrentChatId() !== target.chatId) {
            const normalizeChatId = (value: unknown) => String(value ?? '').replace(/\.jsonl$/i, '');
            const pastChats = characters[chid]?.chat === target.chatId
                ? [{ file_name: target.chatId }]
                : await getWorkspacePastCharacterChats(chid);
            if (pastChats.some(entry => normalizeChatId(entry?.file_id ?? entry?.file_name) === target.chatId)) {
                await requestWorkspaceOpenCharacterChat(target.chatId);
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
