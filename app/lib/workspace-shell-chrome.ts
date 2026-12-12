export const WORKSPACE_SHELL_CHROME_STATE_EVENT = 'emberdesk:workspace-shell-chrome-state';

export type WorkspaceShellChromeState = {
    activeContext: 'character' | 'assistant' | 'none';
    contextTitle: string;
    status: 'empty' | 'success';
};

export type WorkspaceShellChromeStatePorts = {
    getSelectedCharacterId: () => unknown;
    getSelectedCharacter: () => { name?: string } | null | undefined;
    getName2: () => string | null | undefined;
};

export function getWorkspaceShellChromeState(ports: WorkspaceShellChromeStatePorts): WorkspaceShellChromeState {
    const selectedCharacterId = ports.getSelectedCharacterId();
    const name2 = ports.getName2();
    const activeContext = selectedCharacterId !== undefined
        ? 'character'
        : typeof name2 === 'string' && name2.trim()
            ? 'assistant'
            : 'none';
    const contextTitle = activeContext === 'character'
        ? (ports.getSelectedCharacter()?.name || name2 || 'Character')
        : activeContext === 'assistant'
            ? 'EmberDesk'
            : '';

    return {
        activeContext,
        contextTitle,
        status: activeContext === 'none' ? 'empty' : 'success',
    };
}

export type WorkspaceShellChromeSyncPorts = {
    getState: () => WorkspaceShellChromeState;
    dispatchEvent: (event: Event) => boolean;
    CustomEventType: new (type: string, options: { detail: WorkspaceShellChromeState }) => Event;
};

export function createWorkspaceShellChromeSync(ports: WorkspaceShellChromeSyncPorts) {
    return function syncWorkspaceShellChromeState() {
        ports.dispatchEvent(new ports.CustomEventType(WORKSPACE_SHELL_CHROME_STATE_EVENT, {
            detail: ports.getState(),
        }));
        return { status: 'mounted' };
    };
}
