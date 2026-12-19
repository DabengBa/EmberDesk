import { afterAll, beforeAll, expect, vi, test } from 'vitest';

let state;
let saveMemory;
let refreshMemory;

// Keep the command, event bus, memory service and reconciliation real; isolate
// the shell and generation/network dependencies not involved in this handoff.
vi.doMock('../app/lib/request-context.ts', () => ({ getRequestHeaders: () => ({}) }));
vi.doMock('../app/lib/generation/generation-shell-context.js', () => ({ requireGenerationShellContext: () => ({ state, saveChatConditional: saveMemory, scheduleMainChatMessageListPanelRefresh: refreshMemory }) }));
vi.doMock('../app/lib/generation/openai/openai.js', () => ({ buildChatCompletionRequest: vi.fn(), getChatCompletionModel: () => 'model' }));
vi.doMock('../app/lib/generation/shared-state.ts', () => ({ getFallbackOpenAIModel: () => null }));
vi.doMock('../public/scripts/utils.js', () => ({ uuidv4: () => 'new-id' }));
vi.doMock('../app/lib/constants.ts', () => ({ IGNORE_SYMBOL: 'ignore' }));
vi.doMock('../app/lib/i18n/runtime.ts', () => ({ translate: value => value }));

const { eventSource, event_types } = await import('../app/lib/events.ts');
const { initChatMemory } = await import('../app/lib/chat/memory/chat-memory-service.js');
const { partitionChatTurns, computeTurnHash } = await import('../app/lib/chat/memory/chat-memory-core.js');
const { createChatMessageCommands } = await import('../app/components/main-chat/chat-message-commands.js');

let previousLocalStorage;
let debug;
beforeAll(() => {
    previousLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
    debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    initChatMemory();
});
afterAll(() => {
    eventSource.events = {};
    debug.mockRestore();
    if (previousLocalStorage) Object.defineProperty(globalThis, 'localStorage', previousLocalStorage);
    else delete globalThis.localStorage;
});

function fixture(emit) {
    const chat = [
        { name: 'keep', is_user: true, mes: 'old turn', extra: { id: 'u' } },
        { name: 'keep', mes: 'old reply', extra: { id: 'a' } },
        { name: 'remove', is_user: true, mes: 'recent turn', extra: { id: 'v' } },
        { name: 'remove', mes: 'recent reply', extra: { id: 'b' } },
    ];
    const turn = partitionChatTurns(chat).turns[0];
    const hash = computeTurnHash(chat, turn);
    state = {
        chat, chat_metadata: { chat_memory: { summaries: [{ id: 'summary', turnKey: 'u', turnIndex: 0, firstIndex: 0, messageIds: turn.messageIds, contentHash: hash, text: 'old summary', status: 'active', stale: false }] } },
        characters: [{ chat: 'chat', avatar: 'avatar' }], this_chid: 0, main_api: 'openai',
        oai_settings: { chat_memory_enabled: true, chat_memory_keep_turns: 1 },
    };
    const snapshots = [];
    saveMemory = vi.fn(async guard => {
        expect(guard()).toBe(true);
        snapshots.push({ source: 'memory', chat: structuredClone(state.chat), metadata: structuredClone(state.chat_metadata) });
        return true;
    });
    refreshMemory = vi.fn();
    const commands = createChatMessageCommands({
        getChat: () => state.chat, getChatId: () => 'chat', isBlocked: () => false,
        getUiStates: () => new Map(), getEditingId: () => undefined,
        resetWindow: vi.fn(), refresh: vi.fn(), emit,
        save: async () => { snapshots.push({ source: 'command', chat: structuredClone(state.chat), metadata: structuredClone(state.chat_metadata) }); },
    });
    return { commands, snapshots };
}

test('matching-name deletion hands off to the real memory subscriber and persists the expanded summary', async () => {
    // Negative control: deleting identical messages without the notification
    // leaves the stored projection stale, despite the save having completed.
    const silent = fixture(async () => {});
    expect(await silent.commands.deleteMatching(message => message.name === 'remove')).toBe(2);
    expect(state.chat_metadata.chat_memory.summaries[0].status).toBe('active');
    expect(saveMemory).not.toHaveBeenCalled();

    const observed = [];
    const listener = count => observed.push(count);
    eventSource.on(event_types.MESSAGE_DELETED, listener);
    try {
        const live = fixture((event, id) => eventSource.emit(event_types[event], id));
        expect(await live.commands.deleteMatching(message => message.name === 'remove')).toBe(2);
        expect(state.chat.map(message => message.extra.id)).toEqual(['u', 'a']);
        expect(observed).toEqual([2]);
        expect(state.chat_metadata.chat_memory.summaries[0]).toMatchObject({ turnKey: 'u', status: 'expanded', stale: false });
        expect(live.snapshots.map(snapshot => snapshot.source)).toEqual(['command', 'memory']);
        expect(live.snapshots[0].metadata.chat_memory.summaries[0].status).toBe('active');
        expect(live.snapshots[1].metadata.chat_memory.summaries[0].status).toBe('expanded');
        expect(refreshMemory).toHaveBeenCalled();
    } finally {
        eventSource.removeListener(event_types.MESSAGE_DELETED, listener);
    }
});
