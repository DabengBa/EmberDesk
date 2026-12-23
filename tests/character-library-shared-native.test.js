import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createAlternateGreetingsEditor } from '../app/lib/characters/authoring-ops.ts';
import { createCharacterListPublication } from '../app/lib/characters/character-list-publication.ts';
import { installCharacterLibrarySearch } from '../app/lib/characters/character-library-owner.ts';
import { createCharacterLibraryPanelBridge } from '../app/lib/characters/library-toolbar-state.ts';
import { createCharacterLibraryRuntimeDom } from '../app/lib/characters/library-runtime-dom.ts';

const authoringSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/characters/authoring-runtime.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const selectionSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/characters/authoring-selection.ts', import.meta.url), 'utf8'), { mode: 'strip' }).replace(/\nexport function /g, '\nfunction ') + '\nEND_SELECTION';
function bridgeFor(context) {
    return createCharacterLibraryPanelBridge({ globalObject: context.globalThis, documentObject: context.document,
        overlay: context.characterGroupOverlay, openFilePicker: context.openCharacterFilePicker,
        openExternalDialog: context.openCharacterLibraryExternalImportDialog,
        updateToolbarStateOwner: context.updateCharacterLibraryToolbarStateOwner, syncToolbarState: context.syncReactCharacterLibraryToolbarState });
}
function extractFrom(source, start, end, context) {
    const from = source.indexOf(start), to = source.indexOf(end, from);
    expect(from).toBeGreaterThanOrEqual(0); expect(to).toBeGreaterThan(from);
    return runInNewContext(`(${source.slice(from, to).replace(/\/\*\*[\s\S]*?\*\/\s*$/, '')})`, context);
}

test('React bulk toggle follows the live list class without jQuery', () => {
    let active = false;
    let list = { classList: { contains: name => name === 'bulk_select' && active } };
    const overlay = { browseState: vi.fn(), selectState: vi.fn() };
    const context = { globalThis: {}, document: { getElementById: () => list }, characterGroupOverlay: overlay,
        openCharacterFilePicker: vi.fn(), openExternalCharacterImport: vi.fn(),
        openCharacterLibraryExternalImportDialog: vi.fn(),
        $: () => { throw new Error('bulk toggle must not use jQuery'); } };
    const bridge = bridgeFor(context);
    bridge.toggleBulkEdit(); expect(overlay.selectState).toHaveBeenCalledTimes(1);
    active = true; bridge.toggleBulkEdit(); expect(overlay.browseState).toHaveBeenCalledTimes(1);
    list = null; bridge.toggleBulkEdit(); expect(overlay.selectState).toHaveBeenCalledTimes(2);
    context.characterGroupOverlay = null; bridgeFor({ ...context, globalThis: {} }).toggleBulkEdit(); expect(overlay.browseState).toHaveBeenCalledTimes(1);
});

test('React external-import command opens the declarative dialog state without loading a native mount', () => {
    const nativeOpen = vi.fn();
    const openDialog = vi.fn();
    const context = {
        globalThis: {},
        document: { getElementById: () => null, querySelector: () => null },
        openCharacterFilePicker: vi.fn(),
        openExternalCharacterImport: nativeOpen,
        openCharacterLibraryExternalImportDialog: openDialog,
        $: () => { throw new Error('external import must not use jQuery'); },
    };
    const bridge = bridgeFor(context);

    bridge.openExternalCharacterImport();
    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(nativeOpen).not.toHaveBeenCalled();
});

test('real favorite mirror updates selected and draft states without jQuery or input events', () => {
    const checkbox = new EventTarget(); checkbox.checked = false;
    const classes = new Set();
    const button = { classList: { toggle: (name, ...args) => (args.length ? args[0] : !classes.has(name)) ? classes.add(name) : classes.delete(name) } };
    const change = vi.fn(); checkbox.addEventListener('change', change);
    const context = { fav_ch_checked: false, document: { getElementById: id => id === 'fav_checkbox' ? checkbox : id === 'favorite_button' ? button : null },
        writeFavChChecked: value => { context.fav_ch_checked = value; },
        $: () => { throw new Error('favorite mirror must not use jQuery'); } };
    const update = extractFrom(selectionSource, 'function updateFavButtonState(', 'END_SELECTION', context);
    update(true); expect(context.fav_ch_checked).toBe(true); expect(checkbox.checked).toBe(true);
    expect(classes.has('fav_on')).toBe(true); expect(classes.has('fav_off')).toBe(false);
    update(false); expect(context.fav_ch_checked).toBe(false); expect(checkbox.checked).toBe(false);
    expect(classes.has('fav_on')).toBe(false); expect(classes.has('fav_off')).toBe(true); expect(change).not.toHaveBeenCalled();
    update('true'); expect(context.fav_ch_checked).toBe('true'); expect(checkbox.checked).toBe(true);
    expect(classes.has('fav_on')).toBe(true); expect(classes.has('fav_off')).toBe(false);
    context.document.getElementById = () => null; update(true); expect(context.fav_ch_checked).toBe(true);
});

