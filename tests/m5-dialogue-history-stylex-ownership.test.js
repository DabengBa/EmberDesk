import fs from 'node:fs';

const read = relativePath => fs.readFileSync(`../${relativePath}`, 'utf8');

describe('M5 dialogue/history stylesheet ownership', () => {
    test('select-chat popup declarations have one StyleX owner in the React surface', () => {
        const base = read('app/styles/workspace-effects.css');
        const styles = read('app/styles/m3-dialogues.styles.ts');
        const host = read('app/components/workspace/WorkspaceHost.tsx');
        const popup = read('app/components/select-chat/SelectChatPopup.tsx');

        expect(base).not.toMatch(/#shadow_select_chat_popup|#select_chat_popup|#select_chat_div|#emberdesk-react-select-chat-host/);
        expect(styles).toMatch(/m3SelectChatStyles = stylex\.create\(\{/);
        expect(styles).toMatch(/shadow:\s*\{[\s\S]*zIndex: 4100/);
        expect(styles).toMatch(/shadow:\s*\{[\s\S]*backgroundColor: 'var\(--black70a\)'/);
        expect(styles).toMatch(/shell:\s*\{[\s\S]*zIndex: 2066/);
        expect(styles).toMatch(/shell:\s*\{[\s\S]*boxShadow: '0px 0px 20px black'/);
        expect(styles).toMatch(/list:\s*\{[\s\S]*:is\(#select_chat_div hr\)': \{ margin: 0 \}/);
        expect(styles).toMatch(/host:\s*\{[\s\S]*minHeight: 0/);
        expect(styles).toMatch(/headerChild:\s*\{[\s\S]*\[TOUCH_OR_NARROW\]: 1/);
        expect(styles).toMatch(/touchTitle:\s*\{[\s\S]*overflowWrap: 'anywhere'/);
        expect(host).toContain('stylex.props(m3SelectChatStyles.shadow)');
        expect(host).toContain('stylex.props(m3SelectChatStyles.shell');
        expect(host).toContain('stylex.props(m3SelectChatStyles.host)');
        expect(popup).toContain('stylex.props(m3SelectChatStyles.list');
        expect(popup).toContain('xstyle={[m3SelectChatStyles.headerChild, m3SelectChatStyles.touchControl]}');
        expect(popup).toContain('xstyle={[m3SelectChatStyles.headerChild, m3SelectChatStyles.touchControl, m3SelectChatStyles.touchClose]}');
    });
});
