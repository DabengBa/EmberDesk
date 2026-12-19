/** Wrap renderer factory. */
export function createRenderSummaryWrap(getDefaultChatMemoryWrap) {
    return function renderSummaryWrap(template, { summary, turnIndex, name1 = '', name2 = '' }) {
        const source = String(template ?? '') || getDefaultChatMemoryWrap();
        const replaced = source.includes('{{summary}}')
            ? source.split('{{summary}}').join(String(summary ?? ''))
            : `${source}\n${String(summary ?? '')}`;
        return replaced
            .split('{{turnIndex}}').join(String(turnIndex ?? ''))
            .split('{{char}}').join(String(name2 ?? ''))
            .split('{{user}}').join(String(name1 ?? ''));
    };
}
