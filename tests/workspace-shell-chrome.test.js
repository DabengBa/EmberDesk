import { expect, jest, test } from '@jest/globals';
import {
    WORKSPACE_SHELL_CHROME_STATE_EVENT,
    createWorkspaceShellChromeSync,
    getWorkspaceShellChromeState,
} from '../app/lib/workspace-shell-chrome.ts';

test('workspace shell chrome state reflects the live character selection', () => {
    expect(getWorkspaceShellChromeState({
        getSelectedCharacterId: () => 7,
        getSelectedCharacter: () => ({ name: 'Astra' }),
        getName2: () => 'ignored',
    })).toEqual({ activeContext: 'character', contextTitle: 'Astra', status: 'success' });

    expect(getWorkspaceShellChromeState({
        getSelectedCharacterId: () => 7,
        getSelectedCharacter: () => ({ name: '' }),
        getName2: () => 'Fallback',
    })).toEqual({ activeContext: 'character', contextTitle: 'Fallback', status: 'success' });

    expect(getWorkspaceShellChromeState({
        getSelectedCharacterId: () => 7,
        getSelectedCharacter: () => null,
        getName2: () => '',
    })).toEqual({ activeContext: 'character', contextTitle: 'Character', status: 'success' });
});

test('workspace shell chrome state falls back to assistant or empty context', () => {
    expect(getWorkspaceShellChromeState({
        getSelectedCharacterId: () => undefined,
        getSelectedCharacter: () => null,
        getName2: () => '  Assistant  ',
    })).toEqual({ activeContext: 'assistant', contextTitle: 'EmberDesk', status: 'success' });

    expect(getWorkspaceShellChromeState({
        getSelectedCharacterId: () => undefined,
        getSelectedCharacter: () => null,
        getName2: () => '   ',
    })).toEqual({ activeContext: 'none', contextTitle: '', status: 'empty' });
});

test('workspace shell chrome sync dispatches the stable event with current state', () => {
    const state = { activeContext: 'none', contextTitle: '', status: 'empty' };
    const dispatchEvent = jest.fn();
    const sync = createWorkspaceShellChromeSync({
        getState: () => state,
        dispatchEvent,
        CustomEventType: class {
            constructor(type, options) {
                this.type = type;
                this.detail = options.detail;
            }
        },
    });

    expect(sync()).toEqual({ status: 'mounted' });
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    const event = dispatchEvent.mock.calls[0][0];
    expect(event.type).toBe(WORKSPACE_SHELL_CHROME_STATE_EVENT);
    expect(event.detail).toBe(state);
});
