import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/world-info/world-info.ts', import.meta.url), 'utf8'), { mode: 'strip' });

test('runtime updates every chat lorebook button without jQuery', () => {
    const start = source.indexOf('const ensureWorldInfoRuntimeInitialized =');
    const end = source.indexOf('\nexport function rehydrateWorldInfoPanel', start);
    const toggles = [vi.fn(), vi.fn()];
    const context = {
        createWorldInfoRuntimeInitializer: options => options,
        document: { querySelectorAll: () => toggles.map(toggle => ({ classList: { toggle } })) },
        eventSource: {}, event_types: {}, getSortedEntries: () => {},
    };
    const options = runInNewContext(`(() => { ${source.slice(start, end)}; return ensureWorldInfoRuntimeInitialized; })()`, context);
    options.setChatWorldActive(true);
    options.setChatWorldActive(false);
    for (const toggle of toggles) expect(toggle.mock.calls).toEqual([['world_set', true], ['world_set', false]]);
});

test('opening a selected world only opens the drawer when needed', async () => {
    const start = source.indexOf('export async function openWorldInfoEditor(');
    const end = source.indexOf('\nexport const initWorldInfo', start);
    const open = vi.fn(async () => {});
    let isOpen = false;
    const context = {
        world_names: ['A'], selectWorldInfoEditorName: vi.fn(async () => true),
        document: { querySelector: () => ({ classList: { contains: () => isOpen } }) },
        getWorldInfoShell: () => ({ openWorldInfoPanel: open }), console,
    };
    const fn = runInNewContext(`(${source.slice(start, end).replace('export ', '')})`, context);
    expect(await fn('A')).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    isOpen = true;
    expect(await fn('A')).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(await fn('missing')).toBe(false);
});
