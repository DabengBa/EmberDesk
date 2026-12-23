export interface RenderSummaryWrapParams {
    summary: string;
    turnIndex: number;
    name1?: string;
    name2?: string;
}

export type RenderSummaryWrapFn = (template: string, params: RenderSummaryWrapParams) => string;

/** Wrap renderer factory. */
export function createRenderSummaryWrap(getDefaultChatMemoryWrap: () => string): RenderSummaryWrapFn {
    return function renderSummaryWrap(template: string, { summary, turnIndex, name1 = '', name2 = '' }: RenderSummaryWrapParams): string {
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
