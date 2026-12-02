import fs from 'node:fs';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

const {
    createWorkspaceRuntimeStateStore,
    getWorkspaceCharacterIndex,
    getWorkspaceCharacters,
    getWorkspaceChat,
    getWorkspaceChatMetadata,
    installWorkspaceRuntimeAccessors,
    installWorkspaceRuntimeCommands,
    renderWorkspaceMarkdown,
    requestDisplayPastChats,
    requestImportCharacterChat,
    requestWorkspaceSettingsSave,
    requestWorkspaceStopGeneration,
    resetWorkspaceRuntimeAccessors,
    resetWorkspaceRuntimeCommands,
    resetWorkspaceRuntimeStateStore,
    substituteWorkspaceParams,
    syncWorkspaceRuntimeState,
} = await import('../app/lib/workspace-runtime-commands.ts');

const {
    extractJsonFromData,
    extractMessageFromData,
    parseMesExamples,
} = await import('../app/lib/workspace-runtime-helpers.ts');

const {
    characterChatsQueryKey,
    promptPreviewQueryKey,
} = await import('../app/lib/workspace-queries.ts');

afterEach(() => {
    resetWorkspaceRuntimeCommands();
    resetWorkspaceRuntimeAccessors();
    resetWorkspaceRuntimeStateStore();
});

describe('phase 4 typed runtime commands & state store', () => {
    test('safely no-ops before install, dispatches installed handlers, and restores cleanly', () => {
        expect(requestWorkspaceSettingsSave()).toBeUndefined();
        expect(requestWorkspaceStopGeneration()).toBe(false);

        const saveFirst = jest.fn(() => 'saved-first');
        const stopFirst = jest.fn(() => true);
        installWorkspaceRuntimeCommands({
            saveSettingsDebounced: saveFirst,
            stopGeneration: stopFirst,
        });

        expect(requestWorkspaceSettingsSave(2)).toBe('saved-first');
        expect(saveFirst).toHaveBeenCalledWith(2);
        expect(requestWorkspaceStopGeneration()).toBe(true);
        expect(stopFirst).toHaveBeenCalledTimes(1);

        const saveSecond = jest.fn(() => 'saved-second');
        const restore = installWorkspaceRuntimeCommands({ saveSettingsDebounced: saveSecond });
        expect(requestWorkspaceSettingsSave(5)).toBe('saved-second');
        expect(requestWorkspaceStopGeneration()).toBe(true);

        restore();
        expect(requestWorkspaceSettingsSave(1)).toBe('saved-first');
        expect(saveFirst).toHaveBeenCalledWith(1);

        resetWorkspaceRuntimeCommands();
        expect(requestWorkspaceSettingsSave()).toBeUndefined();
        expect(requestWorkspaceStopGeneration()).toBe(false);
    });

    test('maintains stable runtime store references on no-op sync and resets cleanly', () => {
        const store = createWorkspaceRuntimeStateStore();
        const initial = store.getState();
        expect(initial).toMatchObject({
            onlineStatus: 'no_connection',
            mainApi: 'openai',
            generating: false,
            chatMessageCount: 0,
        });

        store.getState().sync({ onlineStatus: 'no_connection' });
        expect(store.getState()).toBe(initial);

        store.getState().sync({ onlineStatus: 'connected', chatMessageCount: 14 });
        expect(store.getState()).toMatchObject({
            onlineStatus: 'connected',
            mainApi: 'openai',
            generating: false,
            chatMessageCount: 14,
        });

        store.getState().reset();
        expect(store.getState()).toMatchObject({
            onlineStatus: 'no_connection',
            mainApi: 'openai',
            generating: false,
            chatMessageCount: 0,
        });

        syncWorkspaceRuntimeState({ generating: true });
        resetWorkspaceRuntimeStateStore();
    });

    test('installs, dispatches, and resets typed runtime accessors safely', async () => {
        expect(getWorkspaceChat()).toEqual([]);
        expect(getWorkspaceChatMetadata()).toEqual({});
        expect(getWorkspaceCharacters()).toEqual([]);
        expect(getWorkspaceCharacterIndex()).toBeUndefined();
        expect(requestDisplayPastChats(['a'])).toBeUndefined();
        await expect(requestImportCharacterChat(new FormData())).resolves.toEqual([]);
        expect(renderWorkspaceMarkdown('*hi*')).toBe('*hi*');
        expect(substituteWorkspaceParams('hi {{user}}')).toBe('hi {{user}}');

        const chat = [{ mes: 'hello' }];
        const metadata = { variables: { hp: '10' } };
        const characters = [{ name: 'Seraphina', chat: 's1' }];
        const display = jest.fn(names => `shown:${names.join(',')}`);
        const importChat = jest.fn(async () => ['imported.jsonl']);

        const restore = installWorkspaceRuntimeAccessors({
            getChat: () => chat,
            getChatMetadata: () => metadata,
            getCharacters: () => characters,
            getCharacterIndex: () => 0,
            displayPastChats: display,
            importCharacterChat: importChat,
            renderMarkdown: text => `<p>${text}</p>`,
            substituteParams: text => text.replace('{{user}}', 'Allen'),
        });

        expect(getWorkspaceChat()).toBe(chat);
        expect(getWorkspaceChatMetadata()).toBe(metadata);
        expect(getWorkspaceCharacters()).toBe(characters);
        expect(getWorkspaceCharacterIndex()).toBe(0);
        expect(requestDisplayPastChats(['a', 'b'])).toBe('shown:a,b');
        await expect(requestImportCharacterChat(new FormData(), { refresh: false })).resolves.toEqual(['imported.jsonl']);
        expect(renderWorkspaceMarkdown(substituteWorkspaceParams('hi {{user}}'))).toBe('<p>hi Allen</p>');

        restore();
        expect(getWorkspaceChat()).toEqual([]);
        expect(getWorkspaceCharacterIndex()).toBeUndefined();
    });
});

