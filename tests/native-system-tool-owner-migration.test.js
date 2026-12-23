import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const systemSource = readFileSync(new URL('../app/lib/chat/messages/system-messages.ts', import.meta.url), 'utf8');
const toolSource = readFileSync(new URL('../app/lib/generation/tools/tool-calling.js', import.meta.url), 'utf8');

test('native modules import message, generation and chat-ops owners without the runtime command bridge', () => {
    expect(systemSource).toContain('import { addOneMessage } from \'./message-service.ts\';');
    expect(systemSource).toContain('import { setSending } from \'../../generation/shared-state-runtime.ts\';');
    expect(toolSource).toContain('import { addOneMessage, updateMessageBlock } from \'../../chat/messages/message-service.ts\';');
    expect(toolSource).toContain('import { saveChatConditional } from \'../../chat/chat-ops-service.js\';');
    expect(systemSource).not.toMatch(/requestAddOneMessage|requestSetSendButtonState/);
    expect(toolSource).not.toMatch(/requestAddOneMessage|requestSaveChatConditional/);
});

test('system messages use the message-service owner and preserve send-button state', () => {
    const strippedSystemSource = stripTypeScriptTypes(systemSource, { mode: 'strip' });
    const start = strippedSystemSource.indexOf('export function sendSystemMessage(');
    const end = strippedSystemSource.indexOf('\n}\n', start) + 3;
    const functionSource = strippedSystemSource.slice(start, end).replace('export function', 'function');
    const liveChat = [];
    const message = { mes: 'system message' };
    const addOneMessage = vi.fn();
    const setSending = vi.fn();
    const sendSystemMessage = new Function(
        'chat', 'getSystemMessageByType', 'addOneMessage', 'setSending',
        `${functionSource}; return sendSystemMessage;`,
    )(liveChat, () => message, addOneMessage, setSending);

    sendSystemMessage('GENERIC', 'text');

    expect(liveChat).toEqual([message]);
    expect(addOneMessage).toHaveBeenCalledWith(message);
    expect(setSending).toHaveBeenCalledWith(false);
});

test('tool cards add through the message-service owner and queue the live chat-ops save predicate', async () => {
    const start = toolSource.indexOf('    static async saveFunctionToolInvocations(');
    const end = toolSource.indexOf('\n    }\n', start) + 6;
    const methodSource = toolSource.slice(start, end)
        .replace('    static async ', 'async function ')
        .replace(/\n {8}/g, '\n    ')
        .replace(/\n {4}\}/g, '\n}')
        .replace('ToolManager.#pipelineCardDisplay(merged)', 'helpers.pipelineCardDisplay(merged)')
        .replace('ToolManager.#formatToolInvocationMessage(merged)', 'helpers.formatToolInvocationMessage(merged)')
        .replace(/ToolManager\./g, '');
    const liveChat = [];
    const addOneMessage = vi.fn();
    const saveChatConditional = vi.fn(async predicate => {
        if (!predicate || predicate()) return true;
    });
    const eventSource = { emit: vi.fn(async () => {}) };
    const eventTypes = { TOOL_CALLS_PERFORMED: 'performed', TOOL_CALLS_RENDERED: 'rendered' };
    const card = { mes: 'tool card', extra: {} };
    const saveFunctionToolInvocations = new Function(
        'chat', 'eventSource', 'event_types', 'addOneMessage', 'saveChatConditional',
        'getRegexedString', 'regex_placement', 'updateMessageBlock', 'card', 'createToolInvocationMessage',
        `const helpers = {
            pipelineCardDisplay: () => ({}),
            formatToolInvocationMessage: () => card.mes,
        };
        ${methodSource}; return saveFunctionToolInvocations;`,
    )(liveChat, eventSource, eventTypes, addOneMessage, saveChatConditional, value => value, {}, vi.fn(), card, () => card);
    const invocations = [{ name: 'outside', parameters: '{}', result: 'result' }];
    const ownsRun = vi.fn(() => true);

    await saveFunctionToolInvocations(invocations, { ownsRun });

    expect(liveChat).toEqual([card]);
    expect(addOneMessage).toHaveBeenCalledWith(card);
    expect(eventSource.emit.mock.calls.map(([type]) => type)).toEqual(['performed', 'rendered']);
    expect(saveChatConditional).toHaveBeenCalledTimes(1);
    const predicate = saveChatConditional.mock.calls[0][0];
    expect(typeof predicate).toBe('function');
    expect(predicate()).toBe(true);
    ownsRun.mockReturnValueOnce(false);
    expect(predicate()).toBe(false);
});
