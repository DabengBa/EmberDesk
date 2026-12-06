import { expect, test, jest } from '@jest/globals';
import { prepareWorkspaceRuntime } from '../app/lib/workspace-startup.ts';

test('preparation waits for panels before bindings and preserves chat observer behavior', async () => {
    const calls = [];
    const handlers = {};
    let resolvePanels;
    const panelLoad = new Promise(resolve => { resolvePanels = resolve; });
    const ports = {
        measure: async (name, task) => { calls.push(name); return task(); },
        initLocales: () => calls.push('locales'), loadPanels: () => panelLoad,
        commitPanels: workspace => calls.push(`panels:${workspace}`),
        bindCharacterCardDrop: () => calls.push('drop'), initCharacterSearch: () => calls.push('search'),
        bindMessageEditAutofit: () => calls.push('autofit'), initMessageActions: () => calls.push('actions'),
        bindCharacterControls: () => calls.push('controls'), bindAvatarPreview: () => calls.push('avatar'),
        bindChatActions: () => calls.push('chatActions'), bindHistoryDrop: () => calls.push('history'),
        on: (event, handler) => { calls.push(event); handlers[event] = handler; },
        events: { chatChanged: 'changed', chatRenamed: 'renamed', chatLoaded: 'loaded', messageReceived: 'received', moreMessagesLoaded: 'more', userMessageRendered: 'rendered' },
        currentAvatar: () => 'avatar-id', setDraft: (...args) => calls.push(['draft', ...args]),
        renameDraft: (...args) => calls.push(['rename', ...args]), syncSession: replace => calls.push(['session', replace]),
        syncChrome: () => calls.push('chrome'), mountChat: () => calls.push('mount'),
        registerBeforeUnload: handler => { calls.push('unload'); ports.unload = handler; },
        cancelTts: () => calls.push('cancel'), stopStreaming: () => calls.push('stop'),
    };
    const result = prepareWorkspaceRuntime(ports);
    await Promise.resolve();
    expect(calls).toEqual(['initLocales', 'locales']);
    resolvePanels('workspace');
    expect(await result).toBe('workspace');
    expect(calls).toEqual(['initLocales', 'locales', 'workspacePanels', 'panels:workspace', 'drop', 'search', 'autofit', 'actions', 'controls', 'avatar', 'chatActions', 'history', 'changed', 'renamed', 'loaded', 'received', 'more', 'rendered', 'unload']);
    calls.length = 0;
    handlers.changed('chat');
    handlers.renamed({ oldFileName: 'old', newFileName: 'new' });
    handlers.loaded(); handlers.received(); handlers.more(); handlers.rendered();
    ports.unload();
    expect(calls).toEqual([['draft', { avatarId: 'avatar-id', chatId: 'chat' }], ['session', false], 'chrome', 'mount', ['rename', 'old', 'new', null], ['session', true], 'chrome', 'mount', 'chrome', 'mount', 'chrome', 'mount', 'chrome', 'mount', 'cancel', 'stop']);
});