test('created character navigation scrolls and highlights its React row without jQuery', async () => {
    let timer; const list = { scrollTop: 0, getBoundingClientRect: () => ({ top: 60 }) };
    const row = { parentElement: list, getBoundingClientRect: () => ({ top: 180 }) };
    const hit = { parentElement: row }, flash = vi.fn(), request = vi.fn();
    const context = { document: { querySelector: () => hit, querySelectorAll: () => [hit] }, characters: [],
        $: () => { throw new Error('created character highlight must not use jQuery'); },
        toastr: { success: vi.fn(), warning: vi.fn(), error: vi.fn() }, t: x => x.join(''),
        selectRightMenuWithAnimation: vi.fn(), clearTimeout: vi.fn(), setTimeout: fn => { timer = fn; return 1; },
        writeImportFlashTimeout: vi.fn(), importFlashTimeout: null,
        getEntitiesList: () => [{ item: { avatar: 'alice.png' } }], accountStorage: { getItem: () => '10' }, per_page_default: 10,
        createCharacterListEntitySnapshot: x => x, currentCharacterListEntitySnapshot: null, writeCurrentCharacterListEntitySnapshot: vi.fn(), requestCharacterListPage: request,
        waitUntilCondition: async fn => fn(), flashHighlight: flash, console };
    const info = extractFrom(selectionSource, 'function select_rm_info(', 'function select_rm_create(', context);
    info('char_create', 'alice.png'); timer(); await Promise.resolve();
    expect(request).toHaveBeenCalledWith(1); expect(list.scrollTop).toBe(120); expect(flash).toHaveBeenCalledWith(row, 5000);
});

test('create mode restores authoring mirrors and presentation without jQuery or field events', () => {
    const ids = ['delete_button_div', 'delete_button', 'export_button', 'world_button', 'create_button_label', 'create_button', 'rm_button_back', 'character_import_button', 'character_popup-button-h3', 'character_name_pole', 'description_textarea', 'character_world', 'creator_notes_textarea', 'creator_notes_spoiler', 'post_history_instructions_textarea', 'system_prompt_textarea', 'tags_textarea', 'creator_textarea', 'character_version_textarea', 'firstmessage_textarea', 'scenario_pole', 'depth_prompt_prompt', 'depth_prompt_depth', 'depth_prompt_role', 'character_json_data', 'avatar_div', 'avatar_load_preview', 'renameCharButton', 'name_div', 'form_create', 'set_character_world'];
    const elements = Object.fromEntries(ids.map(id => [id, Object.assign(new EventTarget(), { value: 'old', style: {}, dataset: {}, attributes: {}, classList: { add: vi.fn(), remove: vi.fn() }, setAttribute(key, value) { this.attributes[key] = String(value); } })]));
    const change = vi.fn(); for (const el of Object.values(elements)) { el.addEventListener('input', change); el.addEventListener('change', change); }
    const context = { document: { getElementById: id => elements[id] ?? null, querySelectorAll: () => [] },
        $: () => { throw new Error('create mirrors must not use jQuery'); }, selected_button: '',
        create_save: { name: 'Alice', description: undefined, world: 'W', creator_notes: 'notes', tags: ['a', 'b'], depth_prompt_depth: 0 },
        default_avatar: 'default.png', formatCreatorNotes: notes => `<b>${notes}</b>`, DOMPurify: { sanitize: html => html },
        setMenuType: vi.fn(), selectRightMenuWithAnimation: vi.fn(), writeFavChChecked: vi.fn(), setCharacterSelectionVisibility: vi.fn(),
        setWorldInfoButtonClass: vi.fn(), updateFavButtonState: vi.fn(), checkEmbeddedWorld: vi.fn() };
    extractFrom(selectionSource, 'function select_rm_create(', 'function updateFavButtonState(', context)({ switchMenu: false });
    expect(elements.character_name_pole.value).toBe('Alice'); expect(elements.description_textarea.value).toBe('');
    expect(elements.tags_textarea.value).toBe('a,b'); expect(elements.depth_prompt_depth.value).toBe('0');
    expect(elements.character_world.value).toBe('W'); expect(elements.creator_notes_spoiler.innerHTML).toBe('<b>notes</b>');
    expect(elements.delete_button.style.display).toBe('none'); expect(elements.avatar_div.style.display).toBe('flex');
    expect(elements.avatar_load_preview.attributes.src).toBe('default.png'); expect(elements.form_create.attributes.actiontype).toBe('createcharacter');
    expect(elements.name_div.classList.remove).toHaveBeenCalledWith('displayNone'); expect(elements.name_div.classList.add).toHaveBeenCalledWith('displayBlock');
    expect(change).not.toHaveBeenCalled();
});

