let chatOpsShellContext: Record<string, any> | null = null;

export function registerChatOpsShellContext(context: Record<string, any> | null): void {
    chatOpsShellContext = context;
}

export function getChatOpsShellContext(): Record<string, any> | null {
    return chatOpsShellContext;
}

export function requireChatOpsShellContext(): Record<string, any> {
    if (!chatOpsShellContext) {
        throw new Error('Chat ops shell context is not registered.');
    }

    return chatOpsShellContext;
}
