import { useSyncExternalStore } from 'react';

export type WorkspaceDrawer = { id: string; open: boolean; pinned: boolean };

export const WORKSPACE_DRAWER_STATE_EVENT = 'emberdesk:workspace-drawer-state-change';

type DrawerStateScope = typeof globalThis & {
    __emberDeskWorkspaceDrawerState?: Map<string, WorkspaceDrawer>;
};

function drawerStateScope(): DrawerStateScope {
    return globalThis as DrawerStateScope;
}

function drawerState(): Map<string, WorkspaceDrawer> {
    return drawerStateScope().__emberDeskWorkspaceDrawerState ??= new Map();
}

function emptyDrawerState(): Map<string, WorkspaceDrawer> {
    return new Map();
}

export function emitWorkspaceDrawerStateChange(): void {
    if (typeof document === 'undefined') return;
    document.dispatchEvent(new Event(WORKSPACE_DRAWER_STATE_EVENT));
}

export function getWorkspaceDrawerState(): Map<string, WorkspaceDrawer> {
    return drawerState();
}

export function getWorkspaceDrawer(id: string): WorkspaceDrawer | null {
    return drawerState().get(id) ?? null;
}

export function setWorkspaceDrawer(id: string, patch: Partial<WorkspaceDrawer>): WorkspaceDrawer {
    const state = drawerState();
    const previous = state.get(id) ?? { id, open: false, pinned: false };
    const next = { ...previous, ...patch, id };
    const snapshot = new Map(state);
    snapshot.set(id, next);
    drawerStateScope().__emberDeskWorkspaceDrawerState = snapshot;
    emitWorkspaceDrawerStateChange();
    return next;
}

export function subscribeWorkspaceDrawerState(listener: () => void): () => void {
    if (typeof document === 'undefined') return () => undefined;
    document.addEventListener(WORKSPACE_DRAWER_STATE_EVENT, listener);
    return () => document.removeEventListener(WORKSPACE_DRAWER_STATE_EVENT, listener);
}

export function useWorkspaceDrawerState(): Map<string, WorkspaceDrawer> {
    return useSyncExternalStore(subscribeWorkspaceDrawerState, getWorkspaceDrawerState, emptyDrawerState);
}

export function useWorkspaceDrawer(id: string): WorkspaceDrawer | null {
    const state = useWorkspaceDrawerState();
    return state.get(id) ?? null;
}
