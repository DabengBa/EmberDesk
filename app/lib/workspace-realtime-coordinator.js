// Coordinates runtime refreshes; the transport and all mutable runtime state stay with their owners.
export function createWorkspaceRealtimeCoordinator(ports) {
    let chatSyncInFlight = false;

    async function syncChat(event) {
        if (chatSyncInFlight || ports.isChatSaving() || ports.hasUnresolvedChatWrite() || ports.isGenerationBusy()) return;
        const target = ports.getChatTarget();
        if (!target?.avatar_url || !target?.file_name || event.avatar !== target.avatar_url || event.chat !== target.file_name) return;
        if (event.version && target.version === event.version) return;
        chatSyncInFlight = true;
        try {
            await ports.reloadChat({ strictReload: true, reconciledChatVersion: event.version ?? undefined });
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
                return;
            }
            if (event.type === 'character.updated') {
                const button = ports.getSelectedButton();
                if (!ports.isSending() && !ports.isChatSaving() && button !== 'create' && button !== 'character_edit') {
                    void ports.refreshCharacters().catch(() => {});
                }
            }
        },
    });
    client.start();
    ports.onSettingsUpdated(() => {
        const revision = ports.getSettingsRevision();
        if (Number.isSafeInteger(revision)) ports.publish({ type: 'settings.updated', revision });
    });
    return client;
}
