import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

test('help link descendants dispatch the selected help type and prevent navigation without jQuery', () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/messages/system-messages.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const functionStart = source.indexOf('export function sendSystemMessage(');
    const registration = source.slice(source.indexOf('\n}\n', functionStart) + 3);
    const listeners = [];
    const document = { addEventListener: (type, fn) => { if (type === 'click') listeners.push(fn); } };
    const send = vi.fn();
    const types = { FORMATTING: 'format', HOTKEYS: 'hotkeys', MACROS: 'macros', HELP: 'help' };
    new Function('document', '$', 'sendSystemMessage', 'system_message_types', registration)(
        document, () => { throw Error('help delegation must not depend on jQuery'); }, send, types,
    );
    const preventDefault = vi.fn();
    for (const value of ['2', ' HotKey ', 'macros', '1']) {
        const link = { getAttribute: () => value };
        const child = { closest: selector => selector.toLowerCase() === '[data-displayhelp]' ? link : null };
        for (const listener of listeners) listener({ target: child, preventDefault });
    }
    expect(send.mock.calls).toEqual([['format'], ['hotkeys'], ['macros'], ['help']]);
    expect(preventDefault).toHaveBeenCalledTimes(4);
});

test('system messages append to the imported live chat array', () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/messages/system-messages.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const functionStart = source.indexOf('export function sendSystemMessage(');
    const functionEnd = source.indexOf('\n}\n', functionStart) + 3;
    const functionSource = source.slice(functionStart, functionEnd).replace('export function', 'function');
    const liveChat = [];
    const genericChat = [];
    const getWorkspaceChat = vi.fn(() => genericChat);
    const message = { mes: 'system message' };
    const addOneMessage = vi.fn();
    const setSending = vi.fn();
    const sendSystemMessage = new Function(
        'chat', 'getWorkspaceChat', 'getSystemMessageByType', 'addOneMessage', 'setSending',
        `${functionSource}; return sendSystemMessage;`,
    )(liveChat, getWorkspaceChat, () => message, addOneMessage, setSending);

    sendSystemMessage('GENERIC', 'text');

    expect(liveChat).toEqual([message]);
    expect(genericChat).toEqual([]);
    expect(getWorkspaceChat).not.toHaveBeenCalled();
    expect(addOneMessage).toHaveBeenCalledWith(message);
    expect(setSending).toHaveBeenCalledWith(false);
});

test('system-message source reads chat from the live chat-state entry', () => {
    const source = readFileSync(new URL('../app/lib/chat/messages/system-messages.ts', import.meta.url), 'utf8');
    expect(source).toContain('import { chat } from \'../../../stores/chat-store.ts\';');
    expect(source).toContain('chat.push(newMessage)');
    expect(source).not.toMatch(/getWorkspaceChat\s*\(/);
});
