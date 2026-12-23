import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/messages/message-service.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const code = source.slice(source.indexOf('export function updateMessageBlock('), source.indexOf('export function addCopyToCodeBlocks(')).replace('export ', '');

test.each([true, false])('message block refresh updates the model and schedules React with rerenderMessage=%s', rerenderMessage => {
    const state = { chat: [{}], get chatElement() { throw Error('React owns the list'); } };
    const mount = vi.fn();
    const update = new Function('state', 'mountReactMainChatMessageListPanel', `${code}; return updateMessageBlock;`)(state, mount);
    const message = { mes: 'original', name: 'A', extra: { display_text: 'display', reasoning: 'thinking', media: [{ type: 'image', url: '/files/image.png' }] } };
    update(0, message, { rerenderMessage });
    expect(state.chat[0]).toBe(message);
    expect(state.chat[0].extra).toEqual(message.extra);
    expect(mount).toHaveBeenCalledTimes(1);
    update(0, message, { rerenderMessage });
    expect(mount).toHaveBeenCalledTimes(2);
});
