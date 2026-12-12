import fs from 'node:fs';
import { describe, expect, test } from '@jest/globals';


const {
    extractJsonFromData,
    extractMessageFromData,
    parseMesExamples,
} = await import('../app/lib/workspace-runtime-helpers.ts');

const {
    characterChatsQueryKey,
    promptPreviewQueryKey,
} = await import('../app/lib/workspace-queries.ts');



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
        const css = fs.readFileSync(new URL('../app/styles/workspace-effects.css', import.meta.url), 'utf8');
        expect(css).not.toContain('.prompt-inspector-overlay');
        expect(css).not.toContain('.turn-summary-pill');
        expect(css).not.toContain('.workspace-startup-composer');
        expect(css).not.toContain('.select_chat_block');
        expect(css).not.toContain('.chat-file-action');
        expect(css).not.toContain('#dialogue_del_mes_ok');
        expect(css).not.toContain('#rawPromptPopup');
        expect(css).not.toContain('.external-import-dialog');
        expect(css).not.toContain('#character_popup_ok');
        expect(css).not.toContain('#options .options-content');
        expect(css).toContain('#character_popup');
        expect(css).not.toContain('.options-content');
        expect(css).not.toContain('#chat > .turn-summary-row[data-turn-card]');
        expect(fs.readFileSync(new URL('../app/styles/m3-chat.styles.ts', import.meta.url), 'utf8')).not.toContain('pinActive:');
        expect(fs.readFileSync(new URL('../app/components/main-chat/MainChatMessageRow.tsx', import.meta.url), 'utf8')).not.toContain('m3ChatStyles.pinActive');
        expect(fs.readFileSync(new URL('../app/components/chat-memory/ChatMemoryPanel.tsx', import.meta.url), 'utf8')).toContain('bridge.setPinned(turn.key, !turn.pinned)');
    });
});
