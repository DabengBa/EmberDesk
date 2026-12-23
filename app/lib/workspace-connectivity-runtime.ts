import { createWorkspaceRealtimeCoordinator, type WorkspaceRealtimeClientHandle } from './workspace-realtime-coordinator.ts';

import { t } from './i18n/runtime.ts';
import { getCurrentUserHandle } from './user.ts';
import { sharedEventSource } from './shared-event-source.ts';
import { isChatSaving } from '../stores/chat-store.ts';
import { event_types, eventSource } from './events.ts';

import { getChat, getCurrentChatGenerationTarget, hasUnresolvedChatWrite, retryPendingChatOperations } from './chat/chat-ops-service.js';
import { createWorkspaceConnectivityController } from './realtime/workspace-connectivity.ts';
import { createWorkspaceRealtimeClient, publishLocalWorkspaceEvent } from './realtime/workspace-realtime.ts';
import { fetchWithCsrfRecovery, getRequestHeaders, refreshCsrfToken } from './request-context.ts';
import { runtimeSettingsConflict, settingsLifecycle } from './settings/runtime.ts';

import { usesWorkspaceGeneration, workspaceGeneration } from './generation/runtime.js';

function syncWorkspaceConnectivityBanner(): void {
    const actions = document.getElementById('chat_reply_actions');
    if (!actions) return;
    const status = workspaceConnectivity.getState();
    const reconnecting = workspaceGeneration.reconnecting();
    const visible = status !== 'online' || reconnecting;
    let badge = document.getElementById('workspace_connectivity_status') as HTMLOutputElement | null;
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

let workspaceRealtime: WorkspaceRealtimeClientHandle | null = null;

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

export function startWorkspaceConnectivity(): void {
    workspaceConnectivity.start();
}

export function installWorkspaceRealtime(): void {
    eventSource.once(event_types.SETTINGS_LOADED, startRealtime);
}

function startRealtime(): void {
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
        reloadChat: options => (getChat as (opts: { strictReload?: boolean; reconciledChatVersion?: string }) => Promise<unknown>)(options),
    });
    const stop = () => workspaceRealtime?.stop();
    const resume = () => {
        workspaceRealtime?.start();
        void settingsLifecycle.syncRemoteSettingsRevision(undefined);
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

async function reconcileResumedChat(): Promise<void> {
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
        if (current?.avatar_url !== target.avatar_url || current?.file_name !== target.file_name || current?.version !== target.version) return;
        await (getChat as (opts: { strictReload?: boolean; reconciledChatVersion?: string }) => Promise<unknown>)({ strictReload: true, reconciledChatVersion: version });
    } catch {
        // The connectivity controller retries synchronization when back online.
    }
}
