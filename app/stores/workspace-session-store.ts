import { useSyncExternalStore } from 'react';
import { createStore, type StoreApi } from 'zustand/vanilla';
import {
    getWorkspaceRuntimeStateStore,
    type WorkspaceRuntimeState,
} from '../lib/workspace-runtime-commands';

export interface WorkspaceRouteTarget {
    readonly characterAvatar: string | null;
    readonly chatId: string | null;
}

export interface WorkspaceSessionState {
    readonly characterAvatar: string | null;
    readonly characterIndex: string | null;
    readonly chatId: string | null;
    readonly onlineStatus: string;
    readonly routeHydrated: boolean;
    setSelection(next: {
        characterAvatar: string | null;
        characterIndex: string | null;
        chatId: string | null;
    }): void;
    setOnlineStatus(onlineStatus: string): void;
    setRouteHydrated(hydrated: boolean): void;
    reset(): void;
}

export type WorkspaceSessionStore = StoreApi<WorkspaceSessionState>;
export type WorkspaceRouteNavigator = (path: string, options?: { replace?: boolean }) => void;
export type WorkspaceRouteTargetHandler = (target: WorkspaceRouteTarget) => Promise<void> | void;

const EMPTY_ROUTE_TARGET: WorkspaceRouteTarget = {
    characterAvatar: null,
    chatId: null,
};

function normalizeNullableString(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    return value.length > 0 ? value : null;
}

/**
 * Serializes the active character avatar and chat file into a canonical SPA path.
 */
export function buildWorkspaceRoutePath({ characterAvatar, chatId }: WorkspaceRouteTarget): string {
    const avatar = normalizeNullableString(characterAvatar);
    if (!avatar) {
        return '/';
    }
    const encodedAvatar = encodeURIComponent(avatar);
    const chat = normalizeNullableString(chatId);
    if (!chat) {
        return `/c/${encodedAvatar}`;
    }
    return `/c/${encodedAvatar}/${encodeURIComponent(chat)}`;
}

/**
 * Parses `/`, `/c/:characterId`, and `/c/:characterId/:chatId` into decoded targets.
 * Rejects malformed URI encoding or invalid route shapes cleanly back to empty selection.
 */
export function parseWorkspaceRoutePath(pathname: string): WorkspaceRouteTarget {
    if (typeof pathname !== 'string') {
        return EMPTY_ROUTE_TARGET;
    }
    const withoutSuffix = pathname.split('#')[0]?.split('?')[0] ?? '';
    const segments = withoutSuffix.split('/').filter(Boolean);
    if (segments[0] !== 'c' || (segments.length !== 2 && segments.length !== 3)) {
        return EMPTY_ROUTE_TARGET;
    }
    try {
        const characterAvatar = normalizeNullableString(decodeURIComponent(segments[1]));
        if (!characterAvatar) {
            return EMPTY_ROUTE_TARGET;
        }
        const chatId = segments.length === 3
            ? normalizeNullableString(decodeURIComponent(segments[2]))
            : null;
        return { characterAvatar, chatId };
    } catch {
        return EMPTY_ROUTE_TARGET;
    }
}

export function createWorkspaceSessionStore(): WorkspaceSessionStore {
    return createStore<WorkspaceSessionState>(set => ({
        characterAvatar: null,
        characterIndex: null,
        chatId: null,
        onlineStatus: 'no_connection',
        routeHydrated: false,
        setSelection: next => set(state => {
            const characterAvatar = normalizeNullableString(next.characterAvatar);
            const characterIndex = characterAvatar ? normalizeNullableString(next.characterIndex) : null;
            const chatId = characterAvatar ? normalizeNullableString(next.chatId) : null;
            if (
                state.characterAvatar === characterAvatar
                && state.characterIndex === characterIndex
                && state.chatId === chatId
            ) {
                return state;
            }
            return { characterAvatar, characterIndex, chatId };
        }),
        setOnlineStatus: onlineStatus => set(state => {
            const nextStatus = typeof onlineStatus === 'string' && onlineStatus.length > 0
                ? onlineStatus
                : 'no_connection';
            return state.onlineStatus === nextStatus ? state : { onlineStatus: nextStatus };
        }),
        setRouteHydrated: hydrated => set(state => (
            state.routeHydrated === hydrated ? state : { routeHydrated: hydrated }
        )),
        reset: () => set({
            characterAvatar: null,
            characterIndex: null,
            chatId: null,
            onlineStatus: 'no_connection',
            routeHydrated: false,
        }),
    }));
}

let sharedStore: WorkspaceSessionStore | undefined;
let installedNavigator: WorkspaceRouteNavigator | null = null;
let installedTargetHandler: WorkspaceRouteTargetHandler | null = null;

/**
 * Returns the singleton typed workspace session store shared between routes and shell adapters.
 */
export function getWorkspaceSessionStore(): WorkspaceSessionStore {
    return sharedStore ??= createWorkspaceSessionStore();
}

export function useWorkspaceSessionStore<T>(selector: (state: WorkspaceSessionState) => T): T {
    const store = getWorkspaceSessionStore();
    return useSyncExternalStore(
        store.subscribe,
        () => selector(store.getState()),
        () => selector(store.getState()),
    );
}

/**
 * Registers the router navigator callback for runtime-triggered URL updates.
 */
export function installWorkspaceRouteNavigator(navigate: WorkspaceRouteNavigator): () => void {
    installedNavigator = navigate;
    return () => {
        if (installedNavigator === navigate) {
            installedNavigator = null;
        }
    };
}

/**
 * Navigates to the canonical route for `target` when it differs from `location.pathname`.
 */
export function navigateWorkspaceRoute(
    target: WorkspaceRouteTarget,
    options?: { replace?: boolean },
): string {
    const targetPath = buildWorkspaceRoutePath(target);
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : null;
    if (currentPath !== targetPath) {
        installedNavigator?.(targetPath, options);
    }
    return targetPath;
}

/**
 * Registers the workspace handler invoked when URL navigation targets a different character/chat.
 */
export function installWorkspaceRouteTargetHandler(handler: WorkspaceRouteTargetHandler): () => void {
    installedTargetHandler = handler;
    return () => {
        if (installedTargetHandler === handler) {
            installedTargetHandler = null;
        }
    };
}

export async function applyWorkspaceRouteTarget(target: WorkspaceRouteTarget): Promise<void> {
    await installedTargetHandler?.(target);
}

export function useWorkspaceRuntimeState<T>(selector: (state: WorkspaceRuntimeState) => T): T {
    const store = getWorkspaceRuntimeStateStore();
    return useSyncExternalStore(
        store.subscribe,
        () => selector(store.getState()),
        () => selector(store.getState()),
    );
}
