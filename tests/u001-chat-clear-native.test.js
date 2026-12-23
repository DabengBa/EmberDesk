import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

test('clearing a React-owned chat removes only zoomed character avatars without jQuery', async () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-session.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const start = source.indexOf('export async function clearChat(');
    const bodyStart = source.indexOf('beginChatTransition()', start);
    const end = source.indexOf('\n}', bodyStart) + 2;
    const clearSource = source.slice(start, end).replace('export ', '');
    const avatars = [{ remove: vi.fn() }, { remove: vi.fn() }];
    const document = { querySelectorAll: vi.fn(() => avatars) };
    const state = { extension_prompts: { a: 1 }, chat: [1], is_delete_mode: false };
    const mount = vi.fn();
    const names = ['document', 'state', 'beginChatTransition', 'checkpointChatTransition', 'cancelDebouncedChatSave', 'cancelDebouncedMetadataSave', 'closeMessageEditor', 'persistMainChatMessageListScrollSnapshotBeforeClear', 'isReactMainChatOwner', 'mountReactMainChatMessageListPanel', '$'];
    const noop = () => {};
    const values = [document, state, noop, async () => {}, noop, noop, noop, noop, () => true, mount, () => { throw Error('clear chat must not use jQuery for avatar cleanup'); }];
    const clear = new Function(...names, `let chatSessionVersion = 0; let chatClearInProgress = true; let activeChatLoadController = null; ${clearSource}; return clearChat;`)(...values);
    await clear({ clearData: true });
    expect(document.querySelectorAll).toHaveBeenCalledWith('.zoomed_avatar[forChar]');
    expect(avatars.every(avatar => avatar.remove.mock.calls.length === 1)).toBe(true);
    expect(state.chat).toEqual([]);
    expect(state.reactMainChatProjectionCleared).toBe(true);
    expect(mount).toHaveBeenCalledTimes(1);
});

test.each(['native root', 'existing collection'])('clear updates the React projection without mutating rows from %s', async (kind) => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-session.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const start = source.indexOf('export async function clearChat(');
    const bodyStart = source.indexOf('beginChatTransition()', start);
    const end = source.indexOf('\n}', bodyStart) + 2;
    const clearSource = source.slice(start, end).replace('export ', '');
    const message = { remove: vi.fn() };
    const loadMore = { remove: vi.fn() };
    const root = { children: [message, loadMore] };
    const state = { extension_prompts: {}, chat: [1], is_delete_mode: false,
        chatElement: kind === 'native root' ? root : Object.assign([root], { jquery: '3.5.1' }) };
    const document = { querySelectorAll: vi.fn(() => []) };
    const mount = vi.fn();
    const names = ['document', 'state', 'beginChatTransition', 'checkpointChatTransition', 'cancelDebouncedChatSave', 'cancelDebouncedMetadataSave', 'closeMessageEditor', 'persistMainChatMessageListScrollSnapshotBeforeClear', 'isReactMainChatOwner', 'mountReactMainChatMessageListPanel'];
    const noop = () => {};
    const values = [document, state, noop, async () => {}, noop, noop, noop, noop, () => false, mount];
    const clear = new Function(...names, `let chatSessionVersion = 0; let chatClearInProgress = true; let activeChatLoadController = null; ${clearSource}; return clearChat;`)(...values);
    await clear({ clearData: true });
    expect(message.remove).not.toHaveBeenCalled();
    expect(loadMore.remove).not.toHaveBeenCalled();
    expect(state.chat).toEqual([]);
    expect(state.reactMainChatProjectionCleared).toBe(true);
    expect(mount).toHaveBeenCalledTimes(1);
});
