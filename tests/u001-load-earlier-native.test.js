import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-history.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const start = source.indexOf('export async function loadEarlierChatMessages(');
const end = source.indexOf('export async function printMessages()', start);
if (start < 0 || end <= start) throw new Error('Failed to slice loadEarlierChatMessages');
const code = source.slice(start, end).replace('export ', '');

test.each([[['4', '5'], 2, 2], [['1'], 5, 0], [[], null, 1]])('load earlier expands the React window and emits the event', async (ids, count, expected) => {
    const state = { chat: [0, 1, 2, 3], mainChatVisibleStartIndices: new Map(), reactMainChatProjectionCleared: false };
    const publishChatEvent = vi.fn(async () => {});
    const mount = vi.fn();
    const env = { state, getMainChatReactVisibleWindow: vi.fn(() => ({ visibleMessageIds: ids })), getCurrentChatId: () => 'chat', CHAT_TRUNCATION: 3, publishChatEvent, mountReactMainChatMessageListPanel: mount };
    const load = new Function(...Object.keys(env), code + '; return loadEarlierChatMessages;')(...Object.values(env));
    await load(count);
    expect(state.mainChatVisibleStartIndices.get('chat')).toBe(expected);
    expect(publishChatEvent).toHaveBeenCalledWith('MORE_MESSAGES_LOADED');
    expect(mount).toHaveBeenCalledTimes(1);
});
