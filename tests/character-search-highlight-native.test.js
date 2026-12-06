import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('real search-sort update flashes its actual select node and stops the animation', () => {
    const utils = readFileSync(new URL('../public/scripts/utils.js', import.meta.url), 'utf8');
    const script = readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const classes = new Set(), properties = {};
    const select = { nodeType: 1, classList: { add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)) },
        style: { setProperty: (name, value) => { properties[name] = value; } }, get offsetWidth() { return 100; } };
    let interval, timeout; const clearInterval = jest.fn();
    const timerContext = { setInterval: fn => { interval = fn; return 1; }, setTimeout: fn => { timeout = fn; }, clearInterval };
    const utilStart = utils.indexOf('export function flashHighlight('), utilEnd = utils.indexOf('\n/**', utilStart);
    const flashHighlight = runInNewContext(`(${utils.slice(utilStart, utilEnd).replace('export ', '')})`, timerContext);
    const requestSync = jest.fn(), update = jest.fn(() => true);
    const context = { document: { getElementById: () => select }, entitiesFilter: { getFilterData: () => 'alice' }, FILTER_TYPES: { SEARCH: 'search' },
        optionsMenuModuleRef: { updateCharacterSearchSort: update }, power_user: { sort_field: 'name', sort_order: 'asc' },
        $: () => { throw new Error('search sort highlight must not use jQuery'); }, flashHighlight,
        updateCharacterLibraryToolbarStateOwner: jest.fn(), getSelectedCharacterLibrarySortValue: () => '1:name', syncReactCharacterLibraryToolbarState: requestSync };
    const start = script.indexOf('function verifyCharactersSearchSortRule()'), end = script.indexOf('\n}', start) + 2;
    const verify = runInNewContext(`(${script.slice(start, end)})`, context);
    verify(); expect(update).toHaveBeenCalledWith(select, 'alice', { field: 'name', order: 'asc' });
    expect(classes).toEqual(new Set(['flash', 'animated'])); expect(properties['--animation-duration']).toBe('2000ms');
    interval(); expect(classes).toEqual(new Set(['flash', 'animated'])); timeout();
    expect(classes.size).toBe(0); expect(properties['--animation-duration']).toBe(''); expect(clearInterval).toHaveBeenCalledWith(1);
    expect(requestSync).toHaveBeenCalledTimes(1);
});
