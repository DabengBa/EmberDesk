import { describe, expect, vi, test } from 'vitest';
import { createChatMessageReasoningCommands } from '../app/components/main-chat/chat-message-reasoning-commands.js';

function fixture() {
    let chat = [{ mes: 'body', extra: { reasoning: 'old', reasoning_type: 'model', reasoning_duration: 42 } }];
    let chatId = 'a';
    const ui = new Map();
    const deps = {
        getChat: () => chat,
        getChatId: () => chatId,
        getUiState: id => ui.get(String(id)),
        setUiState: (id, patch) => ui.set(String(id), { ...ui.get(String(id)), ...patch }),
        isBlocked: vi.fn(() => false),
        processReasoning: vi.fn(text => text.replace('{{name}}', 'Alice').replace('match', 'replaced')),
        save: vi.fn(async () => {}),
        emit: vi.fn(async () => {}),
        refresh: vi.fn(),
        copyText: vi.fn(async () => {}),
        notifyCopied: vi.fn(),
        confirmReasoningDelete: vi.fn(async () => true),
        commitMessageEdit: vi.fn(async () => true),
        cancelMessageEdit: vi.fn(async () => true),
    };
    return { deps, ui, commands: createChatMessageReasoningCommands(deps), get chat() { return chat; }, switchChat: next => { chatId = 'b'; chat = next; } };
}

