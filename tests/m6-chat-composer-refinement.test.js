import { readRepoFile } from './helpers/frontend-structure-contract.js';

describe('M6 chat and composer refinements', () => {
    const composer = (readRepoFile('app/components/composer/ChatComposer.tsx') + readRepoFile('app/components/composer/ChatComposerFields.tsx'));
    const composerStyles = readRepoFile('app/styles/composer.styles.ts');
    const row = (readRepoFile('app/components/main-chat/MainChatMessageRow.tsx') + readRepoFile('app/components/main-chat/MainChatMessageRowFragments.tsx') + readRepoFile('app/components/main-chat/message-row-presentation.ts'));
    const chatStyles = (readRepoFile('app/styles/m3-chat.styles.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part1.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part2.ts') + readRepoFile('app/styles/m3-chat.m3-chat-styles.styles-part3.ts') + readRepoFile('app/styles/m3-chat.m3-frame-styles.styles.ts'));

    test('disconnected composer renders one status row with an amber connection button', () => {
        expect(composer).toContain('id="composer_disconnected_menu"');
        expect(composer).toContain('composerStyles.connectionMenu');
        expect(composer).toMatch(/id="composer_disconnected_menu"[\s\S]*?id="send_textarea_hint"[\s\S]*?connectionHintHidden[\s\S]*?isDisconnected \? \([\s\S]*?id="composer_connect_link"[\s\S]*?\) : null/);
        expect(composer).toContain('aria-live="polite"');
        expect(composer).toMatch(/id="composer_connect_link"[\s\S]*?href="\/settings"/);

        expect(composerStyles).toContain('connectionMenu:');
        expect(composerStyles).toMatch(/shell:\s*\{[\s\S]*?borderRadius: '10px'/);
        expect(composerStyles).toMatch(/shell:\s*\{[\s\S]*?backgroundColor: '#141312'/);
        expect(composerStyles).toMatch(/connectionMenu:\s*\{[\s\S]*?flexWrap: 'nowrap'/);
        expect(composerStyles).toMatch(/connectLink:\s*\{[\s\S]*?whiteSpace: 'normal'/);
        expect(composer).toMatch(/id="send_textarea"[\s\S]*?hidden=\{isDisconnected\}/);
        expect(composerStyles).toMatch(/connectLink:\s*\{[\s\S]*?backgroundColor: 'rgb\(200 138 59 \/ 12%\)'/);
        expect(composerStyles).toMatch(/connectLink:\s*\{[\s\S]*?borderRadius: '5px'/);
        expect(composerStyles).toMatch(/textarea:\s*\{[\s\S]*?minHeight: 'max\(50px, calc\(var\(--bottomFormBlockSize\) \+ 2px\)\)'/);
    });

    test('message header keeps title, date and actions on one right-aligned fading row', () => {
        expect(row).toMatch(/appendSx\('ch_name', m3ChatStyles.nameRow[\s\S]*?<MessageActionShell[\s\S]*?className=\{appendSx\('mes_reasoning_details'/);
        expect(row).toMatch(/appendSx\('mes_buttons', [^\n]*m3ChatStyles.actionStripPresentation/);

        expect(chatStyles).toMatch(/nameRow:\s*\{[\s\S]*?justifyContent: 'space-between'/);
        expect(chatStyles).toMatch(/actions:\s*\{[\s\S]*?justifyContent: 'flex-end'/);
        expect(chatStyles).toMatch(/actionStripPresentation:\s*\{[\s\S]*?':is\(\.mes:focus-within \.mes_buttons\)'/);
        expect(chatStyles).toMatch(/actionStripPresentation:\s*\{[\s\S]*?':is\(\.mes_buttons:has\(\.mes_button:focus-visible\)\)'/);
        expect(chatStyles).toMatch(/actionStripPresentation:\s*\{[\s\S]*?'@media \(hover: none\)':\s*\{ opacity: 1 \}/);
    });

    test('warm bubbles and amber quote styling use the safe rendered body', () => {
        expect(chatStyles).toMatch(/userBubble:\s*\{ backgroundColor: '#22201D' \}/);
        expect(chatStyles).toMatch(/botBubble:\s*\{ backgroundColor: '#1A1816' \}/);
        expect(chatStyles).toContain('quoteContent:');
        expect(chatStyles).toMatch(/quoteContent:\s*\{[\s\S]*?':is\(\.mes_text\) blockquote'[\s\S]*?color: '#C88A3B'/);

        expect(row).toContain('m3ChatStyles.quoteContent');
        expect(row).not.toMatch(/<[^>]+\sdangerouslySetInnerHTML=/);
        expect(row).toContain('DOMPurify.sanitize');
        expect(row).toContain('if (last.__edHtml !== html)');
    });
});
