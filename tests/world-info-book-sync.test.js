import { afterEach, beforeEach, expect, vi, test } from 'vitest';
vi.doMock('../app/lib/i18n/runtime.ts', () => ({ translate: text => text }));
const state = await import('../app/lib/world-info/world-info-state.ts');
const { createWorldInfoWorkbenchSession } = await import('../app/lib/world-info/world-info-workbench-service.ts');
const { createWorldInfoBookSync } = await import('../app/lib/world-info/world-info-book-sync.ts');
beforeEach(() => { state.setWorldNames(['A', 'B']); state.setSelectedWorldInfo(['A']); });
const originalFetch = globalThis.fetch;
const originalDollar = globalThis.$;
const originalDocument = globalThis.document;
afterEach(() => { globalThis.fetch = originalFetch; globalThis.$ = originalDollar; globalThis.document = originalDocument; });
async function fixture() {
    const session = createWorldInfoWorkbenchSession({ worldNames: ['A', 'B'], selectedWorldInfo: ['A'], loadWorldInfo: async () => ({ entries: {} }) });
    await session.selectWorldName('B');
    const hide = vi.fn(async () => session.selectWorldName(''));
    const sync = createWorldInfoBookSync({ getRequestHeaders: () => ({}), getSelectedWorldInfoEditorName: () => session.getSelectedWorldName(), getWorldInfoWorkbenchSession: () => session, hideWorldEditor: hide });
    return { session, hide, ...sync };
}
test('successful list refresh updates session without DOM, removes deleted activation and clears invalid editor', async () => {
    const f = await fixture();
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ world_names: ['C'] }) }));
    await f.updateWorldInfoList();
    expect(state.world_names).toEqual(['C']);
    expect(state.selected_world_info).toEqual([]);
    expect(f.session.getSelectorSnapshot()).toEqual({ worldNames: ['C'], globalActiveNames: [], editorWorldName: '' });
});
test.each(['http', 'reject'])('failed %s refresh preserves the same snapshot and all live lists', async kind => {
    const f = await fixture(), before = f.session.getSelectorSnapshot();
    globalThis.fetch = vi.fn(async () => { if (kind === 'reject') throw new Error('offline'); return { ok: false }; });
    if (kind === 'reject') await expect(f.updateWorldInfoList()).rejects.toThrow('offline');
    else expect(await f.updateWorldInfoList()).toBe(false);
    expect(f.session.getSelectorSnapshot()).toBe(before);
    expect(state.world_names).toEqual(['A', 'B']);
    expect(state.selected_world_info).toEqual(['A']);
    expect(f.hide).not.toHaveBeenCalled();
});

test.each(['http', 'reject'])('confirmed deletion still cleans up references when list refresh fails: %s', async kind => {
    const session = createWorldInfoWorkbenchSession({ worldNames: ['A', 'B'], selectedWorldInfo: ['A'], loadWorldInfo: async () => ({ entries: {} }) });
    await session.selectWorldName('A');
    state.worldInfoCache.set('A', { entries: {} });
    const change = vi.fn();
    const characterWorld = { value: 'A', dispatchEvent: change };
    globalThis.document = { getElementById: () => characterWorld };
    const saveCharacter = vi.fn(), saveSettings = vi.fn();
    const sync = createWorldInfoBookSync({
        getRequestHeaders: () => ({}), getSelectedWorldInfoEditorName: () => session.getSelectedWorldName(),
        getWorldInfoWorkbenchSession: () => session,
        hideWorldEditor: async () => session.selectWorldName(''),
        setWorldInfoButtonClass: vi.fn(), getCurrentShellMenuType: () => 'edit',
        saveCharacterDebounced: saveCharacter, saveSettingsDebounced: saveSettings,
    });
    globalThis.fetch = vi.fn(async () => { if (kind === 'reject') throw new Error('offline'); return { ok: false }; });
    await expect(sync.flushDeletedWorldsFromUI(['A'])).resolves.toBeUndefined();
    expect(session.getSelectorSnapshot()).toEqual({ worldNames: ['B'], globalActiveNames: [], editorWorldName: '' });
    expect(state.world_names).toEqual(['B']);
    expect(state.worldInfoCache.has('A')).toBe(false);
    expect(characterWorld.value).toBe('');
    expect(change.mock.calls[0][0]).toMatchObject({ type: 'change', bubbles: true });
    expect(saveCharacter).toHaveBeenCalledTimes(1);
    expect(saveSettings).toHaveBeenCalledTimes(1);
});
