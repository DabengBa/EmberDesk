const DEFAULT_RUNTIME_ENTRY = '/react/login/workspace/chat.js';

export function resolveChatRuntimeEntry() {
    return DEFAULT_RUNTIME_ENTRY;
}

export function createChatRuntimeAccessors() {
    return {
        get runtime() { return DEFAULT_RUNTIME_ENTRY; },
        getChatRuntime: () => DEFAULT_RUNTIME_ENTRY,
    };
}

export const chatRuntimeAccessors = createChatRuntimeAccessors();
