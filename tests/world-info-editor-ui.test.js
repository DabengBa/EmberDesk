import { expect, vi, test } from 'vitest';

vi.doMock('../app/lib/i18n/runtime.ts', () => ({ translate: text => text }));
// These command tests do not render notifications; keep their DOM-only
// dependencies out of the Node test environment.
vi.doMock('../app/compat/workspace-notifications.js', () => ({ default: { info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

test('bulk confirmation cannot delete entries after the editor selection changes', async () => {
    const { createWorldInfoEditorUi } = await import('../app/lib/world-info/world-info-editor-ui.js');
    let resolveConfirmation;
    let current = true;
    const session = {
        getSelectedWorldName: () => 'A',
        captureSelectionGuard: () => () => current,
        deleteEntries: vi.fn(),
    };
    const ui = createWorldInfoEditorUi({
        getWorldInfoWorkbenchSession: () => session,
        showLocalDialog: () => new Promise(resolve => { resolveConfirmation = resolve; }),
        t: (strings, ...values) => strings.reduce((text, part, index) => text + part + (values[index] ?? ''), ''),
    });    const operation = ui.bulkDeleteWorldInfoEntries(['1']);
    current = false;
    resolveConfirmation({ action: 'delete', values: {} });
    await expect(operation).resolves.toBe(false);
    expect(session.deleteEntries).not.toHaveBeenCalled();
});

test('move and copy require a destination and retain action semantics', async () => {
    const { createWorldInfoEditorUi } = await import('../app/lib/world-info/world-info-editor-ui.js');
    const { setWorldNames } = await import('../app/lib/world-info/world-info-state.js');
    setWorldNames(['A', 'B']);
    const move = vi.fn().mockResolvedValue(true);
    const showLocalDialog = vi.fn();
    const ui = createWorldInfoEditorUi({
        getWorldInfoWorkbenchSession: () => ({ getSelectedWorldName: () => 'A' }),
        loadWorldInfo: async () => ({ entries: { '1': { comment: 'entry' } } }),
        showLocalDialog, moveWorldInfoEntry: move,
        t: (strings, ...values) => strings.reduce((text, part, index) => text + part + (values[index] ?? ''), ''),
    });
    try {
        showLocalDialog.mockResolvedValueOnce(null).mockResolvedValueOnce({ action: 'move', values: { target: '' } }).mockResolvedValueOnce({ action: 'copy', values: { target: 'B' } }).mockResolvedValueOnce({ action: 'move', values: { target: 'B' } });
        expect(await ui.promptMoveOrCopyWorldInfoEntry(1)).toBe(false);
        expect(await ui.promptMoveOrCopyWorldInfoEntry(1)).toBe(false);
        expect(move).not.toHaveBeenCalled();
        expect(await ui.promptMoveOrCopyWorldInfoEntry(1)).toBe(true);
        expect(await ui.promptMoveOrCopyWorldInfoEntry(1)).toBe(true);
        expect(move.mock.calls).toEqual([['A', 'B', '1', { deleteOriginal: false }], ['A', 'B', '1', { deleteOriginal: true }]]);
        const request = showLocalDialog.mock.calls[0][0];
        expect(request.scope).toBe('world-info');
        expect(request.fields[0].value).toBe('');
        expect(request.actions.slice(0, 2).map(action => action.required)).toEqual([['target'], ['target']]);
    } finally { setWorldNames([]); }
});
