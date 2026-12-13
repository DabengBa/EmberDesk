export function createWorkspaceDiagnostics(output: Pick<Console, 'trace' | 'log'>) {
    return {
        positionalCall(method: 'saveChat' | 'generateQuietPrompt' | 'generateRaw') {
            output.trace(`${method} called with positional arguments. Please use an object instead.`);
        },
        operationFailed(operation: string, error: unknown) {
            output.log(`[EmberDesk] ${operation} failed`, error);
        },

    };
}

export const workspaceDiagnostics = createWorkspaceDiagnostics(console);
