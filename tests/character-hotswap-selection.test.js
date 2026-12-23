import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

test('hotswap selection reads native identity and ignores disabled or non-primary clicks', async () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/dom/RossAscends-mods.ts', import.meta.url), 'utf8'));
    const start = source.indexOf('export async function favsToHotswap()');
    const end = source.indexOf('\n// changes input bar', start);
    const listeners = [];
    const nodes = ['7', null].map(id => ({ getAttribute: () => id, addEventListener: (_type, handler) => listeners.push(handler) }));
    const container = { querySelectorAll: () => nodes };
    const selectCharacterById = vi.fn(), setActiveCharacter = vi.fn(), saveSettingsDebounced = vi.fn();
    const context = { document: { querySelectorAll: () => [container] },
        getEntitiesList: () => [{ type: 'character', item: { fav: true } }],
        buildAvatarList: vi.fn(), selectCharacterById, setActiveCharacter, requestSettingsSave: saveSettingsDebounced,
        $: () => { throw new Error('hotswap selection must not use jQuery'); } };
    const refresh = runInNewContext(`(${source.slice(start, end).replace('export ', '')})`, context);
    await refresh();
    listeners[0]({ button: 0 });
    listeners[1]({ button: 0 });
    listeners[0]({ button: 2 });
    nodes[0].disabled = true;
    listeners[0]({ button: 0 });
    expect(selectCharacterById).toHaveBeenCalledTimes(2);
    expect(selectCharacterById.mock.calls[0][0]).toBe(7);
    expect(Number.isNaN(selectCharacterById.mock.calls[1][0])).toBe(true);
    expect(setActiveCharacter).toHaveBeenCalledTimes(2);
    expect(saveSettingsDebounced).toHaveBeenCalledTimes(2);
});
