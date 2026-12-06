import { expect, jest, test } from '@jest/globals';
import { createMessageEditDeleteCommands } from '../app/lib/chat/message-edit-delete.js';

const placement = { USER_INPUT: 'user', SLASH_COMMAND: 'slash', AI_OUTPUT: 'assistant' };

function createHarness(message, metadata = {}) {
    let chat = { 0: message };
    let currentMetadata = metadata;
    const regexEdit = jest.fn((text, target, options) => `[${target}:${options?.characterOverride ?? 'none'}:${options?.isEdit}]${text}`);
    const substitute = jest.fn(text => text.replaceAll('{{name}}', 'Ada'));
    const extractMessageBias = jest.fn(() => '');
    const removeMacros = jest.fn(text => text.replaceAll('{{drop}}', ''));
    const commands = createMessageEditDeleteCommands({
        getChat: () => chat,
        getMetadata: () => currentMetadata,
        regexPlacement: placement,
        regexEdit,
        extractMessageBias,
        substitute,
        removeMacros,
        closeMessageEditor: jest.fn(),
        isGenerating: () => false,
        getBulkDeleteController: () => ({ open: jest.fn() }),
        translate: strings => strings[0],
    });
    return {
        commands,
        extractMessageBias,
        regexEdit,
        substitute,
        removeMacros,
        setChat: value => { chat = value; },
        setMetadata: value => { currentMetadata = value; },
    };
}

test('applies contextual regex and bias macros while preserving chat-owned message identity', () => {
    const message = { mes: 'old', name: 'Narrator', extra: { type: 'narrator' } };
    const metadata = {};
    const harness = createHarness(message, metadata);
    harness.extractMessageBias.mockReturnValue(' Restrained voice');
    const result = harness.commands.applyMessageEditText(0, ' {{bias "Restrained voice"}} {{name}} {{drop}} ');

    expect(result).toEqual({ text: '[slash:none:true] {{bias "Restrained voice"}} Ada ', mes: message, bias: ' Restrained voice' });
    expect(harness.extractMessageBias).toHaveBeenCalledWith('[slash:none:true] {{bias "Restrained voice"}} {{name}} {{drop}}');
    expect(harness.regexEdit).toHaveBeenCalledWith(
        ' {{bias "Restrained voice"}} {{name}} {{drop}} ',
        'slash',
        { characterOverride: undefined, isEdit: true },
    );
    expect(message.extra.bias).toBe(' Restrained voice');
    expect(metadata.tainted).toBe(true);
});

test('uses user placement with character override and clears assistant bias', () => {
    const message = { mes: 'old', name: 'Alice', is_user: true, extra: { bias: 'old' } };
    const harness = createHarness(message);
    harness.commands.applyMessageEditText(0, 'hello');

    expect(harness.regexEdit).toHaveBeenCalledWith('hello', 'user', { characterOverride: 'Alice', isEdit: true });
    expect(message.extra.bias).toBe('');
});

test('does not commit an edit when the chat changes during contextual processing', () => {
    const message = { mes: 'original', name: 'Alice', extra: {} };
    const metadata = {};
    const harness = createHarness(message, metadata);
    harness.regexEdit.mockImplementation(() => {
        harness.setChat({ 0: { ...message } });
        return 'stale';
    });

    expect(harness.commands.applyMessageEditText(0, 'ignored')).toBeNull();
    expect(message.mes).toBe('original');
    expect(metadata.tainted).toBeUndefined();
});

test('does not commit an edit when metadata identity changes during processing', () => {
    const message = { mes: 'original', name: 'Alice', extra: {} };
    const metadata = {};
    const harness = createHarness(message, metadata);
    harness.regexEdit.mockImplementation(() => {
        harness.setMetadata({});
        return 'stale';
    });

    expect(harness.commands.applyMessageEditText(0, 'ignored')).toBeNull();
    expect(message.mes).toBe('original');
    expect(metadata.tainted).toBeUndefined();
});
