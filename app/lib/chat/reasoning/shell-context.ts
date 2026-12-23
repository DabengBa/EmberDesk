export interface ReasoningShellContext {
    chat_completion_sources: Record<string, string>;
    getChatCompletionModel: () => string;
    oai_settings: Record<string, any>;
}

const reasoningShellContext: ReasoningShellContext = {
    chat_completion_sources: {},
    getChatCompletionModel: () => '',
    oai_settings: {},
};

export function registerReasoningShellContext(partial: Partial<ReasoningShellContext> = {}): void {
    Object.assign(reasoningShellContext, partial);
}

export function getReasoningShellContext(): ReasoningShellContext {
    return reasoningShellContext;
}
