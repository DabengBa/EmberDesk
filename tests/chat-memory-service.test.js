import { beforeEach, expect, vi, test } from 'vitest';

let state;
let save;
let handlers;
let refresh;
vi.doMock('../app/lib/events.ts', () => ({ eventSource: { on: (event, handler) => { handlers[event] = handler; } }, event_types: { CHAT_CHANGED: 'changed', CHAT_LOADED: 'loaded', GENERATION_STARTED: 'start', GENERATION_ENDED: 'end', GENERATION_STOPPED: 'stop', MESSAGE_DELETED: 'deleted', MESSAGE_EDITED: 'edited', MESSAGE_UPDATED: 'updated', ONLINE_STATUS_CHANGED: 'online_status_changed' } }));
vi.doMock('../app/lib/request-context.ts', () => ({ getRequestHeaders: () => ({}) }));
vi.doMock('../app/lib/generation/generation-shell-context.js', () => ({ requireGenerationShellContext: () => ({ state, saveChatConditional: save, scheduleMainChatMessageListPanelRefresh: refresh }) }));
vi.doMock('../app/lib/constants.ts', () => ({ IGNORE_SYMBOL: 'ignore' }));
vi.doMock('../app/lib/i18n/runtime.ts', () => ({ translate: value => value }));
const service = await import('../app/lib/chat/memory/chat-memory-service.ts');
const core = await import('../app/lib/chat/memory/chat-memory-core.ts');

beforeEach(() => {
    handlers = {};
    save = vi.fn(async () => true);
    refresh = vi.fn();
    state = { chat: [{ is_user: true, mes: 'secret source', extra: { id: 'u' } }, { mes: 'reply', extra: { id: 'a' } }, { is_user: true, mes: 'next', extra: { id: 'v' } }, { mes: 'reply', extra: { id: 'b' } }], chat_metadata: {}, characters: [{ chat: 'chat', avatar: 'avatar' }], this_chid: 0, main_api: 'openai', oai_settings: { chat_memory_enabled: true, chat_memory_keep_turns: 1 } };
    service.initChatMemory();
    handlers.changed();
});

test('manual and automatic summaries send only session and turn identity to the summary command', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: ' summary ' }) }));
    const turn = core.partitionChatTurns(state.chat).turns[0];
    const command = { avatar_url: 'avatar', file_name: 'chat', turnKey: turn.key, messageIds: turn.messageIds,
        contentHash: core.computeTurnHash(state.chat, turn), locale: 'zh-cn' };
    expect(await service.regenerateChatMemoryTurn('u')).toEqual({ ok: true });
    expect(service.getChatMemoryView().summaries[0].text).toBe('summary');
    state.chat[0].mes = 'edited source';
    service.scheduleMemoryMaintenance();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [index, [url, request]] of fetch.mock.calls.entries()) {
        expect(url).toBe('/api/chats/memory/summarize');
        expect(JSON.parse(request.body)).toEqual({ ...command, ...(index ? { contentHash: core.computeTurnHash(state.chat, turn) } : {}) });
        expect(request.signal).toBeInstanceOf(AbortSignal);
    }
});

test('a turn not yet persisted uses the guarded chat save before retrying its command', async () => {
    globalThis.fetch = vi.fn()
        .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: 'stale_summary_turn' }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ text: 'summary' }) });
    expect(await service.regenerateChatMemoryTurn('u')).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][1].body).toBe(fetch.mock.calls[0][1].body);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.invocationCallOrder[0]).toBeLessThan(fetch.mock.invocationCallOrder[1]);
});

test('view, local settings, subscriptions and persistence failures', async () => {
    const listener = vi.fn();
    const unsubscribe = service.subscribeChatMemory(listener);
    expect(service.getChatMemoryView()).toMatchObject({ settings: { enabled: true }, globalSettings: { enabled: true }, turns: [{ key: 'u', eligible: true }, { key: 'v', eligible: false }] });
    expect(await service.updateChatMemorySettings({ enabled: false, keepTurns: 2 })).toEqual({ ok: true });
    expect(state.chat_metadata.chat_memory).toMatchObject({ disabled: true, keepTurns: 2 });
    expect(listener).toHaveBeenCalled();
    expect(await service.updateChatMemorySettings({ enabled: null })).toEqual({ ok: true });
    expect(state.chat_metadata.chat_memory).not.toHaveProperty('disabled');
    save.mockResolvedValue(false);
    expect(await service.setChatMemoryPinned('u', true)).toEqual({ ok: false, error: expect.any(String) });
    unsubscribe();
});

