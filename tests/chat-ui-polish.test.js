import { readFileSync } from 'node:fs';
import { describe, expect, test } from '@jest/globals';

const chatStyles = readFileSync(new URL('../app/styles/m3-chat.m3-chat-styles.styles-part1.ts', import.meta.url), 'utf8');
const messageRow = readFileSync(new URL('../app/components/main-chat/MainChatMessageRow.tsx', import.meta.url), 'utf8');
const turnSummaryStyles = readFileSync(new URL('../app/components/main-chat/turn-summary-card.styles.ts', import.meta.url), 'utf8');

describe('chat UI polish styles', () => {
    test('summary card readability and affordance', () => {
        const block = turnSummaryStyles.match(/pill:\s*\{([\s\S]*?)\},\n\s*pillExpanded:/)?.[1] ?? '';
        expect(block).toMatch(/opacity:\s*1/);
        expect(block).toMatch(/cursor:\s*'pointer'/);
        expect(block).toMatch(/fontSize:\s*'calc\(var\(--mainFontSize\) \* 0\.95\)'/);
    });
    test('pipeline auxiliary block is grouped with message body', () => {
        const block = chatStyles.match(/pipelineCard:\s*\{([^}]+)\}/)?.[1] ?? '';
        expect(block).toContain('[data-pipeline-card]');
        expect(block).toMatch(/marginBlockStart:\s*'8px'/);
        expect(block).toMatch(/marginBlockEnd:\s*0/);
        expect(block).toMatch(/marginInline:\s*0/);
        expect(block).toMatch(/borderLeftWidth:\s*'2px'/);
        expect(block).toMatch(/borderLeftStyle:\s*'solid'/);
        expect(messageRow).toContain('m3ChatStyles.pipelineCard');
    });
});
