import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/messages/message-service-scroll.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const start = source.indexOf('export function scrollChatToBottom(');
const end = source.indexOf('let requestId', start);
const code = source.slice(start, end).replace('export ', '');

function createScroll(state, requestAnimationFrame, cancelAnimationFrame) {
    return new Function('state', 'requestAnimationFrame', 'cancelAnimationFrame', `let requestId = null; ${code}; return scrollChatToBottom;`)(state, requestAnimationFrame, cancelAnimationFrame);
}

test('scrolls a native chat root without a collection', () => {
    const root = { nodeType: 1, scrollHeight: 400, scrollTop: 2 };
    const scroll = createScroll({ chatElement: root }, vi.fn(), vi.fn());
    scroll();
    expect(root.scrollTop).toBe(400);
});

test('coalesces pending frames including request id zero and uses latest height', () => {
    const root = { scrollHeight: 100, scrollTop: 10 };
    const callbacks = new Map();
    let id = 0;
    const request = vi.fn(callback => { const current = id++; callbacks.set(current, callback); return current; });
    const cancel = vi.fn(current => callbacks.delete(current));
    const scroll = createScroll({ chatElement: root }, request, cancel);
    scroll({ waitForFrame: true });
    root.scrollHeight = 250;
    scroll({ waitForFrame: true });
    expect(cancel).toHaveBeenCalledWith(0);
    expect(root.scrollTop).toBe(10);
    callbacks.get(1)();
    expect(root.scrollTop).toBe(250);
    scroll();
    expect(cancel).toHaveBeenCalledTimes(1);
});
