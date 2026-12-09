import { expect, jest, test } from '@jest/globals';
import { createUserMessageService, publishQuietToLoud } from '../app/lib/chat/index.js';

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

function userFixture({ save = async () => {}, recordSave = true } = {}) {
    const chat = [];
    const calls = [];
    let revision = 1;
    const service = createUserMessageService({
        getChat: () => chat,
        getComposerSnapshot: () => ({ contextKey: 'chat', contextRevision: revision }),
        regexUserInput: text => `regex:${text}`,
        timestamp: () => 'time',
        substitute: text => text,
        uuid: () => 'id',
        removeMacros: text => text.replace('{{x}}', '').trim(),
        populateAttachment: async () => { calls.push('attachment'); },
        taint: () => { calls.push('taint'); },
        save: async isCurrent => { if (recordSave && isCurrent()) calls.push('save'); await save(isCurrent); },
        emitSent: async id => { calls.push(['sent', id]); },
        emitRendered: async id => { calls.push(['rendered', id]); },
        reload: async () => { calls.push('reload'); },
        addMessage: () => { calls.push('add'); },
    });
    return {
        chat,
        calls,
        service,
        switchContext: () => { revision++; },
    };
}

test('chat owner builds and publishes a user message through the supplied save port only', async () => {
    const { chat, calls, service } = userFixture();
    const message = await service.sendMessageAsUser('hello {{x}}', 'bias', null, true, 'User');

    expect(message).toEqual({
        name: 'User',
        is_user: true,
        is_system: false,
        send_date: 'time',
        mes: 'regex:hello',
        extra: { id: 'id', isSmallSys: true, bias: 'bias' },
    });
    expect(chat).toEqual([message]);
    expect(calls).toEqual(['attachment', 'taint', 'save', ['sent', 0], 'add', ['rendered', 0]]);
});

test('chat owner cancels a queued user save when the composer context changes', async () => {
    const wait = deferred();
    let predicate;
    const { calls, service, switchContext } = userFixture({
        recordSave: false,
        save: async isCurrent => { predicate = isCurrent; await wait.promise; },
    });

    const pending = service.sendMessageAsUser('hello', '', null, false, 'User');
    await new Promise(resolve => setImmediate(resolve));
    switchContext();
    wait.resolve();
    await pending;

    expect(predicate()).toBe(false);
    expect(calls).not.toContain('save');
    expect(calls).not.toContainEqual(['rendered', 0]);
});

test('chat owner publishes quiet-to-loud output in order with one supplied save', async () => {
    const chat = [];
    let current = chat;
    let owned = true;
    let savedWith;
    const render = jest.fn();
    const createMessage = jest.fn(text => ({ mes: text }));
    const markTainted = jest.fn();
    const emitSent = jest.fn(async () => {});
    const emitRendered = jest.fn(async () => {});

    await publishQuietToLoud({
        reply: 'answer',
        ownsRun: () => owned,
        getChat: () => current,
        transform: async text => text,
        createMessage,
        markTainted,
        emitSent,
        render,
        emitRendered,
        save: async isCurrent => { savedWith = isCurrent; },
    });

    expect(chat).toEqual([{ mes: 'answer' }]);
    expect(createMessage).toHaveBeenCalledWith('answer');
    expect(markTainted).toHaveBeenCalledTimes(1);
    expect(emitSent).toHaveBeenCalledWith(0);
    expect(render).toHaveBeenCalledWith(chat[0]);
    expect(emitRendered).toHaveBeenCalledWith(0);
    expect(savedWith()).toBe(true);
});

test('chat owner never publishes quiet output into a chat switched during transform', async () => {
    const chat = [];
    let current = chat;
    const wait = deferred();
    const markTainted = jest.fn();
    const emitSent = jest.fn(async () => {});
    const render = jest.fn();
    const save = jest.fn(async () => {});

    const pending = publishQuietToLoud({
        reply: 'answer',
        ownsRun: () => true,
        getChat: () => current,
        transform: () => wait.promise,
        createMessage: text => ({ mes: text }),
        markTainted,
        emitSent,
        render,
        emitRendered: async () => {},
        save,
    });
    current = [];
    wait.resolve('answer');
    await pending;

    expect(chat).toEqual([]);
    expect(markTainted).not.toHaveBeenCalled();
    expect(emitSent).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
});

test('chat owner gives queued quiet save a live ownership predicate', async () => {
    const chat = [];
    let owned = true;
    const wait = deferred();
    let predicate;

    const pending = publishQuietToLoud({
        reply: 'answer',
        ownsRun: () => owned,
        getChat: () => chat,
        transform: async text => text,
        createMessage: text => ({ mes: text }),
        markTainted: () => {},
        emitSent: async () => {},
        render: () => {},
        emitRendered: async () => {},
        save: async isCurrent => { predicate = isCurrent; await wait.promise; },
    });
    await new Promise(resolve => setImmediate(resolve));
    owned = false;
    wait.resolve();
    await pending;

    expect(predicate()).toBe(false);
    expect(chat).toEqual([{ mes: 'answer' }]);
});
