import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const rightNav = read('app/components/right-nav/RightNavPanel.tsx');
const toolbar = read('app/components/character-library/CharacterLibraryToolbar.tsx');
const workspacePanel = read('app/components/workspace/WorkspaceCharacterLibraryPanel.tsx');
const library = read('app/lib/characters/library-runtime.ts');
const librarySearchPerf = read('app/lib/characters/library-search-perf.ts');
const libraryToolbar = stripTypeScriptTypes(read('app/lib/characters/library-toolbar-state.ts'), { mode: 'strip' });
const libraryDom = read('app/lib/characters/library-runtime-dom.ts');
const bulkOverlay = read('app/lib/characters/bulk-edit/BulkEditOverlay.ts');
const bulkMenu = read('app/lib/characters/bulk-edit/menu.ts');
const bulkEdit = read('app/lib/characters/bulk-edit/bulk-edit.ts');
const powerUser = read('app/lib/settings/power-user.ts');
const tags = read('app/lib/tags/index.ts');
const lifecycle = read('app/lib/characters/character-lifecycle-service.ts');
const importExport = read('app/lib/characters/import-export.ts');
const perfRunner = read('scripts/interaction-performance-runner.mjs');

const legacyIds = [
    'rm_button_bar',
    'rm_buttons_container',
    'character_sort_order',
    'rm_button_search',
    'bulkEditButton',
    'bulkSelectionHint',
    'bulkSelectedCount',
    'bulkSelectAllButton',
    'bulkDeleteButton',
    'form_character_search_form',
    'character_search_bar',
    'character_search_status',
];

test('right nav no longer renders the duplicate character toolbar/search markup', () => {
    for (const id of legacyIds) {
        expect(rightNav).not.toContain(`id="${id}"`);
    }
    expect(workspacePanel).not.toContain('#rm_button_search');
});

test('the visible React toolbar owns search, sort and bulk command hooks', () => {
    expect(toolbar).toContain('id="emberdesk-react-character-search"');
    expect(toolbar).toContain('id="emberdesk-react-character-sort"');
    expect(toolbar).toContain('data-character-library-command={command}');
    expect(toolbar).toContain('data-character-library-command="search-status"');
    expect(toolbar).toContain('command="bulk-toggle"');
    expect(toolbar).toContain('command="bulk-select-all"');
    expect(toolbar).toContain('command="bulk-delete"');
    expect(toolbar).toContain('id="rm_buttons_container"');
    expect(toolbar).toContain('data-field={sort.field}');
});

test('runtime consumers resolve toolbar controls through current owner hooks', () => {
    const searchInit = read('app/lib/characters/character-library-owner.ts');
    expect(searchInit).toContain('export function installCharacterLibrarySearch(');
    expect(read('app/lib/workspace-startup-orchestrator.ts')).toContain('installCharacterLibrarySearch(');
    expect(library).not.toContain('function initCharacterSearch()');
    const perfStart = librarySearchPerf.indexOf('async function measureCharacterSearchForPerf(');
    const perfSearch = librarySearchPerf.slice(perfStart, librarySearchPerf.indexOf('\n    };', perfStart) + 7);
    for (const id of ['form_character_search_form', 'rm_button_search', 'character_search_status', 'character_search_bar', '[\'character\', \'search\', \'bar\']']) {
        expect(searchInit).not.toContain(id);
        expect(perfSearch).not.toContain(id);
    }
    for (const id of ['character_search_bar', 'character_sort_order']) {
        expect(library).not.toContain(`'${id}'`);
        expect(powerUser).not.toContain(`'${id}'`);
        expect(tags).not.toContain(`'${id}'`);
        expect(lifecycle).not.toContain(`'${id}'`);
        expect(importExport).not.toContain(`'${id}'`);
    }
    expect(libraryDom).toContain('\'emberdesk-react-character-search\'');
    expect(library).toContain('\'emberdesk-react-character-sort\'');
    expect(bulkMenu).toContain('[data-character-library-command="bulk-toggle"]');
    expect(bulkOverlay).not.toContain('getElementById(\'bulkEditButton\')');
    expect(bulkEdit).not.toContain('getElementById(\'bulkEditButton\')');
    expect(bulkEdit).not.toContain('getElementById(\'bulkSelectAllButton\')');
    expect(bulkEdit).not.toContain('getElementById(\'bulkDeleteButton\')');
    expect(perfRunner).not.toContain('\'#form_character_search_form\'');
    expect(perfRunner).not.toContain('\'#rm_button_search\'');
});

test('sort helpers read sort metadata from the React owner select', () => {
    const option = (field, order, rule, hidden = false) => ({ dataset: { field, order, rule }, hidden, textContent: field });
    const options = [option('search', 'desc', '', true), option('name', 'desc', '')];
    const selector = { options, selectedOptions: [options[1]], selectedIndex: 1 };
    const from = libraryToolbar.indexOf('function formatSortOptionValue(');
    const to = libraryToolbar.indexOf('export function createCharacterLibraryToolbarState(', from);
    expect(from).toBeGreaterThanOrEqual(0);
    expect(to).toBeGreaterThan(from);
    const context = {
        document: {
            getElementById: (id) => id === 'emberdesk-react-character-sort' ? selector : null,
            querySelectorAll: (id) => id === '#emberdesk-react-character-sort option' ? options : [],
        },
    };
    const helpers = runInNewContext(`(() => {
${libraryToolbar.slice(from, to)}
${libraryToolbar.slice(to).replaceAll('export function', 'function')}
const owner = createCharacterLibraryToolbarState({ documentObject: document });
return { getCharacterLibrarySortOptions: owner.getSortOptions, getSelectedCharacterLibrarySortValue: owner.getSelectedSortValue };
})()`, context);
    expect(helpers.getCharacterLibrarySortOptions()).toEqual([
        { value: '0:search:desc:', label: 'search', hidden: true },
        { value: '1:name:desc:', label: 'name', hidden: false },
    ]);
    expect(helpers.getSelectedCharacterLibrarySortValue()).toBe('1:name:desc:');
});
