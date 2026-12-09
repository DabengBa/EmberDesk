import { jest, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { createWorkspaceRealtimeCoordinator } from '../app/lib/workspace-realtime-coordinator.js';

test('realtime coordination is owned outside the composition root', () => {
    const source = readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');
    expect(source).not.toContain('let remoteChatSyncInFlight');
    expect(source).not.toContain("event.type === 'chat.updated'");
});

test('realtime events respect live guards, versions and in-flight chat refreshes', async () => {
    let receive, resolveReload, settingsListener;
    const reload = jest.fn(() => new Promise(resolve => { resolveReload = resolve; }));
    const refreshSettings = jest.fn();
    const refreshCharacters = jest.fn(async () => {});
    const publish = jest.fn();
    const state = { saving: false, busy: false, conflict: false, revision: 4, button: 'characters' };
    const client = { start: jest.fn(), reconnect: jest.fn() };
    const coordinator = createWorkspaceRealtimeCoordinator({
        createClient: options => { receive = options.onEvent; return client; },
        onSettingsUpdated: listener => { settingsListener = listener; }, publish,
        hasSettingsConflict: () => state.conflict, getSettingsRevision: () => state.revision,
        syncSettingsRevision: refreshSettings,
        isChatSaving: () => state.saving, hasUnresolvedChatWrite: () => false,
        isGenerationBusy: () => state.busy,
        getChatTarget: () => ({ avatar_url: 'a', file_name: 'b', version: 'v1' }), reloadChat: reload,
        isSending: () => false, getSelectedButton: () => state.button, refreshCharacters,
    });
    expect(coordinator).toBe(client);
    expect(client.start).toHaveBeenCalledTimes(1);
    receive({ type: 'settings.updated', revision: 5 });
    state.conflict = true;
    receive({ type: 'settings.updated', revision: 6 });
    expect(refreshSettings).toHaveBeenCalledTimes(1);
    expect(refreshSettings).toHaveBeenCalledWith(5);
    settingsListener();
    expect(publish).toHaveBeenCalledWith({ type: 'settings.updated', revision: 4 });
    state.saving = true;
    receive({ type: 'chat.updated', avatar: 'a', chat: 'b', version: 'v2' });
    state.saving = false;
    receive({ type: 'chat.updated', avatar: 'a', chat: 'b', version: 'v1' });
    receive({ type: 'chat.updated', avatar: 'a', chat: 'b', version: 'v2' });
    receive({ type: 'chat.updated', avatar: 'a', chat: 'b', version: 'v3' });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledWith({ strictReload: true, reconciledChatVersion: 'v2' });
    resolveReload();
    await Promise.resolve();
    receive({ type: 'chat.updated', avatar: 'a', chat: 'b', version: 'v3' });
    expect(reload).toHaveBeenCalledTimes(2);
    receive({ type: 'character.updated' });
    state.button = 'create';
    receive({ type: 'character.updated' });
    expect(refreshCharacters).toHaveBeenCalledTimes(1);
});
