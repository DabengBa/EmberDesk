import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

test('attachment selection shows names and total size, then resets when the chat changes', async () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/runtime/chat-attachments.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const fn = source.slice(source.indexOf('async function onFileAttach('), source.indexOf('\nexport async function deleteMessageFile'));
    const field = () => ({ textContent: '', setAttribute: vi.fn() });
    const name = field();
    const size = field();
    const form = { querySelector: selector => selector === '.file_name' ? name : size, classList: { remove: vi.fn() }, reset: vi.fn() };
    const once = vi.fn();
    const env = {
        document: { getElementById: () => form }, validateFile: async () => true,
        humanFileSize: n => `${n} bytes`, getCurrentChatId: () => 'chat',
        eventSource: { once }, event_types: { CHAT_CHANGED: 'chat-changed' },
        t: (strings, ...values) => strings.reduce((s, part, i) => s + part + (values[i] ?? ''), ''),
        $: () => { throw Error('attachment form must not depend on jQuery'); },
    };
    const attach = new Function(...Object.keys(env), `${fn}; return onFileAttach;`)(...Object.values(env));
    await attach([{ name: 'a.txt', size: 3 }, { name: 'b.txt', size: 4 }]);
    expect(name.textContent).toBe('2 files selected');
    expect(name.setAttribute).toHaveBeenCalledWith('title', 'a.txt\nb.txt');
    expect(size.textContent).toBe('7 bytes');
    expect(size.setAttribute).toHaveBeenCalledWith('title', '7');
    expect(form.classList.remove).toHaveBeenCalledWith('displayNone');
    expect(once).toHaveBeenCalledWith('chat-changed', expect.any(Function));
    once.mock.calls[0][1]();
    expect(form.reset).toHaveBeenCalledTimes(1);
});
