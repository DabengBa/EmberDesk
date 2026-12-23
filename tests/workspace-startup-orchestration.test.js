import { readFileSync } from 'node:fs';
import { expect, vi, test } from 'vitest';
import { startWorkspaceRuntime } from '../app/lib/workspace-startup.ts';
import { setStreamingProcessor, stopStreamingOnWorkspaceUnload } from '../app/lib/generation/shared-state.ts';

test('workspace entry connects unload directly to the installed browser and generation owners', () => {
    const entry = readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');

    expect(entry).toContain('cancelTts: cancelWorkspaceSpeech');
    expect(entry).toContain('stopStreaming: stopStreamingOnWorkspaceUnload');

});

test('chat presentation observers are connected by browser feature hydration', () => {
    const nativeStartup = readFileSync(new URL('../app/lib/workspace-startup-orchestrator.ts', import.meta.url), 'utf8');

    expect(nativeStartup).toContain('subscribeComposerState(scheduleChatPresentation)');
    expect(nativeStartup).toContain('attributeFilter: [\'data-generating\']');

});

test('provider connection updates are wired to the settings owner by browser startup', () => {
    const nativeStartup = readFileSync(new URL('../app/lib/workspace-startup-orchestrator.ts', import.meta.url), 'utf8');
    const entry = readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');

    expect(nativeStartup).toContain('setOnlineStatus: (value: unknown) => publishOnlineStatus(value,');
    expect(entry).toContain('installUiContexts(refreshMainChatPresentation)');

});

test('chat recovery initializes independently of panel factories', () => {
    const native = readFileSync(new URL('../app/lib/chat/runtime/chat-recovery-coordinator.ts', import.meta.url), 'utf8');
    const contexts = readFileSync(new URL('../app/lib/workspace-ui-contexts.ts', import.meta.url), 'utf8');
    const startup = readFileSync(new URL('../app/lib/workspace-startup-orchestrator.ts', import.meta.url), 'utf8');

    expect(native).toContain('function installChatRecovery()');
    expect(native).not.toMatch(/workspace\.create(?:ChatRecoveryDrafts|IndexedDbDeleteAtomic|ConditionalHistoryDelete|PendingChatRecovery)/);
    expect(contexts).toContain('ports.installChatRecovery();');
    expect(startup).toContain('installChatRecovery, installOpenAIContext');

});

test('browser feature hydration initializes native controls with the installed drawer service', () => {
    const nativeStartup = readFileSync(new URL('../app/lib/workspace-startup-orchestrator.ts', import.meta.url), 'utf8');

    expect(nativeStartup).toContain('initRossMods({ ...drawerCommands, openWorkspaceShellPromptManager, openWorkspaceShellWorldInfo, drawerService: getInstalledWorkspaceDrawerService() })');
    expect(nativeStartup).toContain('createCharacterCompatibilityBindings({');
    const entry = readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');
    expect(entry).toContain('...getCharacterPreparationTasks(),');
    expect(entry).not.toContain('createWorkspacePreparationBindings');
    expect(nativeStartup).toContain('getCharacterPreparationCommands()');

});

test('message avatar preview binds in preparation and reads the shared motion duration live', () => {
    const nativeStartup = readFileSync(new URL('../app/lib/workspace-startup-orchestrator.ts', import.meta.url), 'utf8');

    const powerUser = readFileSync(new URL('../app/lib/settings/power-user.ts', import.meta.url), 'utf8');
    expect(nativeStartup).toContain('bindMessageAvatarPreview({ getCharacters: () => characters, getDuration: () => animation_duration })');

    expect(powerUser).toContain('setAnimationDuration(osReduced ? 0 : ANIMATION_DURATION_DEFAULT)');
});

test('unload stops the current streaming processor, not a processor captured at startup', () => {
    const first = { onStopStreaming: vi.fn() };
    const current = { onStopStreaming: vi.fn() };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
        setStreamingProcessor(first);
        setStreamingProcessor(current);
        stopStreamingOnWorkspaceUnload();
        setStreamingProcessor(null);
        stopStreamingOnWorkspaceUnload();
        expect(first.onStopStreaming).not.toHaveBeenCalled();
        expect(current.onStopStreaming).toHaveBeenCalledTimes(1);
    } finally {
        setStreamingProcessor(null);
        log.mockRestore();
    }
});

test('runtime startup awaits preparation and initialization before reveal completion', async () => {
    const calls = [];
    let finishPreparation;
    const preparation = new Promise(resolve => { finishPreparation = resolve; });
    const startup = startWorkspaceRuntime({
        prepare: () => { calls.push('prepare'); return preparation; },
        initialize: async workspace => { calls.push(`initialize:${workspace}`); },
        complete: async () => { calls.push('complete'); },
    });
    expect(calls).toEqual(['prepare']);
    finishPreparation('panels');
    await startup;
    expect(calls).toEqual(['prepare', 'initialize:panels', 'complete']);
});

test('failed initialization does not reveal the workspace', async () => {
    const calls = [];
    await expect(startWorkspaceRuntime({
        prepare: async () => 'panels',
        initialize: async () => { throw new Error('initialization failed'); },
        complete: async () => { calls.push('complete'); },
    })).rejects.toThrow('initialization failed');
    expect(calls).toEqual([]);
});
