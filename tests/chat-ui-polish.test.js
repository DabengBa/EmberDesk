import { readFileSync } from 'node:fs';
import { describe, expect, test } from '@jest/globals';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const turnSummaryStyles = readFileSync(new URL('../app/components/main-chat/turn-summary-card.styles.ts', import.meta.url), 'utf8');

describe('chat UI polish styles', () => {
    test('summary card readability and affordance', () => {
        const block = turnSummaryStyles.match(/pill:\s*\{([\s\S]*?)\},\n\s*pillExpanded:/)?.[1] ?? '';
        expect(block).toMatch(/opacity:\s*1/);
        expect(block).toMatch(/cursor:\s*'pointer'/);
        expect(block).toMatch(/fontSize:\s*'calc\(var\(--mainFontSize\) \* 0\.95\)'/);
    });
    test('pipeline auxiliary block is grouped with message body', () => {
        const block = css.match(/\[data-pipeline-card\]\s*\{([^}]+)\}/)?.[1] ?? '';
        expect(block).toMatch(/margin:\s*8px\s+0\s+0/);
        expect(block).toMatch(/border-left:/);
    });
});
