import { expect, vi, test } from 'vitest';

vi.doMock('../public/scripts/notifications.js', () => ({ default: { info: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn(), clear: vi.fn() } }));

let release;
const state = { isChatSaving: true, DEFAULT_SAVE_EDIT_TIMEOUT: 1000, chat: [], chat_metadata: {}, characters: [{ chat: 'chat', name: 'character', avatar: 'a' }], this_chid: 0 };
const shell = { state, waitUntilCondition: () => new Promise(resolve => { release = resolve; }), cancelDebouncedChatSave: vi.fn(), saveTokenCache: vi.fn(), compressRequest: async request => request, unshallowCharacter: async () => {}, uuidv4: () => 'integrity', queueMainChatMessageListScrollRestore: () => {}, getChatResult: async () => {}, delay: () => new Promise(() => {}) };
vi.doMock('../public/scripts/events.js', () => ({ eventSource: { emit: vi.fn() }, event_types: {} }));
vi.doMock('../public/scripts/constants.js', () => ({ CHAT_TRUNCATION: {}, debounce_timeout: {} }));
vi.doMock('../public/scripts/request-context.js', () => ({ getRequestHeaders: () => ({}), fetchWithCsrfRecovery: undefined }));
vi.doMock('../public/scripts/character-lifecycle-service.js', () => ({ createOrEditCharacter: vi.fn(), acknowledgeLegacyCharacterWrite: vi.fn() }));
vi.doMock('../public/scripts/message-service.js', () => ({ ensureMessageMediaIsArray: vi.fn(), scrollChatToBottom: vi.fn(), updateMessageElement: vi.fn() }));
vi.doMock('../public/scripts/delete-character-preflight.js', () => ({ runDeleteCharacterClosePreflight: vi.fn() }));
vi.doMock('../public/scripts/chat-ops-shell-context.js', () => ({ getChatOpsShellContext: () => shell, requireChatOpsShellContext: () => shell }));
vi.doMock('../public/scripts/main-chat-greetings.js', () => ({ buildGreetingOptions: vi.fn(), canSwitchGreeting: vi.fn(), replaceGreeting: vi.fn() }));
vi.doMock('../public/scripts/main-chat-composer-service.js', () => ({ getComposerSnapshot: () => ({}), renameComposerDraftContext: vi.fn(), requestComposerFocus: vi.fn(), subscribeComposerState: () => () => {} }));
const { getChat, saveChatConditional, saveChatDebounced } = await import('../app/lib/chat/chat-ops-service.js');

test('checks session guard after waiting and before save reads the live chat', async () => {
    globalThis.fetch = vi.fn();
    shell.cancelDebouncedChatSave.mockClear();
    const original = state.chat;
    const task = saveChatConditional(() => state.chat === original);
    state.chat = [];
    state.isChatSaving = false;
    release();
    expect(await task).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(shell.cancelDebouncedChatSave).not.toHaveBeenCalled();
});

test('saves normally when the guarded session remains current', async () => {
    globalThis.fetch = vi.fn(async url => url.endsWith('/get')
        ? { ok: true, headers: new Headers({ 'X-Chat-Version': 'a'.repeat(32) }), json: async () => [{ chat_metadata: {} }] }
        : { ok: true, json: async () => ({ version: 'b'.repeat(32) }) });
    expect(await getChat()).toBe(true);
    fetch.mockClear();
    const original = state.chat;
    const task = saveChatConditional(() => state.chat === original);
    release();
    expect(await task).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
});

test.each(['before timeout', 'while waiting for save lock'])('a regenerate-style debounced save cannot save another chat for the same character %s', async phase => {
    vi.useFakeTimers();
    try {
        state.this_chid = 0;
        state.characters[0].chat = 'original';
        state.chat = [{ mes: 'original after tail removal' }];
        state.isChatSaving = true;
        globalThis.fetch = vi.fn(async () => ({ ok: true }));
        const chat = state.chat;
        const chatId = state.characters[0].chat;
        saveChatDebounced(() => state.this_chid === 0 && state.chat === chat && state.characters[0].chat === chatId);
        if (phase === 'while waiting for save lock') await vi.advanceTimersByTimeAsync(1000);
        state.characters[0].chat = 'different';
        state.chat = [{ mes: 'different chat' }];
        if (phase === 'before timeout') await vi.advanceTimersByTimeAsync(1000);
        if (release) release();
        await Promise.resolve();
        await Promise.resolve();
        expect(fetch).not.toHaveBeenCalled();
    } finally {
        vi.useRealTimers();
    }
});