describe('reasoning command state', () => {
    test('UI edit processes macros and regex, saves then emits before committing body', async () => {
        const f = fixture();
        f.deps.setUiState(0, { editing: true });


        expect(f.commands.startMessageReasoningEdit(0)).toBe(true);
        f.commands.updateMessageReasoningEdit(0, '{{name}} match');
        expect(await f.commands.commitMessageReasoningEdit(0)).toBe(true);
        expect(f.chat[0].extra).toEqual({ reasoning: 'Alice replaced', reasoning_type: 'edited', reasoning_duration: 42 });
        expect(f.deps.processReasoning).toHaveBeenCalledWith('{{name}} match');
        expect(f.deps.save.mock.invocationCallOrder[0]).toBeLessThan(f.deps.emit.mock.invocationCallOrder[0]);
        expect(f.deps.emit).toHaveBeenCalledWith('MESSAGE_REASONING_EDITED', 0);
        expect(f.deps.emit.mock.invocationCallOrder[0]).toBeLessThan(f.deps.commitMessageEdit.mock.invocationCallOrder[0]);
    });

    test('unchanged edit ends editing and refreshes without saving', async () => {
        const f = fixture();
        f.commands.startMessageReasoningEdit(0);
        f.deps.refresh.mockClear();
        expect(await f.commands.commitMessageReasoningEdit(0)).toBe(true);
        expect(f.ui.get('0').reasoningEditing).toBe(false);
        expect(f.deps.refresh).toHaveBeenCalled();
        expect(f.deps.save).not.toHaveBeenCalled();
    });

    test('a skipped save still emits the edit and commits the linked body', async () => {
        const f = fixture();
        f.deps.save.mockResolvedValue(false);
        f.deps.setUiState(0, { editing: true });
        f.commands.startMessageReasoningEdit(0);
        f.commands.updateMessageReasoningEdit(0, 'in-memory reasoning');

        expect(await f.commands.commitMessageReasoningEdit(0)).toBe(false);
        expect(f.chat[0].extra.reasoning).toBe('in-memory reasoning');
        expect(f.deps.emit).toHaveBeenCalledWith('MESSAGE_REASONING_EDITED', 0);
        expect(f.deps.commitMessageEdit).toHaveBeenCalledWith(0);
    });

    test('literal set preserves macros and regex matches, marks manual and emits no edit event', async () => {
        const f = fixture();
        expect(await f.commands.setMessageReasoning(0, '{{name}} match', { applyRegex: false })).toBe(true);
        expect(f.chat[0].extra.reasoning).toBe('{{name}} match');
        expect(f.chat[0].extra.reasoning_type).toBe('manual');
        expect(f.deps.processReasoning).not.toHaveBeenCalled();
        expect(f.deps.emit).not.toHaveBeenCalled();
        expect(f.deps.save).toHaveBeenCalledTimes(1);
        expect(f.deps.refresh).toHaveBeenCalled();
    });

    test('explicit disclosure state is retained even when reasoning is empty', async () => {
        const f = fixture();
        await f.commands.setMessageReasoning(0, '', { applyRegex: false });
        expect(f.commands.setMessageReasoningOpen(0, true)).toBe(true);
        expect(f.ui.get('0').reasoningOpen).toBe(true);
    });

    test('cancel preserves reasoning and delegates body cancel', async () => {
        const f = fixture();
        f.deps.setUiState(0, { editing: true });
        f.commands.startMessageReasoningEdit(0);
        f.commands.updateMessageReasoningEdit(0, 'draft');
        expect(await f.commands.cancelMessageReasoningEdit(0)).toBe(true);
        expect(f.chat[0].extra.reasoning).toBe('old');
        expect(f.deps.cancelMessageEdit).toHaveBeenCalledWith(0);
        expect(f.deps.save).not.toHaveBeenCalled();
    });

    test('delete preserves body, clears reasoning metadata and emits after save', async () => {
        const f = fixture();
        expect(await f.commands.deleteMessageReasoning(0)).toBe(true);
        expect(f.chat[0]).toEqual({ mes: 'body', extra: { reasoning: '' } });
        expect(f.deps.emit).toHaveBeenCalledWith('MESSAGE_REASONING_DELETED', 0);
        expect(f.deps.save.mock.invocationCallOrder[0]).toBeLessThan(f.deps.emit.mock.invocationCallOrder[0]);
    });

    test.each(['switch', 'move'])('confirmation cannot delete wrong message after %s', async mode => {
        const f = fixture();
        let resolve;
        f.deps.confirmReasoningDelete.mockReturnValue(new Promise(r => { resolve = r; }));
        const original = f.chat[0];
        const pending = f.commands.deleteMessageReasoning(0);
        if (mode === 'switch') f.switchChat([{ extra: { reasoning: 'other' } }]);
        else f.chat.unshift({ extra: { reasoning: 'other' } });
        resolve(true);
        expect(await pending).toBe(false);
        expect(original.extra.reasoning).toBe('old');
        expect(f.chat[0].extra.reasoning).toBe('other');
        expect(f.deps.save).not.toHaveBeenCalled();
    });

    test('rejected confirmation and save failure do not emit', async () => {
        const f = fixture();
        f.deps.confirmReasoningDelete.mockResolvedValue(false);
        expect(await f.commands.deleteMessageReasoning(0)).toBe(false);
        f.deps.save.mockRejectedValue(new Error('save failed'));
        f.commands.startMessageReasoningEdit(0);
        f.commands.updateMessageReasoningEdit(0, 'new');
        await expect(f.commands.commitMessageReasoningEdit(0)).rejects.toThrow('save failed');
        expect(f.deps.emit).not.toHaveBeenCalled();
        expect(f.deps.refresh).toHaveBeenCalled();
    });

    test('switching chats while saving does not emit or commit another message editor', async () => {
        const f = fixture();
        let resolve;
        f.deps.save.mockReturnValue(new Promise(r => { resolve = r; }));
        f.deps.setUiState(0, { editing: true });
        f.commands.startMessageReasoningEdit(0);
        f.commands.updateMessageReasoningEdit(0, 'new');
        const pending = f.commands.commitMessageReasoningEdit(0);
        f.switchChat([{ mes: 'other', extra: { reasoning: 'other' } }]);
        resolve();
        expect(await pending).toBe(false);
        expect(f.deps.emit).not.toHaveBeenCalled();
        expect(f.deps.commitMessageEdit).not.toHaveBeenCalled();
        expect(f.chat[0].extra.reasoning).toBe('other');
    });

    test('copy, disclosure toggle, collapse all and blocked edit', async () => {
        const f = fixture();
        expect(await f.commands.copyMessageReasoning(0)).toBe(true);
        expect(f.deps.copyText).toHaveBeenCalledWith('old');
        expect(f.deps.notifyCopied).toHaveBeenCalled();
        expect(f.commands.setMessageReasoningOpen(0, true)).toBe(true);
        expect(f.commands.setMessageReasoningOpen(0)).toBe(true);
        expect(f.ui.get('0').reasoningOpen).toBe(false);
        f.commands.setMessageReasoningOpen(0, true);
        expect(f.commands.collapseAllMessageReasoning()).toBe(true);
        expect(f.ui.get('0').reasoningOpen).toBe(false);
        f.deps.isBlocked.mockReturnValue(true);
        expect(f.commands.startMessageReasoningEdit(0)).toBe(false);
    });
});