test('React search bridge feeds the actual input handler and debounce without jQuery input access', () => {
    class Input extends EventTarget { constructor() { super(); this.value = ''; this.attributes = {}; } setAttribute(key, value) { this.attributes[key] = value; } }
    const input = new Input(), status = { hidden: true };
    const noop = { on: vi.fn(), toggle: vi.fn(), toggleClass: vi.fn() };
    let pending;
    const filter = { setFilterData: vi.fn() }, owner = vi.fn(), sync = vi.fn();
    const context = { globalThis: {}, HTMLInputElement: Input, Event, document: { getElementById: id => id === 'emberdesk-react-character-search' ? input : null, querySelector: selector => selector === '[data-character-library-command="search-status"]' ? status : null },
        openCharacterFilePicker: vi.fn(), openExternalCharacterImport: vi.fn(),
        openCharacterLibraryExternalImportDialog: vi.fn(),
        $: selector => { if (selector === '#emberdesk-react-character-search' || selector === '#character-library-search-status') throw new Error('React search input must not use jQuery'); return noop; },
        debounce: fn => value => { pending = () => fn(value); }, entitiesFilter: filter, FILTER_TYPES: { SEARCH: 'search' },
        updateCharacterLibraryToolbarStateOwner: owner, syncReactCharacterLibraryToolbarState: sync,
        eventSource: { on: vi.fn() }, event_types: { APP_READY: 'ready' } };
    installCharacterLibrarySearch({ document: context.document, scope: context.globalThis, debounce: context.debounce,
        applyFilter: value => filter.setFilterData('search', value) });
    const bridge = bridgeFor(context);
    bridge.applySearchQuery('alice'); expect(owner).toHaveBeenCalledWith({ searchQuery: 'alice' });
    expect(input.attributes['aria-busy']).toBe('true'); expect(status.hidden).toBe(false); expect(sync).toHaveBeenCalledTimes(1);
    expect(filter.setFilterData).not.toHaveBeenCalled(); pending(); expect(filter.setFilterData).toHaveBeenCalledWith('search', 'alice');
    expect(input.attributes['aria-busy']).toBe('false'); expect(status.hidden).toBe(true);
    bridge.applySearchQuery('alice'); expect(sync).toHaveBeenCalledTimes(1);
});


test('React list and toolbar snapshots read the live bulk class without jQuery', () => {
    let active = false;
    const list = { classList: { contains: name => name === 'bulk_select' && active } };
    const context = {
        document: { getElementById: id => id === 'rm_print_characters_block' ? list : null, querySelector: () => null },
        $: () => { throw new Error('bulk class read must not use jQuery'); },
        characterGroupOverlay: { selectedCharacters: [1] }, enrichCharacterLibraryPageEntities: x => x,
        currentCharacterListEntitySnapshot: null,
        CHARACTER_LIST_PAGE_SIZE_OPTIONS: [10], getCharacterListPaginationRangeLabel: () => '',
        entitiesFilter: { hasAnyFilter: () => false }, this_chid: 0,
        getCharacterLibraryToolbarSearchQuery: () => '', getCharacterLibraryToolbarSortValue: () => '',
        getCharacterLibrarySortOptions: () => [], createCharacterTagFilterViewState: () => ({}),
    };
    const { createPanelStateSnapshot: panel, createToolbarStateSnapshot: toolbar } = createCharacterLibraryRuntimeDom({
        documentObject: context.document, globalObject: {}, overlay: context.characterGroupOverlay,
        currentSnapshot: () => context.currentCharacterListEntitySnapshot, entitiesFilter: context.entitiesFilter,
        getActiveCharacterId: () => context.this_chid, getToolbarSearchQuery: context.getCharacterLibraryToolbarSearchQuery,
        getToolbarSortValue: context.getCharacterLibraryToolbarSortValue, getSortOptions: context.getCharacterLibrarySortOptions,
        createCharacterTagFilterViewState: context.createCharacterTagFilterViewState,
    });
    const args = { listElement: list, pageEntities: [], renderPlan: {}, currentPage: 1, pageSize: 10 };
    expect(panel(args).bulkMode).toBe(false); expect(toolbar().isBulkEdit).toBe(false);
    active = true;
    expect(panel(args).bulkMode).toBe(true); expect(toolbar().isBulkEdit).toBe(true);
    context.document.getElementById = () => null;
    expect(panel(args).bulkMode).toBe(false); expect(toolbar().isBulkEdit).toBe(false);
});

