let characterLifecycleShellContext: Record<string, any> | null = null;

export function registerCharacterLifecycleShellContext(context: Record<string, any> | null): void {
    characterLifecycleShellContext = context;
}

export function getCharacterLifecycleShellContext(): Record<string, any> | null {
    return characterLifecycleShellContext;
}

export function requireCharacterLifecycleShellContext(): Record<string, any> {
    if (!characterLifecycleShellContext) {
        throw new Error('Character lifecycle shell context is not registered.');
    }

    return characterLifecycleShellContext;
}
