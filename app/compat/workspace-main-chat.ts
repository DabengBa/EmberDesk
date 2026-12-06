import type { MainChatCommands } from './workspace-commands';
import { getMainChatStore, type MainChatSnapshot } from '../stores/chat-store';
import { updateMainChatObservation } from '../stores/main-chat-observation-store.js';
import { recordWorkspacePanelMount, recordWorkspacePanelUpdate } from '../stores/workspace-panel-store.js';

type Publication = { commands: MainChatCommands; failure: Element | null };
let publication: Publication | null = null;
const listeners = new Set<() => void>();

export function publishWorkspaceMainChat(state: { mainChatSnapshot: MainChatSnapshot }, commands: MainChatCommands, failure: Element | null) {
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
