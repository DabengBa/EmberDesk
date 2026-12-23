import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

test('real search-sort update flashes its actual select node and stops the animation', () => {
    const utils = stripTypeScriptTypes(readFileSync(new URL('../app/lib/utils/dom.ts', import.meta.url), 'utf8'));
    const library = stripTypeScriptTypes(readFileSync(new URL('../app/lib/characters/library-runtime.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const classes = new Set(), properties = {};
    const select = { nodeType: 1, classList: { add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)) },
        style: { setProperty: (name, value) => { properties[name] = value; } }, get offsetWidth() { return 100; } };
    let interval, timeout; const clearInterval = vi.fn();
    const timerContext = { setInterval: fn => { interval = fn; return 1; }, setTimeout: fn => { timeout = fn; }, clearInterval };
    const utilStart = utils.indexOf('export function flashHighlight('), utilEnd = utils.indexOf('\nexport ', utilStart);
    const flashHighlight = runInNewContext(`(${utils.slice(utilStart, utilEnd).replace('export ', '')})`, timerContext);
    const requestSync = vi.fn(), update = vi.fn(() => true);
    const context = { document: { getElementById: () => select }, entitiesFilter: { getFilterData: () => 'alice' }, FILTER_TYPES: { SEARCH: 'search' },
        updateCharacterSearchSort: update, power_user: { sort_field: 'name', sort_order: 'asc' },
        $: () => { throw new Error('search sort highlight must not use jQuery'); }, flashHighlight,
        updateCharacterLibraryToolbarStateOwner: vi.fn(), getSelectedCharacterLibrarySortValue: () => '1:name', syncReactCharacterLibraryToolbarState: requestSync };
    const start = library.indexOf('function verifyCharactersSearchSortRule()'), end = library.indexOf('\n}', start) + 2;
    const verify = runInNewContext(`(${library.slice(start, end)})`, context);
    verify(); expect(update).toHaveBeenCalledWith(select, 'alice', { field: 'name', order: 'asc' });
    expect(classes).toEqual(new Set(['flash', 'animated'])); expect(properties['--animation-duration']).toBe('2000ms');
    interval(); expect(classes).toEqual(new Set(['flash', 'animated'])); timeout();
    expect(classes.size).toBe(0); expect(properties['--animation-duration']).toBe(''); expect(clearInterval).toHaveBeenCalledWith(1);
    expect(requestSync).toHaveBeenCalledTimes(1);
});
