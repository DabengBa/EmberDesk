let messageShellContext: Record<string, any> | null = null;

export function registerMessageShellContext(context: Record<string, any> | null): void {
    messageShellContext = context;
}

export function getMessageShellContext(): Record<string, any> | null {
    return messageShellContext;
}

export function requireMessageShellContext(): Record<string, any> {
    if (!messageShellContext) {
        throw new Error('Message shell context is not registered.');
    }

    return messageShellContext;
}

export function clearMessageShellContext(): void {
    messageShellContext = null;
}