test('single turn regeneration discards a response after source or session changes', async () => {
    let resolve;
    globalThis.fetch = vi.fn(() => new Promise(done => { resolve = done; }));
    const operation = service.regenerateChatMemoryTurn('u');
    await new Promise(done => setTimeout(done, 0));
    state.chat[0].mes = 'edited';
    resolve({ ok: true, json: async () => ({ text: 'summary' }) });
    expect((await operation).ok).toBe(false);
    expect(service.getChatMemoryView().summaries.some(item => item.text === 'summary')).toBe(false);
    expect(JSON.stringify(state.chat_metadata)).not.toContain('secret source');
});

test('view exposes explicit overrides and projects safe history fields', async () => {
    state.chat_metadata.chat_memory = { disabled: false, keepTurns: 2, history: [{ at: 1, action: 'pin', turnKey: 'u', status: 'success', error: 'secret source', sourceText: 'secret source' }] };
    expect(service.getChatMemoryView().overrides).toEqual({ enabled: true, keepTurns: 2 });
    expect(JSON.stringify(service.getChatMemoryView().history)).not.toContain('secret source');
    await service.updateChatMemorySettings({ enabled: null });
    expect(service.getChatMemoryView().overrides).toEqual({ keepTurns: 2 });
    expect(save.mock.calls.length).toBe(1);
    expect(state.chat_metadata.chat_memory.history.at(-1)).toMatchObject({ action: 'settings', status: 'success' });
});

test('manual work waits for foreground and shares the automatic queue', async () => {
    const pending = [];
    globalThis.fetch = vi.fn(() => new Promise(resolve => pending.push(resolve)));
    state.is_send_press = true;
    state.oai_settings.chat_memory_keep_turns = 1;
    state.chat.push({ is_user: true, mes: 'third', extra: { id: 'w' } }, { mes: 'reply', extra: { id: 'c' } });
    service.scheduleMemoryMaintenance();
    const action = service.regenerateChatMemoryTurn('v');
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(fetch).toHaveBeenCalledTimes(0);
    state.is_send_press = false;
    handlers.end();
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(fetch).toHaveBeenCalledTimes(1);
    pending.shift()({ ok: true, json: async () => ({ text: 'first' }) });
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(fetch).toHaveBeenCalledTimes(2);
    pending.shift()({ ok: true, json: async () => ({ text: 'second' }) });
    expect(await action).toEqual({ ok: true });
});

test('same-name reopen discards asynchronous failure without changing new session', async () => {
    let reject;
    globalThis.fetch = vi.fn(() => new Promise((_, fail) => { reject = fail; }));
    const action = service.regenerateChatMemoryTurn('u');
    await new Promise(resolve => setTimeout(resolve, 0));
    handlers.changed();
    state.chat = structuredClone(state.chat);
    state.chat_metadata = {};
    reject(new Error('secret source'));
    expect((await action).ok).toBe(false);
    expect(state.chat_metadata).toEqual({});
});
test('save receives bounded safe history and failure never leaves a success record', async () => {
    let persisted;
    save.mockImplementation(async () => { persisted = structuredClone(state.chat_metadata); return true; });
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: 'summary' }) }));
    expect(await service.regenerateChatMemoryTurn('u')).toEqual({ ok: true });
    expect(persisted.chat_memory.history.at(-1)).toMatchObject({ action: 'regenerate', turnKey: 'u', status: 'success' });
    save.mockResolvedValue(false);
    expect((await service.updateChatMemorySettings({ keepTurns: 3 })).ok).toBe(false);
    const history = service.getChatMemoryView().history;
    expect(history.at(-1)).toMatchObject({ action: 'regenerate', status: 'success' });
    expect(history.some(item => item.action === 'settings' && item.status === 'success')).toBe(false);
});

