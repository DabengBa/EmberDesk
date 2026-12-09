import { createWorkspaceRealtimeCoordinator } from '/react/login/workspace/realtime.js';
import { is_send_press } from '/react/login/workspace/generation-compat.js';
import { t } from '/scripts/i18n.js';
import { isChatSaving } from '/react/login/workspace/chat-state.js';
import { event_types, eventSource } from '/scripts/events.js';
import { getCharacters } from '/scripts/character-lifecycle-service.js';
import { getChat, getCurrentChatGenerationTarget, hasUnresolvedChatWrite, retryPendingChatOperations } from '/scripts/chat-ops-service.js';
import { createWorkspaceConnectivityController } from '/scripts/workspace-connectivity.js';
import { createWorkspaceRealtimeClient, publishLocalWorkspaceEvent } from '/scripts/workspace-realtime.js';
import { refreshCsrfToken } from '/scripts/request-context.js';
import { runtimeSettingsConflict, settingsLifecycle } from './settings/runtime.js';
import { selected_button } from './characters/lifecycle-ports.js';
import { usesWorkspaceGeneration, workspaceGeneration } from './generation/runtime.js';

function syncWorkspaceConnectivityBanner() {
    const actions = document.getElementById('chat_reply_actions');
    if (!actions) return;
    const status = workspaceConnectivity.getState();
    const reconnecting = workspaceGeneration.reconnecting();
    const visible = status !== 'online' || reconnecting;
    let badge = /** @type {HTMLOutputElement | null} */ (document.getElementById('workspace_connectivity_status'));
    if (!visible) {
        if (badge) badge.hidden = true;
        return;
    }
    if (!badge) {
        badge = document.createElement('output');
        badge.id = 'workspace_connectivity_status';
        badge.setAttribute('aria-live', 'polite');
        actions.appendChild(badge);
    }
    badge.textContent = status === 'offline'
        ? t`Connection lost — waiting to reconnect…`
        : t`Reconnecting session…`;
    badge.hidden = false;
}

let workspaceRealtime = null;

let lastWorkspaceConnectivityState = 'online';

const workspaceConnectivity = createWorkspaceConnectivityController({
    ping: async signal => {
        const response = await fetch('/api/ping', { cache: 'no-cache', signal });
        return response.ok;
    },
    refreshCsrf: () => refreshCsrfToken(),
    resyncGeneration: () => usesWorkspaceGeneration()
        ? workspaceGeneration.resync(getCurrentChatGenerationTarget())
        : Promise.resolve(false),
    retryPendingChats: () => retryPendingChatOperations(),
    isGenerationReconnecting: () => workspaceGeneration.reconnecting(),
    onStatusChange: () => {
        syncWorkspaceConnectivityBanner();
        const nextState = workspaceConnectivity.getState();
        if (lastWorkspaceConnectivityState !== 'online' && nextState === 'online') {
            workspaceRealtime?.reconnect?.();
        }
        lastWorkspaceConnectivityState = nextState;
    },
});

export function startWorkspaceConnectivity() {
    workspaceConnectivity.start();
}

export function installWorkspaceRealtime() {
    workspaceRealtime = createWorkspaceRealtimeCoordinator({
        createClient: createWorkspaceRealtimeClient,
        onSettingsUpdated: listener => eventSource.on(event_types.SETTINGS_UPDATED, listener),
        publish: publishLocalWorkspaceEvent,
        hasSettingsConflict: () => runtimeSettingsConflict.hasConflict(),
        getSettingsRevision: () => runtimeSettingsConflict.getRevision(),
        syncSettingsRevision: revision => settingsLifecycle.syncRemoteSettingsRevision(revision),
        isChatSaving: () => isChatSaving,
        hasUnresolvedChatWrite,
        isGenerationBusy: () => workspaceGeneration.busy(),
        getChatTarget: getCurrentChatGenerationTarget,
        reloadChat: options => getChat(options),
        isSending: () => is_send_press,
        getSelectedButton: () => selected_button,
        refreshCharacters: () => getCharacters(),
    });
}

export {
    syncWorkspaceConnectivityBanner,
    workspaceConnectivity,
};
