import { describe, expect, test } from 'vitest';
import { projectChatTurnCards } from '../app/lib/chat/messages/chat-turn-card-projection.ts';
import { readRepoFile } from './helpers/frontend-structure-contract.js';

const row = (id, role, rootClassNames = []) => ({ id, role, rootClassNames });
// A rendered summary header is expanded unless stated otherwise: it precedes
// the covered rows it reintroduces. Collapsed summaries render alone.
const summary = (turnKey, expanded = true) => ({ id: `summary:${turnKey}`, kind: 'summary', expanded });

describe('chat turn card projection', () => {
    test('assigns the user, every tool result (including failures and pipeline), and final answer to one card', () => {
        const rows = [
            row('user', 'user'),
            row('success', 'system', ['toolCall']),
            row('failure', 'system', ['toolCall']),
            row('pipeline', 'system', ['toolCall', 'replyPipelineHidden']),
            row('answer', 'character'),
            row('next-user', 'user'),
        ];

        expect(projectChatTurnCards(rows)).toEqual(new Map([
            ['user', { turnId: 'user', position: 'start' }],
            ['success', { turnId: 'user', position: 'middle' }],
            ['failure', { turnId: 'user', position: 'middle' }],
            // A hidden row inherits the last visible slot instead of spending
            // the card's bottom corner on a row nobody can see.
            ['pipeline', { turnId: 'user', position: 'middle' }],
            ['answer', { turnId: 'user', position: 'end' }],
            ['next-user', { turnId: 'next-user', position: 'single' }],
        ]));
    });

    test('keeps a turn fragment cut off by the message window as one card', () => {
        expect(projectChatTurnCards([row('old-tool', 'system'), row('old-answer', 'character'), row('new-user', 'user'), row('new-answer', 'character')]))
            .toEqual(new Map([
                ['old-tool', { turnId: 'old-tool', position: 'start' }],
                ['old-answer', { turnId: 'old-tool', position: 'end' }],
                ['new-user', { turnId: 'new-user', position: 'start' }],
                ['new-answer', { turnId: 'new-user', position: 'end' }],
            ]));
    });

    test('ignores rows hidden by the reply pipeline when placing the card corners', () => {
        expect(projectChatTurnCards([
            row('user', 'user'),
            row('answer', 'character'),
            row('pipeline', 'system', ['replyPipelineHidden']),
        ])).toEqual(new Map([
            ['user', { turnId: 'user', position: 'start' }],
            ['answer', { turnId: 'user', position: 'end' }],
            ['pipeline', { turnId: 'user', position: 'end' }],
        ]));
    });

    test('hides a pipeline row sitting between two visible rows without shifting them', () => {
        expect(projectChatTurnCards([
            row('user', 'user'),
            row('pipeline', 'system', ['replyPipelineHidden']),
            row('answer', 'character'),
        ])).toEqual(new Map([
            ['user', { turnId: 'user', position: 'start' }],
            ['pipeline', { turnId: 'user', position: 'start' }],
            ['answer', { turnId: 'user', position: 'end' }],
        ]));
    });

    test('anchors an expanded turn summary as the card head above its original rows', () => {
        expect(projectChatTurnCards([
            summary('t1'),
            row('user', 'user'),
            row('tool', 'system'),
            row('answer', 'character'),
        ])).toEqual(new Map([
            ['summary:t1', { turnId: 'summary:t1', position: 'start' }],
            ['user', { turnId: 'summary:t1', position: 'middle' }],
            ['tool', { turnId: 'summary:t1', position: 'middle' }],
            ['answer', { turnId: 'summary:t1', position: 'end' }],
        ]));
    });

    test('merges a collapsed summary with the rest of its rendered turn into one card', () => {
        expect(projectChatTurnCards([
            summary('t1', false),
            row('answer', 'character'),
            row('next-user', 'user'),
        ])).toEqual(new Map([
            ['summary:t1', { turnId: 'summary:t1', position: 'start' }],
            ['answer', { turnId: 'summary:t1', position: 'end' }],
            ['next-user', { turnId: 'next-user', position: 'single' }],
        ]));
    });

    test('renders a fully collapsed summary as its own single card', () => {
        expect(projectChatTurnCards([summary('t1', false), row('next-user', 'user')])).toEqual(new Map([
            ['summary:t1', { turnId: 'summary:t1', position: 'single' }],
            ['next-user', { turnId: 'next-user', position: 'single' }],
        ]));
    });

    test('marks original message rows for one shared card without a wrapper or moved body', () => {
        const panel = readRepoFile('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');
        const row = readRepoFile('app/components/main-chat/MainChatMessageRow.tsx');
        const styles = (readRepoFile('app/styles/m3-chat.styles.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part1.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part2.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part3.ts') + readRepoFile('app/styles/m3-chat.m3-frame-styles.styles.ts'));
        const css = readRepoFile('app/styles/workspace-effects.css');

        expect(panel).toContain('projectChatTurnCards(cardEntries)');
        expect(row).toContain('data-turn-card={turnCard?.turnId}');
        expect(row).toContain('data-turn-card-position={turnCard?.position}');
        expect(styles).toContain('turnCard: {');
        expect(styles).toContain('turnCardMiddle: { marginBlockStart: \'-2px\' }');
        expect(row).toContain('m3ChatStyles.turnCardMiddle');
        expect(row).toContain('turnCard && m3ChatStyles.turnCardBlock');
        expect(css).not.toContain('#chat > .mes[data-turn-card]');
        expect(css).not.toContain('#chat > .turn-summary-row[data-turn-card]');
        expect(row).not.toContain('toolAuxiliaryHtml');
        expect(panel).not.toContain('toolAuxiliaryHtml');
    });

    test('keeps the delete-mode selection highlight visible inside a turn card', () => {
        const css = readRepoFile('app/styles/workspace-effects.css');
        const rowStyles = (readRepoFile('app/styles/m3-chat.styles.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part1.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part2.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part3.ts') + readRepoFile('app/styles/m3-chat.m3-frame-styles.styles.ts'));
        const selectedStyle = rowStyles.match(/\n {4}rowSelected: \{[\s\S]*?\n {4}\},/)?.[0] ?? '';
        const row = readRepoFile('app/components/main-chat/MainChatMessageRow.tsx');
        const cardSurfaceStyle = rowStyles.match(/\n {4}turnCardSurface: \{[\s\S]*?\n {4}\},/)?.[0] ?? '';

        // The selected row keeps its highlight because the card surface never targets it.
        expect(selectedStyle).toContain('--SmartThemeQuoteColor');
        expect(row).toContain('m3ChatStyles.rowSelected');
        expect(cardSurfaceStyle).toContain('\':not(.selected)\'');
        expect(rowStyles).toContain('\':is(:hover, :focus-within):not(.selected)\'');
        expect(css).not.toContain('#chat > .mes[data-turn-card]:not(.selected)');

        // Corner geometry must stay out of the :not(.selected) rule: painting
        // it there gave the `:not(.selected)` background selector a higher
        // specificity than the position selectors, so every row rendered four
        // square corners in the browser.
        const unselectedRule = cardSurfaceStyle.slice(cardSurfaceStyle.indexOf('\':not(.selected)\''));
        expect(unselectedRule.slice(0, unselectedRule.indexOf('},'))).not.toContain('borderRadius');

        // Every corner slot therefore has to carry [data-turn-card] to out-rank
        // that background rule, or the rounding silently disappears again.
        for (const styleName of ['turnCardSingle', 'turnCardStart', 'turnCardEnd']) {
            expect(row).toContain(`m3ChatStyles.${styleName}`);
        }
        const summaryStyles = readRepoFile('app/components/main-chat/turn-summary-card.styles.ts');
        expect(summaryStyles).toContain('\':is([data-turn-card-position="single"], [data-turn-card-position="start"])\'');
        expect(summaryStyles).toContain('\':is([data-turn-card-position="end"])\'');
    });

    test('styles the turn summary header as part of the shared card surface', () => {
        const styles = readRepoFile('app/components/main-chat/turn-summary-card.styles.ts');
        const css = readRepoFile('app/styles/workspace-effects.css');

        expect(styles).toContain('backgroundColor: \'color-mix(in srgb, var(--chat-bot-bubble-bg) 58%, var(--SmartThemeBlurTintColor) 42%)\'');
        expect(styles).toContain('\':is([data-turn-card-position="middle"], [data-turn-card-position="end"])\'');
        expect(styles).toContain('\':is([data-turn-card-position="single"], [data-turn-card-position="start"])\'');
        expect(css).not.toContain('#chat > .turn-summary-row[data-turn-card]');
    });

    test('feeds the projection the exact render order so summaries join their rows instead of a second card', () => {
        const panel = readRepoFile('app/components/main-chat/MainChatMessageListWorkspacePanel.tsx');
        const entries = panel.slice(panel.indexOf('const cardEntries = useMemo('), panel.indexOf('const turnCardByEntryId = useMemo('));
        const card = readRepoFile('app/components/main-chat/TurnSummaryCard.tsx');

        // A collapsed turn renders only its summary; an expanded one renders
        // the summary header followed by the rows it reintroduces.
        expect(entries).toContain('entries.push({ id: `summary:${turnSummary.turnKey}`, kind: \'summary\', expanded: false });');
        expect(entries).toContain('entries.push({ id: `summary:${turnSummary.turnKey}`, kind: \'summary\', expanded: true });');
        expect(entries).toContain('entries.push({ id: message.id, role: message.role, rootClassNames: message.rootClassNames });');
        // Both summary render paths must receive the projected card.
        expect(panel.match(/turnCard=\{turnCardByEntryId\.get\(`summary:\$\{turnSummary\.turnKey\}`\)\}/g)).toHaveLength(2);
        expect(card).toContain('data-turn-card={turnCard?.turnId}');
        expect(card).toContain('data-turn-card-position={turnCard?.position}');
    });
    test('renders the message list directly inside #chat', () => {
        const host = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
        const mainChat = readRepoFile('app/components/workspace/WorkspaceMainChat.tsx');

        expect(host).toMatch(/<(?:div|Stack) id="chat"[^\n]*>\s*<WorkspaceMainChat\s*\/>\s*<\/(?:div|Stack)>/);
        expect(mainChat).toMatch(/<ChatBoundary revision=\{revision\}>\s*<MainChatMessageListWorkspacePanel/);
        expect(mainChat).toContain('this.state.failed ? null : this.props.children');
    });
});
