// Indirection keeps command callers independent of the shell handler graph.
let commands;

export function installWorkspaceInteractionCommands(value) {
    commands = value;
}

export function runHistoryRowCommand(...args) { return commands?.runHistoryRowCommand?.(...args) ?? false; }

export function runOptionsMenuCommand(id) { return commands?.runOptionsMenuCommand?.(id); }