test('authoring popup draft reads the world mirror, fallbacks and greetings without jQuery', () => {
    const field = { value: 'World A' };
    const context = { document: { getElementById: () => field }, $: () => { throw new Error('world mirror must not use jQuery'); },
        getCurrentCharacterAuthoringMode: () => 'edit', getCurrentCharacterAuthoringSource: () => ({ data: { alternate_greetings: ['hi'], extensions: { world: 'Fallback' } } }),
        create_save: { alternate_greetings: [], world: 'Draft' } };
    const sync = extractFrom(authoringSource, 'function syncAuthoringDraftFromPopups(', 'async function reopenCharacterAuthoringAfterLegacyPopup(', context);
    const draft = {}; sync(draft);
    expect(draft.characterWorld).toBe('World A'); expect(draft.alternateGreetings).toEqual(['hi']);
    field.value = ''; sync(draft); expect(draft.characterWorld).toBe('Fallback');
    context.document.getElementById = () => null; sync(draft); expect(draft.characterWorld).toBe('Fallback');
});

test('create mode restores the world mirror without emitting events', () => {
    const field = new EventTarget(); field.value = 'old'; const event = vi.fn();
    field.addEventListener('input', event); field.addEventListener('change', event);
    const chain = new Proxy({}, { get: () => () => chain });
    const context = { document: { getElementById: id => id === 'character_world' ? field : null, querySelectorAll: () => [] },
        $: selector => { if (selector === '#character_world') throw new Error('world restore must not use jQuery'); return chain; },
        selected_button: '', create_save: { world: 'Story' }, default_avatar: '', formatCreatorNotes: () => '',
        setMenuType: vi.fn(), selectRightMenuWithAnimation: vi.fn(), writeFavChChecked: vi.fn(),
        setWorldInfoButtonClass: vi.fn(), updateFavButtonState: vi.fn(), checkEmbeddedWorld: vi.fn(), setCharacterSelectionVisibility: vi.fn() };
    const create = extractFrom(selectionSource, 'function select_rm_create(', 'function updateFavButtonState(', context);
    create({ switchMenu: false });
    expect(field.value).toBe('Story'); expect(event).not.toHaveBeenCalled();
    context.create_save.world = undefined; create({ switchMenu: false }); expect(field.value).toBe('');
});

test('delete reconcile passes the live bulk class to its page plan without jQuery', async () => {
    const list = { classList: { contains: key => key === 'bulk_select' } };
    const plan = vi.fn(() => ({ mode: 'fallback' }));
    const reconcile = createCharacterListPublication({
        characters: [],
        entitiesFilter: { hasAnyFilter: () => false },
        getState: () => ({ saveCharactersPage: 1 }),
        getDeleteState: () => ({ currentGeneration: 0, isDeleteInProgress: false }),
        accountStorage: { getItem: () => '10' },
        pageSizeOptions: [10, 25, 50],
        createEntitySnapshot: () => ({}),
        getEntitiesList: () => [],
        createDeleteReconcilePlan: plan,
        getListElement: () => list,
        isBogusFolderOpen: () => false,
        logWarn: vi.fn(),
    }).reconcileCharacterListAfterDelete;
    expect(await reconcile({ beforeSnapshot: {}, deletedAvatars: [] })).toBe(false);
    expect(plan).toHaveBeenCalledWith(expect.objectContaining({ isBulkEdit: true }));
});

