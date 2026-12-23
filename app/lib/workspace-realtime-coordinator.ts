export type WorkspaceRealtimeEvent = Record<string, unknown> & {
    type?: string;
    revision?: number | string;
    avatar?: string;
    chat?: string;
    version?: string | number;
};

export interface WorkspaceRealtimeClientHandle {
    start: () => void;
    stop: () => void;
    reconnect?: () => void;
}

export interface WorkspaceChatTarget {
    avatar_url?: string;
    file_name?: string;
    version?: string | null;
}

export interface WorkspaceRealtimeCoordinatorPorts {
    createClient: (options: { onEvent: (event: WorkspaceRealtimeEvent) => void }) => WorkspaceRealtimeClientHandle;
    onSettingsUpdated: (listener: () => void) => unknown;
    publish: (event: WorkspaceRealtimeEvent) => unknown;
    hasSettingsConflict: () => boolean;
    getSettingsRevision: () => number | null | undefined;
    syncSettingsRevision: (revision?: number) => Promise<unknown> | unknown;
    isChatSaving: () => boolean;
    hasUnresolvedChatWrite: () => boolean;
    isGenerationBusy: () => boolean;
    getChatTarget: () => WorkspaceChatTarget | null | undefined;
    reloadChat: (options: { strictReload: boolean; reconciledChatVersion?: string }) => Promise<unknown>;
}

// Coordinates runtime refreshes; the transport and all mutable runtime state stay with their owners.
export function createWorkspaceRealtimeCoordinator(ports: WorkspaceRealtimeCoordinatorPorts): WorkspaceRealtimeClientHandle {
    let chatSyncInFlight = false;

    async function syncChat(event: WorkspaceRealtimeEvent): Promise<void> {
        if (chatSyncInFlight || ports.isChatSaving() || ports.hasUnresolvedChatWrite() || ports.isGenerationBusy()) return;
        const target = ports.getChatTarget();
        if (!target?.avatar_url || !target?.file_name || event.avatar !== target.avatar_url || event.chat !== target.file_name) return;
        if (event.version != null && String(event.version) !== '' && target.version === String(event.version)) return;
        chatSyncInFlight = true;
        try {
            await ports.reloadChat({ strictReload: true, reconciledChatVersion: event.version != null ? String(event.version) : undefined });
        } catch {
            // Ignore concurrent/aborted remote chat refreshes.
        } finally {
            chatSyncInFlight = false;
        }
    }

    const client = ports.createClient({
        onEvent(event) {
            if (!event || typeof event !== 'object') return;
            if (event.type === 'settings.updated') {
                const nextRev = Number(event.revision);
                if (!ports.hasSettingsConflict() && Number.isSafeInteger(nextRev) && nextRev > (ports.getSettingsRevision() ?? 0)) {
                    void ports.syncSettingsRevision(nextRev);
                }
                return;
            }
            if (event.type === 'chat.updated') {
                void syncChat(event);
            }
        },
    });
    client.start();
    ports.onSettingsUpdated(() => {
        const revision = ports.getSettingsRevision();
        if (typeof revision === 'number' && Number.isSafeInteger(revision)) ports.publish({ type: 'settings.updated', revision });
    });
    return client;
}
