import { expect, test } from '@jest/globals';
import { createUserMessageService } from '../app/lib/chat/user-message-service.js';
import { createChatPublicationAccessors } from '../app/lib/chat/index.js';

function fixture() {
    const chat = [];
    const calls = [];
    let revision = 1;
    const service = createUserMessageService({
        getChat: () => chat, getComposerSnapshot: () => ({ contextKey: 'chat', contextRevision: revision }),
        regexUserInput: text => `regex:${text}`, timestamp: () => 'time', substitute: text => text,
        uuid: () => 'id', removeMacros: text => text.replace('{{x}}', '').trim(),
        populateAttachment: async () => calls.push('attachment'), taint: () => calls.push('taint'),
        save: async isCurrent => { if (isCurrent()) calls.push('save'); },
        emitSent: async id => calls.push(['sent', id]), emitRendered: async id => calls.push(['rendered', id]),
        reload: async () => calls.push('reload'), addMessage: () => calls.push('add'),
    });
    return { chat, calls, service, switchContext: () => { revision++; } };
}

test.each([null, 0])('builds, saves and publishes a user message in order (insertAt=%s)', async insertAt => {
    const { chat, calls, service } = fixture();
    const message = await service.sendMessageAsUser('hello {{x}}', 'bias', insertAt, true, 'User');
    expect(message).toEqual({ name: 'User', is_user: true, is_system: false, send_date: 'time', mes: 'regex:hello', extra: { id: 'id', isSmallSys: true, bias: 'bias' } });
    expect(chat).toEqual([message]);
    expect(calls).toEqual(['attachment', 'taint', 'save', ['sent', 0], insertAt === null ? 'add' : 'reload', ['rendered', 0]]);
});

test('context change while construction is pending prevents mutation', async () => {
    const { chat, calls, service, switchContext } = fixture();

    // Message construction yields before attachment begins.
    const pending = service.sendMessageAsUser('hello', '', null, false, 'User');
    switchContext();
    await pending;
    expect(chat).toEqual([]);
    expect(calls).toEqual([]);
});

test('shell ports delegate to the chat owner publication service', async () => {
    const chat = [];
    const calls = [];
    const deps = {
        chat,
        getComposerSnapshot: () => ({ contextKey: 'chat', contextRevision: 1 }),
        regexUserInput: text => text,
        timestamp: () => 'time',
        substitute: text => text,
        uuid: () => 'id',
        removeMacros: text => text,
        getName1: () => 'default user',
        populateAttachment: async (message, isCurrent) => { if (isCurrent()) calls.push('file_form_input'); },
        taint: () => { deps.chat_metadata.tainted = true; },
        chat_metadata: {},
        save: async predicate => { if (predicate()) calls.push('save'); },
        eventSource: { emit: async name => calls.push(name) },
        emitSent: async id => calls.push('sent', id),
        emitRendered: async id => calls.push('rendered', id),
        reloadCurrentChat: async () => calls.push('reload'),
        addMessage: () => calls.push('add'),
    };
    const exports = createChatPublicationAccessors({
        ...deps,
        getChat: () => chat,
        reloadChat: async () => {},
        cancelDebouncedChatSave: () => {},
        refreshChat: async () => {},
        emptyChat: async () => {},
        resetChatState: () => {},
        restoreNeutralChat: () => {},
        getCharacters: async () => {},
        printMessages: async () => {},
        emitEvent: async () => {},
        getCurrentChatId: () => undefined,
        eventTypes: {},
        state: {},
    });
    expect((await exports.buildUserMessage('draft')).name).toBe('default user');
    const message = await exports.sendMessageAsUser('hello');
    expect(chat).toEqual([message]);
    expect(deps.chat_metadata.tainted).toBe(true);
    expect(calls).toEqual(['file_form_input', 'save', 'sent', 0, 'add', 'rendered', 0]);
});
