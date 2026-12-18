import { getCurrentChatGenerationTarget } from '../chat/chat-ops-service.js';
import { event_types, eventSource } from '../events.ts';
import toastr from '../../compat/workspace-notifications.js';

export function createWorkspaceEventInstaller(ports) {
    const { usesWorkspaceGeneration, updateScrollableState, updateSendViewport } = ports;
    return function installGenerationEvents() {
        eventSource.on(event_types.CHAT_CHANGED, (_chatId, reconciledChatVersion) => {
            updateScrollableState({ scroll: null });
            if (reconciledChatVersion !== undefined && ports.getSendViewport()?.completed?.version === reconciledChatVersion) {
                ports.getSendViewport().reconciled = true;
            } else {
                updateSendViewport(null);
            }
            ports.workspaceGeneration.close();
        });
        globalThis.window.addEventListener('pagehide', () => ports.workspaceGeneration.leaveTemporary());
        eventSource.on(event_types.CHAT_LOADED, event => {
            if (usesWorkspaceGeneration()) {
                void ports.workspaceGeneration.select(getCurrentChatGenerationTarget(), event?.detail?.reconciledChatVersion).catch(error => toastr.error(error.message));
            }
        });
    };
}
