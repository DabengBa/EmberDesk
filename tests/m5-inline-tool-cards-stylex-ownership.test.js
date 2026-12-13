import fs from 'node:fs';

test('inline invocation cards are owned by the React message body', () => {
    const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    const css = read('app/styles/workspace-effects.css');
    const styles = [
        read('app/styles/m3-chat.styles.ts'),
        read('app/styles/m3-chat.m3-chat-styles.styles-part1.ts'),
        read('app/styles/m3-chat.m3-chat-styles.styles-part2.ts'),
        read('app/styles/m3-chat.m3-chat-styles.styles-part3.ts'),
    ].join('\n');
    const row = read('app/components/main-chat/MainChatMessageRow.tsx');
    for (const hook of ['data-tool-invocations', 'data-tool-invocation', 'data-tool-invocation-name', 'data-tool-invocation-key', 'data-tool-invocation-text', 'data-tool-invocation-error', 'data-tool-invocations-raw']) {
        expect(css).not.toMatch(new RegExp(`\\[${hook}\\](?:\\s|\\{|>)`));
        expect(styles).toContain(`[${hook}]`);
    }
    expect(row).toContain('m3ChatStyles.toolInvocationCards');
});
