// Indirection keeps command callers independent of the shell handler graph.
export type WorkspaceInteractionCommands = {
    runHistoryRowCommand?: (...args: unknown[]) => unknown;
    runOptionsMenuCommand?: (id: string) => unknown;
};

let commands: WorkspaceInteractionCommands | undefined;

export function installWorkspaceInteractionCommands(value: WorkspaceInteractionCommands | undefined): void {
    commands = value;
}

export function runHistoryRowCommand(...args: unknown[]): unknown {
    return commands?.runHistoryRowCommand?.(...args) ?? false;
}

export function runOptionsMenuCommand(id: string): unknown {
    return commands?.runOptionsMenuCommand?.(id);
}