describe('reasoning row event ownership', () => {
    test('React-owned rows do not invoke legacy reasoning edit handlers', async () => {
        const f = fixture();
        const tag = (strings, ...values) => strings.reduce((s, part, i) => s + part + (values[i] ?? ''), '');
        const mock = (path, factory) => vi.doMock(path, factory);
        mock('../app/lib/chat/messages/message-service.js', () => ({ messageFormatting: vi.fn(), updateMessageBlock: vi.fn() }));
        mock('../app/lib/chat/message-shell-context.ts', () => ({ requireMessageShellContext: () => ({ state: { get chat() { return f.chat; }, get main_api() { return ''; } }, saveChatDebounced: vi.fn(), substituteParams: x => x, getChatMessageCommands: () => f.commands }) }));
        mock('../app/lib/events.ts', () => ({ eventSource: { on: vi.fn() }, event_types: {} }));
        mock('../app/lib/regex/engine.js', () => ({ getRegexedString: x => x, regex_placement: {} }));
        mock('../app/lib/i18n/runtime.ts', () => ({ getCurrentLocale: vi.fn(), t: tag, translate: x => x }));
        mock('../app/lib/macros/macro-system.js', () => ({ macros: { register: vi.fn() }, MacroCategory: {} }));
        mock('/react/login/workspace/generation-runtime.js', () => ({ macros: { register: vi.fn() }, MacroCategory: {} }));
        mock('../app/lib/generation/openai/openai.js', () => ({ chat_completion_sources: {}, getChatCompletionModel: vi.fn(), oai_settings: {} }));
        mock('../public/scripts/utils.js', () => ({ escapeRegex: x => x, setDatasetProperty: vi.fn(), trimSpaces: x => x }));
        const previousDocument = globalThis.document;
        const previousDollar = globalThis.$;
        const previousElement = globalThis.Element;
        const handlers = new Map();
        globalThis.Element = class {
            nodeType = 1;
            parentElement = null;
            closest() { return {}; }
            matches(selector) { return selector === '.mes_reasoning_edit, .mes_edit_add_reasoning'; }
        };
        globalThis.document = { getElementById: () => ({ dataset: { reactMainChatOwner: 'react' } }), addEventListener: (type, handler) => handlers.set(type, handler) };
        globalThis.$ = () => { throw new Error('reasoning delegation must not use jQuery'); };
        try {
            const { initReasoning } = await import('../app/lib/chat/reasoning/reasoning.js');
            initReasoning();
            const start = vi.spyOn(f.commands, 'startMessageReasoningEdit');
            expect(handlers.has('click')).toBe(false);
            expect(start).not.toHaveBeenCalled();
        } finally {
            globalThis.document = previousDocument;
            globalThis.$ = previousDollar;
            globalThis.Element = previousElement;
        }
    });
});