test('manual actions require enabled, eligible turns and retry requires failed status', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: 'summary' }) }));
    expect((await service.regenerateChatMemoryTurn('v')).ok).toBe(false);
    expect((await service.retryChatMemoryTurn('u')).ok).toBe(false);
    state.chat[0].extra.pinned = true;
    expect((await service.regenerateChatMemoryTurn('u')).ok).toBe(false);
    state.chat[0].extra.pinned = false;
    state.chat_metadata.chat_memory = { disabled: true };
    expect((await service.regenerateChatMemoryTurn('u')).ok).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
});

test('eligibility is checked again after the request', async () => {
    let resolve;
    globalThis.fetch = vi.fn(() => new Promise(done => { resolve = done; }));
    const task = service.regenerateChatMemoryTurn('u');
    await new Promise(done => setTimeout(done, 0));
    state.chat[0].extra.pinned = true;
    resolve({ ok: true, json: async () => ({ text: 'summary' }) });
    expect((await task).ok).toBe(false);
    expect(save).not.toHaveBeenCalled();
});

test('retry accepts a failed eligible turn', async () => {
    const turn = core.partitionChatTurns(state.chat).turns[0];
    const hash = core.computeTurnHash(state.chat, turn);
    state.chat_metadata.chat_memory = { summaries: [{ turnKey: 'u', messageIds: turn.messageIds, contentHash: hash, lastAttemptHash: hash, status: 'failed', text: '', retries: 3 }] };
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: 'summary' }) }));
    expect(await service.retryChatMemoryTurn('u')).toEqual({ ok: true });
    expect(service.getChatMemoryView().summaries[0]).toMatchObject({ status: 'active', text: 'summary' });
});

test('pending settings save wins over an in-flight summary even when summary response arrives first', async () => {
    let resolveFetch, resolveSave;
    globalThis.fetch = vi.fn(() => new Promise(done => { resolveFetch = done; }));
    save.mockImplementation(() => new Promise(done => { resolveSave = done; }));
    const summary = service.regenerateChatMemoryTurn('u');
    await new Promise(done => setTimeout(done, 0));
    const setting = service.updateChatMemorySettings({ enabled: false });
    await new Promise(done => setTimeout(done, 0));
    resolveFetch({ ok: true, json: async () => ({ text: 'summary' }) });
    resolveSave(true);
    expect(await setting).toEqual({ ok: true });
    expect((await summary).ok).toBe(false);
    expect(service.getChatMemoryView().summaries).toEqual([]);
});
test('failed save restores settings, pins and summary without fake failure history', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: 'summary' }) }));
    save.mockResolvedValue(false);
    expect((await service.updateChatMemorySettings({ keepTurns: 3 })).ok).toBe(false);
    expect(service.getChatMemoryView().overrides).toEqual({});
    expect((await service.setChatMemoryPinned('u', true)).ok).toBe(false);
    expect(state.chat[0].extra.pinned).toBeUndefined();
    expect((await service.regenerateChatMemoryTurn('u')).ok).toBe(false);
    expect(service.getChatMemoryView().summaries).toEqual([]);
    expect(service.getChatMemoryView().history).toEqual([]);
});

test('pinning during a summary prevents its result from being saved', async () => {
    let resolve;
    globalThis.fetch = vi.fn(() => new Promise(done => { resolve = done; }));
    const action = service.regenerateChatMemoryTurn('u');
    await new Promise(done => setTimeout(done, 0));
    expect(await service.setChatMemoryPinned('u', true)).toEqual({ ok: true });
    resolve({ ok: true, json: async () => ({ text: 'summary' }) });
    expect((await action).ok).toBe(false);
    expect(service.getChatMemoryView().summaries).toEqual([]);
    expect(save).toHaveBeenCalledTimes(1);
});

test('memory saves provide a session guard and refresh on successful changes', async () => {
    save.mockImplementation(async guard => {
        expect(typeof guard).toBe('function');
        expect(guard()).toBe(true);
        return true;
    });
    expect(await service.updateChatMemorySettings({ keepTurns: 2 })).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalled();
    refresh.mockClear();
    expect(await service.setChatMemoryPinned('u', true)).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalled();
});

