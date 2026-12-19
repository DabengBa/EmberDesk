const reasoningShellContext = {
    chat_completion_sources: {},
    getChatCompletionModel: () => '',
    oai_settings: {},
};

export function registerReasoningShellContext(partial = {}) {
    Object.assign(reasoningShellContext, partial);
}

export function getReasoningShellContext() {
    return reasoningShellContext;
}
