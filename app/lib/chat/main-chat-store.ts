import type { MainChatCommands } from '../workspace/commands';
import { getMainChatStore, type MainChatSnapshot } from '../../stores/chat-store';
import { updateMainChatObservation, type MainChatObservationInput } from '../../stores/main-chat-observation-store.ts';
import { recordWorkspacePanelMount, recordWorkspacePanelUpdate } from '../../stores/workspace-panel-store.ts';

type Publication = { commands: MainChatCommands; failure: Element | null };
let publication: Publication | null = null;
const listeners = new Set<() => void>();
let refreshPresentation: (() => void | Promise<unknown>) | undefined;
let pendingRefresh: number | null = null;

export function installMainChatPresentationRefresh(refresh: () => void | Promise<unknown>) {
    refreshPresentation = refresh;
}

export function refreshMainChatPresentation() {
    void refreshPresentation?.();
}

export function scheduleMainChatMessageListPanelRefresh() {
    if (!refreshPresentation || pendingRefresh !== null) return;
    pendingRefresh = requestAnimationFrame(() => {
        pendingRefresh = null;
        refreshMainChatPresentation();
    });
}

export function publishWorkspaceMainChat(state: { mainChatSnapshot: MainChatSnapshot } & MainChatObservationInput, commands: MainChatCommands, failure: Element | null) {
    getMainChatStore().getState().replaceSnapshot(state.mainChatSnapshot);
    if (!publication) recordWorkspacePanelMount('mainChatMessageList', state, commands);
    recordWorkspacePanelUpdate('mainChatMessageList', state, commands);
    updateMainChatObservation(state);
    publication = { commands, failure };
    listeners.forEach(listener => listener());
}

export const getWorkspaceMainChat = () => publication;
export const getWorkspaceMainChatServerSnapshot = () => null;
export function subscribeWorkspaceMainChat(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
