import { createWorkspaceRealtimeCoordinator } from '/react/login/workspace/realtime.js';

import { t } from '/scripts/i18n.js';
import { getCurrentUserHandle } from '/scripts/user.js';
import { sharedEventSource } from '/scripts/shared-event-source.js';
import { isChatSaving } from '/react/login/workspace/chat-state.js';
import { event_types, eventSource } from '/scripts/events.js';

import { getChat, getCurrentChatGenerationTarget, hasUnresolvedChatWrite, retryPendingChatOperations } from '/scripts/chat-ops-service.js';
import { createWorkspaceConnectivityController } from '/scripts/workspace-connectivity.js';
import { createWorkspaceRealtimeClient, publishLocalWorkspaceEvent } from '/scripts/workspace-realtime.js';
import { fetchWithCsrfRecovery, getRequestHeaders, refreshCsrfToken } from '/scripts/request-context.js';
import { runtimeSettingsConflict, settingsLifecycle } from './settings/runtime.js';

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
    eventSource.once(event_types.SETTINGS_LOADED, startRealtime);
}

function startRealtime() {
    const account = getCurrentUserHandle();
    workspaceRealtime = createWorkspaceRealtimeCoordinator({
        createClient: options => createWorkspaceRealtimeClient({
            ...options,
            channelName: `emberdesk-tab-sync:${account}`,
            createEventSource: url => sharedEventSource(url, account, ['connected', 'ping', 'settings.updated', 'chat.updated', 'character.updated']),
        }),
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

    });
    const stop = () => workspaceRealtime.stop();
    const resume = () => {
        workspaceRealtime.start();
        void settingsLifecycle.syncRemoteSettingsRevision();
        void reconcileResumedChat();
    };
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', event => { if (event.persisted) resume(); });
    document.addEventListener('freeze', stop);
    document.addEventListener('resume', resume);
}

export {
    syncWorkspaceConnectivityBanner,
    workspaceConnectivity,
};

async function reconcileResumedChat() {
    const target = getCurrentChatGenerationTarget();
    if (!target?.version || workspaceGeneration.busy()) return;
    try {
        const response = await fetchWithCsrfRecovery('/api/chats/get', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(target),
        });
        const version = response.headers.get('X-Chat-Version');
        await response.body?.cancel();
        const current = getCurrentChatGenerationTarget();
        if (!response.ok || !version || version === target.version || isChatSaving || hasUnresolvedChatWrite() || workspaceGeneration.busy()) return;
        if (current?.avatar_url !== target.avatar_url || current.file_name !== target.file_name || current.version !== target.version) return;
        await getChat({ strictReload: true, reconciledChatVersion: version });
    } catch {
        // The connectivity controller retries synchronization when back online.
    }
}