test('greetings popup edits a draft, reorders and commits without jQuery', async () => {
    class Node extends EventTarget {
        constructor() { super(); this.children = []; this.style = {}; this.dataset = {}; this.value = ''; this.textContent = ''; this.scrollHeight = 123; this.scrollTop = 0; this.parts = {}; }
        append(child) { this.children.push(child); }
        querySelector(selector) {
            const match = selector.match(/^\.alternate_greeting\[data-index="(\d+)"\]$/);
            if (match) return (this.parts['.alternate_greetings_list']?.children ?? this.children).find(child => child.dataset.index === match[1]) ?? null;
            return this.parts[selector] ?? null;
        }
        querySelectorAll(selector) { return selector === '.alternate_greetings_list .alternate_greeting' ? this.parts['.alternate_greetings_list'].children : []; }
        setAttribute(key, value) { if (key === 'data-index') this.dataset.index = String(value); else this[key] = String(value); }
    }
    const makeRoot = () => { const node = new Node(); for (const key of ['.alternate_greetings_list', '.alternate_grettings_hint', '.add_alternate_greeting']) node.parts[key] = new Node(); return node; };
    const makeRow = () => { const node = new Node(); for (const key of ['.alternate_greeting_text', '.editor_maximize', '.greeting_index', '.delete_alternate_greeting', '.move_up_alternate_greeting', '.move_down_alternate_greeting']) node.parts[key] = new Node(); return node; };
    let root, instance; const create_save = { alternate_greetings: ['first', 'second'] };
    class Popup { constructor(content, _type, _value, options) { root = content; this.options = options; instance = this; } show() {} async complete(result) { this.result = result; await this.options.onClose(this); } }
    const context = { document: { querySelector: selector => selector === '.open_alternate_greetings' ? { dataset: { chid: '-1' } } : selector === '#alternate_greetings_template .alternate_grettings' ? { cloneNode: makeRoot } : selector === '#alternate_greeting_form_template .alternate_greeting' ? { cloneNode: makeRow } : null },
        $: () => { throw new Error('greetings popup must not use jQuery'); }, menu_type: 'create', create_save, characters: {}, Popup,
        POPUP_TYPE: { TEXT: 1, CONFIRM: 2 }, POPUP_RESULT: { AFFIRMATIVE: 1 }, t: strings => strings.join(''), callGenericPopup: vi.fn() };
    context.unshallowCharacter = vi.fn(async () => {}); context.createOrEditCharacter = vi.fn(async () => {});
    const openAlternateGreetings = createAlternateGreetingsEditor({
        ...context,
        getCharactersList: () => context.characters ?? [],
        getMenuType: () => context.menu_type,
        getCreateSave: () => context.create_save ?? {},
    });
    await openAlternateGreetings();
    const list = root.parts['.alternate_greetings_list'];
    expect(list.children).toHaveLength(2); expect(root.parts['.alternate_grettings_hint'].style.display).toBe('none');
    const first = list.children[0], second = list.children[1];
    first.parts['.alternate_greeting_text'].value = 'edited';
    first.parts['.alternate_greeting_text'].dispatchEvent(new Event('input'));
    second.parts['.move_up_alternate_greeting'].dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    expect(first.parts['.alternate_greeting_text'].value).toBe('second');
    expect(second.parts['.alternate_greeting_text'].value).toBe('edited');
    root.parts['.add_alternate_greeting'].dispatchEvent(new Event('click'));
    expect(list.children).toHaveLength(3); expect(list.scrollTop).toBe(123);
    expect(create_save.alternate_greetings).toEqual(['first', 'second']);
    instance.result = 1; await instance.options.onClose(instance);
    expect(create_save.alternate_greetings).toEqual(['second', 'edited', '']);

    await openAlternateGreetings();
    root.parts['.alternate_greetings_list'].children[0].parts['.alternate_greeting_text'].value = 'cancelled';
    root.parts['.alternate_greetings_list'].children[0].parts['.alternate_greeting_text'].dispatchEvent(new Event('input'));
    instance.result = 0; await instance.options.onClose(instance);
    expect(create_save.alternate_greetings).toEqual(['second', 'edited', '']);

    context.menu_type = 'edit'; context.characters['17'] = { data: { alternate_greetings: ['A', 'B'] } };
    context.document.querySelector = selector => selector === '.open_alternate_greetings' ? { dataset: { chid: '17' } } : selector === '#alternate_greetings_template .alternate_grettings' ? { cloneNode: makeRoot } : selector === '#alternate_greeting_form_template .alternate_greeting' ? { cloneNode: makeRow } : null;
    context.callGenericPopup.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await openAlternateGreetings(); expect(context.unshallowCharacter).toHaveBeenCalledWith('17');
    const deleteButton = root.parts['.alternate_greetings_list'].children[0].parts['.delete_alternate_greeting'];
    deleteButton.dispatchEvent(new Event('click', { cancelable: true })); await new Promise(resolve => setImmediate(resolve));
    expect(context.characters['17'].data.alternate_greetings).toEqual(['A', 'B']);
    deleteButton.dispatchEvent(new Event('click', { cancelable: true })); await new Promise(resolve => setImmediate(resolve));
    expect(context.characters['17'].data.alternate_greetings).toEqual(['B']);
    expect(context.createOrEditCharacter).toHaveBeenCalledTimes(1);
    expect(root.parts['.alternate_greetings_list'].children).toHaveLength(1);
});