test('automatic jobs queued before disabling memory do not send source text', async () => {
    globalThis.fetch = vi.fn();
    state.is_send_press = true;
    service.scheduleMemoryMaintenance();
    await service.updateChatMemorySettings({ enabled: false });
    state.is_send_press = false;
    handlers.end();
    await new Promise(done => setTimeout(done, 10));
    expect(fetch).not.toHaveBeenCalled();
});

test('automatic jobs skip turns pinned while queued', async () => {
    globalThis.fetch = vi.fn();
    state.is_send_press = true;
    service.scheduleMemoryMaintenance();
    state.chat[0].extra.pinned = true;
    state.is_send_press = false;
    handlers.end();
    await new Promise(done => setTimeout(done, 10));
    expect(fetch).not.toHaveBeenCalled();
});

test('automatic maintenance stops remaining jobs when a memory save fails', async () => {
    state.chat.push({ is_user: true, mes: 'third', extra: { id: 'w' } }, { mes: 'reply', extra: { id: 'c' } });
    save.mockResolvedValue(false);
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 503 }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
        service.scheduleMemoryMaintenance();
        await new Promise(done => setTimeout(done, 50));
        expect(fetch).toHaveBeenCalledTimes(1);
        save.mockResolvedValue(true);
        service.scheduleMemoryMaintenance();
        await new Promise(done => setTimeout(done, 50));
        expect(fetch).toHaveBeenCalledTimes(3);
    } finally {
        log.mockRestore();
        handlers.changed();
    }
});

test('automatic maintenance also stops if saving a successful summary fails', async () => {
    state.chat.push({ is_user: true, mes: 'third', extra: { id: 'w' } }, { mes: 'reply', extra: { id: 'c' } });
    save.mockResolvedValue(false);
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: 'summary' }) }));
    try {
        service.scheduleMemoryMaintenance();
        await new Promise(done => setTimeout(done, 50));
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(service.getChatMemoryView().summaries.every(item => item.status !== 'active' && item.text !== 'summary')).toBe(true);
    } finally {
        handlers.changed();
    }
});

test('maintenance save guard rejects same-name session reopen', async () => {
    state.is_send_press = false;
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: 'old summary' }) }));
    service.scheduleMemoryMaintenance();
    const guard = save.mock.calls[0][0];
    expect(guard()).toBe(true);
    handlers.changed();
    expect(guard()).toBe(false);
    await new Promise(done => setTimeout(done, 0));
});
test('same-name reopen discards asynchronous success', async () => {
    let resolve;
    globalThis.fetch = vi.fn(() => new Promise(done => { resolve = done; }));
    const action = service.regenerateChatMemoryTurn('u');
    await new Promise(done => setTimeout(done, 0));
    handlers.changed();
    state.chat = structuredClone(state.chat);
    state.chat_metadata = {};
    resolve({ ok: true, json: async () => ({ text: 'old summary' }) });
    expect((await action).ok).toBe(false);
    expect(state.chat_metadata).toEqual({});
    expect(save).not.toHaveBeenCalled();
});

test('automatic maintenance pauses while API is disconnected and resumes when connection returns', async () => {
    state.online_status = 'no_connection';
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ text: 'summary' }) }));
    service.scheduleMemoryMaintenance();
    await new Promise(done => setTimeout(done, 20));
    expect(fetch).not.toHaveBeenCalled();

    state.online_status = 'gpt-4o';
    handlers.online_status_changed();
    await new Promise(done => setTimeout(done, 20));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(service.getChatMemoryView().summaries[0].text).toBe('summary');
});

test('automatic maintenance stops without burning retries on 422 invalid_summary_connection', async () => {
    state.online_status = 'gpt-4o';
    state.chat.push({ is_user: true, mes: 'third', extra: { id: 'w' } }, { mes: 'reply', extra: { id: 'c' } });
    globalThis.fetch = vi.fn(async () => ({
        ok: false,
        status: 422,
        json: async () => ({ error: 'invalid_summary_connection' }),
    }));
    service.scheduleMemoryMaintenance();
    await new Promise(done => setTimeout(done, 30));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(service.getChatMemoryView().summaries.every(item => item.status !== 'failed')).toBe(true);
});
