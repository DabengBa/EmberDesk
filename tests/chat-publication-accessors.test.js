import { expect, jest, test } from '@jest/globals';
import { createChatPublicationAccessors } from '../app/lib/chat/index.js';

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

function makeOwner({ reload = async () => {} } = {}) {
    const chat = [];
    const calls = [];
    const clearChat = jest.fn(async () => { calls.push('clear'); });
    const getChat = jest.fn(() => chat);
    const reloadChat = jest.fn(async () => { calls.push('reload-chat'); return true; });
    let timeout = 11;
    const owner = createChatPublicationAccessors({
        getChat, reloadChat,
        preserveNeutralChat: () => calls.push('preserve'),
        clearChat,
        resetChatState: () => calls.push('reset'),
        restoreNeutralChat: () => calls.push('restore'),
        getCharacters: async () => { calls.push('characters'); },
        printMessages: async () => { calls.push('print'); },
        emitEvent: async () => { calls.push('event'); },
        getCurrentChatId: () => 'chat-id',
        eventTypes: { CHAT_CHANGED: 'changed' },
        state: { this_chid: 0 },
        getChatSaveTimeout: () => timeout,
        setChatSaveTimeout: value => { timeout = value; calls.push(['save-timeout', value]); },
        clearTimeout: value => calls.push('clear-timeout', value),
        getName1: () => 'default user',
        getComposerSnapshot: () => ({ contextKey: 'chat', contextRevision: 1 }),
        regexUserInput: text => `regex:${text}`,
        timestamp: () => 'time',
        substitute: text => text,
        uuid: () => 'id',
        removeMacros: text => text,
        populateAttachment: async () => { calls.push('attachment'); },
        taint: () => { calls.push('taint'); },
        save: async isCurrent => { if (isCurrent()) calls.push('save'); },
        emitSent: async id => { calls.push(['sent', id]); },
        emitRendered: async id => { calls.push(['rendered', id]); },
        addMessage: () => { calls.push('add'); },
        cancelDebouncedChatSave: () => calls.push('cancel-chat-save'),
        cancelDebouncedMetadataSave: () => calls.push('cancel-metadata-save'),
        refreshChat: reload,
    });
    return { chat, calls, clearChat, getChat, owner };
}

test('chat owner owns guarded reload and supplies one user publication service', async () => {
    const { chat, calls, clearChat, owner } = makeOwner();

    const message = await owner.sendMessageAsUser('hello', '', null, false, 'User');
    expect(message).toEqual({
        name: 'User',
        is_user: true,
        is_system: false,
        send_date: 'time',
        mes: 'regex:hello',
        extra: { id: 'id', isSmallSys: false },
    });
    await owner.reloadCurrentChat();
    expect(calls).toEqual([
        'attachment', 'taint', 'save', ['sent', 0], 'add', ['rendered', 0],
        'preserve', 'clear', 'reload-chat',
    ]);
    expect(clearChat).toHaveBeenCalledWith({ clearData: true });
    expect((await owner.buildUserMessage('draft')).name).toBe('default user');
    expect(chat).toEqual([message]);
});

test('chat owner drops concurrent reload requests instead of mutating parallel state', async () => {
    const gate = deferred();
    const clearChat = jest.fn(async () => { await gate.promise; });
    const calls = [];
    const owner = createChatPublicationAccessors({
        getChat: () => [],
        reloadChat: async () => {},
        preserveNeutralChat: () => {},
        clearChat,
        resetChatState: () => {},
        restoreNeutralChat: () => {},
        getCharacters: async () => {},
        printMessages: async () => {},
        emitEvent: async () => {},
        getCurrentChatId: () => 'id',
        eventTypes: {},
        state: { this_chid: 0 },
        getComposerSnapshot: () => ({ contextKey: 'chat', contextRevision: 1 }),
        regexUserInput: text => text,
        timestamp: () => 'time',
        substitute: text => text,
        uuid: () => 'id',
        removeMacros: text => text,
        populateAttachment: async () => {},
        taint: () => {},
        save: async () => {},
        emitSent: async () => { calls.push('sent'); },
        emitRendered: async () => {},
        addMessage: () => {},
        cancelDebouncedChatSave: () => {},
        refreshChat: async () => {},
    });

    const first = owner.reloadCurrentChat();
    await Promise.resolve();
    const second = owner.reloadCurrentChat();
    gate.resolve();
    await Promise.all([first, second]);

    expect(clearChat).toHaveBeenCalledTimes(1);
});

test('chat owner serializes external refresh and cancels both debounced saves', async () => {
    const gate = deferred();
    const refreshChat = jest.fn(async () => { await gate.promise; return true; });
    const { calls, owner } = makeOwner({ reload: refreshChat });

    const first = owner.refreshAfterCharacterTextReplace();
    await Promise.resolve();
    const second = await owner.refreshAfterCharacterTextReplace();
    gate.resolve();
    await first;

    expect(second).toBe(false);
    expect(refreshChat).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['clear-timeout', 11, ['save-timeout', null], 'cancel-metadata-save']);
});

test('chat owner owns cancellation of the debounced chat save', () => {
    const { calls, owner } = makeOwner();
    owner.cancelDebouncedChatSave();
    expect(calls).toEqual(['clear-timeout', 11, ['save-timeout', null]]);
});
