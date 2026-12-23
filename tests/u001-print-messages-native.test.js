import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-history.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const start = source.indexOf('export async function printMessages()');
const end = source.indexOf('\n}', start) + 2;
if (start < 0 || end <= start + 1) throw new Error('Failed to slice printMessages');
const code = source.slice(start, end).replace('export ', '');

test.each([true, false])('print projects chat and respects queued scroll restoration (%s)', async restore => {
    const state = { mainChatMessageUiState: new Map([[1, {}]]), reactMainChatProjectionCleared: true };
    const mount = vi.fn(), scroll = vi.fn();
    const env = {
        state,
        document: { getElementById: () => ({ hasAttribute: () => false }) },
        hasMainChatMessageListScrollRestore: () => restore,
        mountReactMainChatMessageListPanel: mount,
        scrollChatToBottom: scroll,
    };
    const print = new Function(...Object.keys(env), code + '; return printMessages;')(...Object.values(env));
    await print();
    expect(state.mainChatMessageUiState.size).toBe(0);
    expect(state.reactMainChatProjectionCleared).toBe(false);
    expect(mount).toHaveBeenCalledTimes(1);
    if (restore) expect(scroll).not.toHaveBeenCalled();
    else expect(scroll).toHaveBeenCalledWith({ waitForFrame: true });
});
