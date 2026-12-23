import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'vitest';
import { runInNewContext } from 'node:vm';
import { loadTsModule } from './helpers/load-ts-module.mjs';


test('temporary search sort selects once, respects manual choices, and restores persisted order on clear', async () => {
    const { updateCharacterSearchSort } = await loadTsModule('app/lib/workspace-drawer-service.ts');
    const search = { hidden: true, selected: false, dataset: { field: 'search', order: 'desc' } };
    const name = { hidden: false, selected: true, dataset: { field: 'name', order: 'asc' } };
    const recent = { hidden: false, selected: false, dataset: { field: 'date_last_chat', order: 'desc' } };
    const selector = { options: [search, name, recent] };
    const saved = { field: 'name', order: 'asc' };
    assert.equal(updateCharacterSearchSort(null, 'cafe', saved), false);
    assert.equal(updateCharacterSearchSort(selector, 'cafe', saved), true);
    assert.equal(search.hidden, false);
    assert.equal(search.selected, true);
    search.selected = false;
    recent.selected = true;
    assert.equal(updateCharacterSearchSort(selector, 'cafe', saved), false);
    assert.equal(recent.selected, true);
    assert.equal(updateCharacterSearchSort(selector, '', saved), false);
    assert.equal(search.hidden, true);
    assert.equal(name.selected, true);
    assert.equal(updateCharacterSearchSort(selector, '', saved), false);
});

test('sort command persists normal selections but not temporary search', () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/settings/power-user.ts', import.meta.url), 'utf8'));
    const start = source.indexOf('export function applyCharacterSortSelection(');
    assert.notEqual(start, -1, 'explicit sort command exists');
    const end = source.indexOf('\n}', start) + 2;
    const power_user = { sort_field: 'name', sort_order: 'asc', sort_rule: 'string' };
    let prints = 0, saves = 0, changes = 0;
    const command = runInNewContext(`(${source.slice(start, end).replace('export function', 'function')})`, {
        power_user, markCharacterSortChanged: () => changes++, printCharactersDebounced: () => prints++, requestSettingsSave: () => saves++,
    });
    command({ field: 'name', order: 'desc', rule: 'string' });
    assert.deepEqual(power_user, { sort_field: 'name', sort_order: 'desc', sort_rule: 'string' });
    command({ field: 'search' });
    assert.equal(power_user.sort_order, 'desc');
    assert.equal(prints, 2); assert.equal(saves, 2); assert.equal(changes, 1);
});

test('sort reads the selected temporary search option without jQuery, including before mount', () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/settings/power-user.ts', import.meta.url), 'utf8'));
    const start = source.indexOf('export function sortEntitiesList(');
    const end = source.indexOf('\n}', start) + 2;
    let searchSelected = false;
    const document = { querySelector: selector => {
        assert.equal(selector, '#emberdesk-react-character-sort option[data-field="search"]:checked');
        return searchSelected ? {} : null;
    } };
    const sort = runInNewContext(`(${source.slice(start, end).replace('export function', 'function')})`, {
        document, power_user: { sort_field: 'name', sort_order: 'asc' },
        entitiesFilter: { getScore: (_type, key) => key === 'character.a' ? 2 : 1 },
        FILTER_TYPES: { SEARCH: 'search' }, sortFunc: (a, b) => a.name.localeCompare(b.name),
    });
    const rows = [{ type: 'character', id: 'a', item: { name: 'A' } }, { type: 'character', id: 'b', item: { name: 'B' } }];
    sort(rows, false);
    assert.deepEqual(rows.map(row => row.id), ['a', 'b']);
    searchSelected = true;
    sort(rows, false);
    assert.deepEqual(rows.map(row => row.id), ['b', 'a']);
});
test('sort selection has no retired document-wide jQuery change owner', () => {
    const source = readFileSync(new URL('../app/lib/settings/power-user.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\.on\('change', '#character_sort_order'/);
});

test('visible React toolbar and programmatic bridge route sort through the same command', () => {
    const shell = readFileSync(new URL('../app/lib/characters/library-runtime.js', import.meta.url), 'utf8');
    const toolbar = readFileSync(new URL('../app/components/character-library/CharacterLibraryToolbar.tsx', import.meta.url), 'utf8');
    assert.match(toolbar, /applySortOption\(sortValue\)/);
    assert.match(shell, /verifyCharactersSearchSortRule\(\)/);
    assert.doesNotMatch(shell, /document\.getElementById\('character_sort_order'\)/);
    const start = shell.indexOf('function verifyCharactersSearchSortRule()');
    const end = shell.indexOf('\n}', start) + 2;
    const searchOwner = shell.slice(start, end);
    assert.match(searchOwner, /updateCharacterSearchSort\(selector, searchTerm/);
    assert.doesNotMatch(searchOwner, /searchOption\.(?:prop|attr|removeAttr)/);
});