describe('phase 4 typed data helpers, query keys & CSS retirement', () => {
    test('parseMesExamples splits dialogue blocks while preserving <START> headers', () => {
        expect(parseMesExamples('')).toEqual([]);
        expect(parseMesExamples('<START>')).toEqual([]);
        expect(parseMesExamples('User: Hi\nChar: Hello<START>User: Bye\nChar: See ya')).toEqual([
            '<START>\nUser: Hi\nChar: Hello\n',
            '<START>\nUser: Bye\nChar: See ya\n',
        ]);
    });

    test('extractMessageFromData and extractJsonFromData handle parts, choices, reasoning, and invalid JSON fallback', () => {
        expect(extractMessageFromData('plain reply', 'openai')).toBe('plain reply');
        expect(extractMessageFromData({
            content: [
                { type: 'reasoning', text: 'skip' },
                { type: 'text', text: 'first' },
                { type: 'text', text: 'second' },
            ],
        }, 'openai')).toBe('first\n\nsecond');
        expect(extractMessageFromData({ choices: [{ message: { content: 'choice reply' } }] }, 'openai')).toBe('choice reply');

        expect(extractJsonFromData(
            { choices: [{ message: { content: '<think>hidden</think>{"ok":true}' } }] },
            {
                mainApi: 'openai',
                chatCompletionSource: 'perplexity',
                removeReasoning: text => text.replace(/<think>[\s\S]*?<\/think>/g, ''),
            },
        )).toBe('{"ok":true}');

        expect(extractJsonFromData(
            { choices: [{ message: { content: 'not json' } }] },
            { mainApi: 'openai', returnInvalidJson: true },
        )).toBe('not json');
    });

    test('builds stable TanStack Query keys for prompt previews and character chats', () => {
        expect(promptPreviewQueryKey(1, 'regenerate')).toEqual(['workspace', 'prompt-preview', 'regenerate', 1]);
        expect(promptPreviewQueryKey(0, 'send', 'mount-1')).toEqual(['workspace', 'prompt-preview', 'send', 0, 'mount-1']);
        expect(characterChatsQueryKey('char.png')).toEqual(['workspace', 'character-chats', 'char.png']);
        expect(characterChatsQueryKey(null)).toEqual(['workspace', 'character-chats', null]);
    });

    test('retires migrated PromptInspector, TurnSummaryCard, startup, SelectChat, DialogueDelMes, and dead rawPromptPopup CSS from public/style.css without dropping shared chat rules', () => {
        const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
        expect(css).not.toContain('.prompt-inspector-overlay');
        expect(css).not.toContain('.turn-summary-pill');
        expect(css).not.toContain('.workspace-startup-composer');
        expect(css).not.toContain('.select_chat_block');
        expect(css).not.toContain('.chat-file-action');
        expect(css).not.toContain('#dialogue_del_mes_ok');
        expect(css).not.toContain('#rawPromptPopup');
        expect(css).toContain('#chat > .turn-summary-row[data-turn-card]');
        expect(css).toContain('.mes_pin_active');
    });
});
