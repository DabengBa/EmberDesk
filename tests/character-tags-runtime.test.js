import { expect, vi, test } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { createRuntimeSettingsPersistence } from '../app/lib/settings/runtime-settings-persistence.ts';
import { createSettingsWriteOwner } from '../app/lib/settings-write-owner.ts';

globalThis.$ = vi.fn(() => ({ children: () => ({ each: vi.fn() }) }));
vi.doMock('../app/lib/notifications.ts', () => ({ default: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

vi.doMock('../app/lib/events.ts', () => ({ eventSource: { on: vi.fn(), makeFirst: vi.fn() }, event_types: { CHARACTER_DUPLICATED: 'duplicated', CHAT_CHANGED: 'chat' } }));
vi.doMock('../app/lib/characters/filters.ts', () => {
    const FILTER_STATES = Object.fromEntries(['SELECTED', 'EXCLUDED', 'UNDEFINED'].map(key => [key, { key, class: key.toLowerCase() }]));
    const stateKey = state => typeof state === 'string' ? state : Object.keys(FILTER_STATES).find(key => FILTER_STATES[key] === state);
    return { FILTER_TYPES: { TAG: 'tag', FAV: 'fav' }, FILTER_STATES, DEFAULT_FILTER_STATE: 'UNDEFINED', isFilterState: (a, b) => stateKey(a) === stateKey(b), FilterHelper: class {} };
});
vi.doMock('../app/lib/utils/utils.ts', () => ({ download: vi.fn(), parseJsonFile: vi.fn(), loadFileToDocument: vi.fn().mockResolvedValue(undefined), uuidv4: () => 'id', equalsIgnoreCaseAndAccents: (a, b) => a.toLowerCase() === b.toLowerCase(), includesIgnoreCaseAndAccents: vi.fn(), removeFromArray: (items, item) => { const index = items.indexOf(item); if (index === -1) return false; items.splice(index, 1); return true; }, getFreeName: vi.fn(), findChar: vi.fn(), escapeHtml: x => x }));
vi.doMock('../app/lib/settings/power-user.ts', () => ({ power_user: { tag_sort_mode: 'manual' } }));
vi.doMock('../app/lib/workspace/popup-panels.ts', () => ({ getDeclarativePopupPanelsActivation: () => 1, isDeclarativePopupPanelsActivationCurrent: () => true }));
const popupMock = { POPUP_RESULT: { AFFIRMATIVE: 1, NEGATIVE: 0, CANCELLED: null }, POPUP_TYPE: { CONFIRM: 1, TEXT: 1 }, Popup: vi.fn(), callGenericPopup: vi.fn() };
const workspacePanelsMock = { publishTagManagementProps: vi.fn() };
vi.doMock('../app/lib/dialogs/popup.ts', () => popupMock);
vi.doMock('../app/lib/tags/tag-color-picker.ts', () => ({}));
vi.doMock('../app/workspace-panels.tsx', () => workspacePanelsMock);
vi.doMock('../app/lib/keyboard.ts', () => ({ INTERACTABLE_CONTROL_CLASS: 'interactable' }));
vi.doMock('../app/lib/templates.ts', () => ({ renderTemplateFragment: vi.fn() }));
vi.doMock('../app/lib/i18n/runtime.ts', () => ({ t: parts => parts.join(''), translate: x => x }));
vi.doMock('../app/lib/account-storage.ts', () => ({ accountStorage: { getItem: vi.fn(() => null), setItem: vi.fn() } }));
vi.doMock('../app/lib/workspace/panels-bridge.ts', () => ({ loadWorkspacePanelsModule: vi.fn() }));

const { registerCharacterTagsShellContext: rawRegisterCharacterTagsShellContext } = await import('../app/lib/tags/shell-context.ts');
const registerCharacterTagsShellContext = context => {
    const state = context?.state ?? {};
    if (!('power_user' in state)) {
        Object.defineProperty(state, 'power_user', { value: { tag_sort_mode: 'manual' }, configurable: true, enumerable: true });
    }
    return rawRegisterCharacterTagsShellContext({ ...popupMock, ...context, state });
};
const tags = await import('../app/lib/tags/index.ts');
const messageTagRuntime = globalThis[Symbol.for('emberdesk.messageTagRuntime')];

test('React message rows own live character tag attributes while legacy projection leaves them alone', async () => {
    const original = { document: globalThis.document, window: globalThis.window };
    const { Button, CheckboxInput, Stack, Text, TextArea } = await import('@astryxdesign/core');
    const readChildren = vi.fn(() => { throw new Error('React-owned messages must not be mutated'); });
    const chat = { dataset: { reactMainChatOwner: 'react' }, get children() { return readChildren(); } };
    globalThis.document = { getElementById: id => id === 'chat' ? chat : null };
    globalThis.window = { location: { origin: 'https://example.test' } };
    registerCharacterTagsShellContext({ state: { characters: [{ avatar: 'a b.png' }] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
    const req = createRequire(new URL('../package.json', import.meta.url));
    const { transformWithOxc } = await import('vite');
    const source = fs.readFileSync(new URL('../app/components/main-chat/MainChatMessageRow.tsx', import.meta.url), 'utf8');
    const fragmentsSource = fs.readFileSync(new URL('../app/components/main-chat/message-row-presentation.ts', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('../app/components/main-chat/MainChatMessageRowFragments.tsx', import.meta.url), 'utf8');
    const compiled = (await transformWithOxc(source, 'MainChatMessageRow.tsx', { jsx: { runtime: 'automatic' } })).code
        .replace(/^import .*;\s*$/gm, '').replace('export const MainChatMessageRow =', 'const MainChatMessageRow =');
    const compiledFragments = (await transformWithOxc(fragmentsSource, 'MainChatMessageRowFragments.tsx', { jsx: { runtime: 'automatic' } })).code
        .replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
    const module = { exports: {} };
    const bulk = { subscribe: () => () => {}, getSnapshot: () => ({ active: false, selected: null }) };
    const imports = {
        '../../lib/i18n/index.ts': { translate: x => x, useTranslated: () => {} },
        '../../lib/frontend-frames': { useFrontendFrames: () => {} },
        '../../lib/dialogue-service': { getWorkspaceBulkDeleteController: () => bulk },
    };
    const React = req('react');
    const { jsx: _jsx, jsxs: _jsxs } = req('react/jsx-runtime');
    const { Suspense, lazy, memo, useEffect, useLayoutEffect, useRef, useState } = React;
    const useSyncExternalStore = (subscribe, getSnapshot, getServerSnapshot = getSnapshot) => React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    const { translate, useTranslated } = imports['../../lib/i18n/index.ts'];
    const { useFrontendFrames } = imports['../../lib/frontend-frames'];
    const { getWorkspaceBulkDeleteController } = imports['../../lib/dialogue-service'];
    const DOMPurify = req('dompurify');
    const stylex = { props: () => ({ className: '' }) };
    const AppIcon = () => null;
    new Function('module', 'Suspense', 'lazy', 'memo', 'useEffect', 'useLayoutEffect', 'useRef', 'useState', 'useSyncExternalStore', 'DOMPurify', 'Button', 'CheckboxInput', 'Stack', 'Text', 'TextArea', 'AppIcon', 'translate', 'useTranslated', 'useFrontendFrames', 'getWorkspaceBulkDeleteController', 'stylex', 'm3ChatStyles', '_jsx', '_jsxs', `${compiledFragments}\n${compiled}\nmodule.exports = { MainChatMessageRow };`)(module, Suspense, lazy, memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, DOMPurify, Button, CheckboxInput, Stack, Text, TextArea, AppIcon, translate, useTranslated, useFrontendFrames, getWorkspaceBulkDeleteController, stylex, {}, _jsx, _jsxs);
    const { renderToStaticMarkup } = req('react-dom/server');
    const message = { id: '0', uid: 'u', role: 'character', name: 'Alice', avatarUrl: '/thumbnail?file=a%20b.png', rootClassNames: [], state: 'finalized' };
    const render = () => renderToStaticMarkup(React.createElement(module.exports.MainChatMessageRow, { message }));
    try {
        tags.loadTagsSettings({ tags: [{ id: 't', name: 'Café, au lait' }], tag_map: { 'a b.png': ['t'] } });
        expect(render()).toContain('data-char-tags="Café  au lait"');
        expect(render()).toContain('data-char-tag-cafe-au-lait=""');
        const runtime = globalThis[Symbol.for('emberdesk.messageTagRuntime')];
        const notify = vi.fn(); const unsubscribe = runtime.subscribe(notify);
        tags.createTagManagementRuntime().commands.renameTag('t', 'Renamed');
        expect(notify).toHaveBeenCalled();
        expect(render()).toContain('data-char-tag-renamed=""');
        expect(render()).not.toContain('data-char-tag-cafe-au-lait');
        message.avatarUrl = '/thumbnail?file=other.png';
        expect(render()).not.toContain('data-char-tags=');
        notify.mockClear();
        tags.loadTagsSettings({ tags: [{ id: 'x', name: 'Élite' }, { id: 'y', name: 'Elite' }, { id: 'z', name: '!!!' }], tag_map: { 'force.png': ['x', 'y', 'z', 'missing'] } });
        expect(notify).toHaveBeenCalledTimes(1);
        message.avatarUrl = '/thumbnail?file=force.png';
        const forceMarkup = render();
        expect(forceMarkup).toContain('data-char-tags="Élite,Elite,!!!"');
        expect(forceMarkup.match(/data-char-tag-elite=/g)).toHaveLength(1);
        expect(forceMarkup).not.toContain('data-char-tag-="');
        message.avatarUrl = '/user-avatar.png';
        expect(render()).not.toContain('data-char-tags=');
        unsubscribe();
        notify.mockClear();
        tags.loadTagsSettings({ tags: [], tag_map: {} });
        expect(notify).not.toHaveBeenCalled();
        expect(() => tags.applyCharacterTagsToMessageDivs()).not.toThrow();
        expect(readChildren).not.toHaveBeenCalled();
    } finally { globalThis.document = original.document; globalThis.window = original.window; }
});

test('React folder bridge opens nested folders and backs out via the real tag model without jQuery', () => {
    const source = fs.readFileSync(new URL('../app/lib/characters/library-toolbar-state.ts', import.meta.url), 'utf8');
    const start = source.indexOf('export function createCharacterLibraryPanelBridge(');
    const end = source.length;
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const model = { tag: { selected: [], excluded: [] } };
    const helper = { getFilterData: key => model[key], setFilterData: (key, value) => { model[key] = value; } };
    registerCharacterTagsShellContext({ state: { entitiesFilter: helper, characters: [] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
    tags.loadTagsSettings({ tags: [{ id: '1', name: 'One', folder_type: 'CLOSED' }, { id: '2', name: 'Two', folder_type: 'CLOSED' }], tag_map: {} });
    const ports = {
        globalObject: { __emberDeskCharacterLibraryPanelBridge: null },
        documentObject: { getElementById: () => null, querySelector: () => null },
        cssObject: {},
        overlay: null,
        entitiesFilterBridge: helper,
        filterStates: {},
        sortDefinitionsForApply: () => [],
        sortOptionValue: () => '',
        updateToolbarStateOwner: vi.fn(),
        syncToolbarState: vi.fn(),
        applyCharacterSortSelectionFn: vi.fn(),
        selectCharacterByIdFn: vi.fn(),
        chooseBogusFolderFn: tags.chooseBogusFolder,
        clearAllFiltersFn: vi.fn(),
        openFilePicker: vi.fn(),
        openExternalDialog: vi.fn(),
        runCharacterNavigation: vi.fn(),
        requestPage: vi.fn(),
        pageSizeOptions: [],
        accountStorageBridge: {},
        currentEntities: () => [],
        currentSnapshot: () => ({}),
        setTagFilterStateFn: vi.fn(),
        cycleTagFilterStateFn: vi.fn(),
        openCharacterTagManagerFn: vi.fn(),
        runTagFilterActionFn: vi.fn(),
        perPageDefault: 50,
    };
    const bridgeModuleSource = stripTypeScriptTypes(source, { mode: 'strip' }).replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
    const createBridge = vm.runInNewContext(`${bridgeModuleSource}\ncreateCharacterLibraryPanelBridge;`, {
        $: () => { throw new Error('React folder bridge must not use jQuery'); },
    });
    const bridge = createBridge(ports);
    bridge.onOpenFolder(1);
    bridge.onOpenFolder('2');
    expect(model.tag.selected).toEqual(['1', '2']);
    bridge.onBackFolder();
    expect(model.tag.selected).toEqual(['1']);
    bridge.onBackFolder();
    expect(model.tag.selected).toEqual([]);
    bridge.onBackFolder();
    expect(model.tag.selected).toEqual([]);
});

test('the actual React folder row renders and opens through its bridge without a legacy folder renderer', async () => {
    const { transformWithOxc } = await import('vite');
    const source = fs.readFileSync(new URL('../app/components/character-library/CharacterLibraryFolderRow.tsx', import.meta.url), 'utf8');
    const compiled = (await transformWithOxc(source, 'CharacterLibraryFolderRow.tsx', { jsx: { runtime: 'automatic' } })).code
        .replace(/^import .*;\s*$/gm, '').replace('export function CharacterLibraryFolderRow', 'function CharacterLibraryFolderRow');
    const req = createRequire(new URL('../package.json', import.meta.url));
    const React = req('react');
    const { jsx, jsxs } = req('react/jsx-runtime');
    const { Button, Stack, Text } = await import('@astryxdesign/core');
    const stylex = { props: () => ({ className: '' }) };
    const AppIcon = () => null;
    const folderRow = new Function('_jsx', '_jsxs', 'Button', 'Stack', 'Text', 'AppIcon', 'stylex', 'characterListStyles', 'tagStyles', `${compiled}\nreturn CharacterLibraryFolderRow;`)(jsx, jsxs, Button, Stack, Text, AppIcon, stylex, {}, {});
    const onOpen = vi.fn();
    const originalDollar = globalThis.$;
    globalThis.$ = () => { throw new Error('React folder row must not use jQuery'); };
    try {
        const props = { id: 'folder-a', name: 'Folder A', count: 2, hiddenCount: 1, onOpen };
        const markup = req('react-dom/server').renderToStaticMarkup(React.createElement(folderRow, props));
        expect(markup).toContain('id="BogusFolderfolder-a"');
        expect(markup).toContain('2 characters');
        expect(markup).toContain('1 hidden');
        const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
        folderRow(props).props.onClick(event);
        expect(onOpen).toHaveBeenCalledWith('folder-a');
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    } finally { globalThis.$ = originalDollar; }
});

test('React filter commands cycle tags and favorites, update the view and persist without jQuery', async () => {
    const { accountStorage } = await import('../app/lib/account-storage.ts');
    const original = { document: globalThis.document, $: globalThis.$ };
    globalThis.document = { querySelector: () => null, getElementById: () => null };
    globalThis.$ = () => { throw new Error('React tag filters must not use jQuery'); };
    const data = { tag: { selected: [], excluded: [] }, fav: 'UNDEFINED' };
    const helper = { getFilterData: key => data[key], setFilterData: (key, value) => { data[key] = value; } };
    const save = vi.fn(), refresh = vi.fn(), resetCharacterSearch = vi.fn();
    registerCharacterTagsShellContext({ state: { entitiesFilter: helper, characters: [{ avatar: 'a.png' }] }, saveSettingsDebounced: save, printCharactersDebounced: refresh, resetCharacterSearch });
    tags.loadTagsSettings({ tags: [{ id: 't', name: 'Tag' }], tag_map: { 'a.png': ['t'] } });
    accountStorage.setItem.mockClear();
    try {
        expect(tags.cycleCharacterTagFilterState('t', helper)).toBe('SELECTED');
        expect(data.tag).toEqual({ selected: ['t'], excluded: [] });
        expect(tags.createCharacterTagFilterViewState(helper).activeTags[0]).toMatchObject({ id: 't', filterState: 'SELECTED' });
        expect(tags.cycleCharacterTagFilterState('t', helper)).toBe('EXCLUDED');
        expect(data.tag).toEqual({ selected: [], excluded: ['t'] });
        expect(tags.runCharacterTagFilterAction('1', helper)).toBe(true);
        expect(data.fav).toBe('SELECTED');
        expect(accountStorage.setItem).toHaveBeenCalledWith('CharacterList_TagFilterState_FAV', 'SELECTED');
        expect(accountStorage.setItem).toHaveBeenCalledWith('CharacterList_tag_t', 'EXCLUDED');
        tags.onClearAllFiltersClick(helper);
        expect(data).toEqual({ tag: { selected: [], excluded: [] }, fav: 'UNDEFINED' });
        expect(resetCharacterSearch).toHaveBeenCalledTimes(1);
        expect(tags.tags[0].filter_state).toBe('UNDEFINED');
        expect(save).toHaveBeenCalled(); expect(refresh).toHaveBeenCalled();
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('tag module initializes without a global jQuery dependency', async () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    globalThis.document = { querySelector: () => null };
    globalThis.$ = () => { throw new Error('tag module import must not use jQuery'); };
    try {
        vi.resetModules();
        try {
            const isolated = await import('../app/lib/tags/index.ts');
            expect(isolated.importTags).toBeInstanceOf(Function);
        } finally {
            vi.resetModules();
        }
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('plain tag list appends and removes a rendered tag without jQuery', async () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    class Node extends EventTarget {
        constructor() { super(); this.style = {}; this.attrs = {}; this.children = []; this.classList = { add: vi.fn() }; }
        setAttribute(name, value) { this.attrs[name] = value; }
        getAttribute(name) { return name === 'id' ? this.id : this.attrs[name]; }
        querySelector(selector) { return this.parts?.[selector] ?? null; }
        querySelectorAll(selector) { return selector === '.tag' ? this.children : []; }
        append(node) { this.children.push(node); node.remove = () => { this.children = this.children.filter(child => child !== node); }; }
    }
    const template = { cloneNode() { const node = new Node(); node.parts = { '.tag_name': new Node(), '.tag_remove': new Node() }; return node; } };
    globalThis.document = { querySelector: selector => selector === '#tag_template .tag' ? template : null };
    globalThis.$ = () => { throw new Error('plain tag list must not use jQuery'); };
    try {
        await (async fn => { vi.resetModules(); try { return await fn(); } finally { vi.resetModules(); } })(async () => {
            const isolated = await import('../app/lib/tags/index.ts');
            const host = new Node(), remove = vi.fn(() => true);
            isolated.appendTagToList(host, { id: 't', name: 'Tag', color: 'red', color2: 'white' }, { removable: true, removeAction: remove });

            expect(host.children).toHaveLength(1);
            const node = host.children[0];
            expect(node.id).toBe('t'); expect(node.parts['.tag_name'].textContent).toBe('Tag');
            expect(node.style).toEqual({ backgroundColor: 'red', color: 'white' });
            isolated.appendTagToList(host, { id: 't', name: 'Tag' });
            expect(host.children).toHaveLength(1);
            node.parts['.tag_remove'].dispatchEvent(new Event('click'));
            expect(remove).toHaveBeenCalledWith(expect.objectContaining({ id: 't' }));
            expect(host.children).toHaveLength(0);
            const other = new Node();
            isolated.appendTagToList({ jquery: '3.7.1', 0: host, 1: other, length: 2 }, { id: 'b', name: 'Both' }, { removable: true, removeAction: () => false });
            expect(host.children).toHaveLength(1); expect(other.children).toHaveLength(1);
            other.children[0].parts['.tag_remove'].dispatchEvent(new Event('click'));
            expect(other.children).toHaveLength(1);
        });
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('interactive tag invokes its action and renders in the native list without jQuery', async () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    class Node extends EventTarget {
        constructor() { super(); this.style = {}; this.children = []; this.classList = { add: vi.fn() }; }
        setAttribute() {}
        getAttribute(name) { return name === 'id' ? this.id : null; }
        querySelector(selector) { return this.parts?.[selector] ?? null; }
        querySelectorAll() { return this.children; }
        append(node) { this.children.push(node); }
    }
    const template = { cloneNode() { const node = new Node(); node.parts = { '.tag_name': new Node(), '.tag_remove': new Node() }; return node; } };
    globalThis.document = { querySelector: selector => selector === '#tag_template .tag' ? template : null };
    globalThis.$ = () => { throw new Error('interactive tag must not use jQuery'); };
    try {
        await (async fn => { vi.resetModules(); try { return await fn(); } finally { vi.resetModules(); } })(async () => {
            const isolated = await import('../app/lib/tags/index.ts');
            const context = await import('../app/lib/tags/shell-context.ts');
            const helper = {};
            context.registerCharacterTagsShellContext({ state: { entitiesFilter: helper } });

            const host = new Node(), action = vi.fn();
            isolated.appendTagToList(host, { id: 'a', name: 'Action' }, { action });
            expect(host.children).toHaveLength(1);
            const event = new Event('click');
            host.children[0].dispatchEvent(event);
            expect(action).toHaveBeenCalledWith(helper, event);
        });
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('folder rendering preserves identity, colors, counters and avatar target without jQuery', async () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    class Node {
        constructor() { this.style = {}; this.attrs = {}; this.classList = { add: vi.fn() }; }
        setAttribute(key, value) { this.attrs[key] = value; }
        querySelector(key) { return this.parts[key]; }
        querySelectorAll(key) { return [this.parts[key]]; }
    }
    const folder = new Node();
    folder.parts = Object.fromEntries(['.avatar', '.ch_name', '.bogus_folder_hidden_counter', '.bogus_folder_counter', '.bogus_folder_icon', '.bogus_folder_avatars_block'].map(key => [key, new Node()]));
    globalThis.document = { querySelector: selector => selector === '#bogus_folder_template .bogus_folder_select' ? { cloneNode: () => folder } : null };
    globalThis.$ = () => { throw new Error('folder must not use jQuery'); };
    try {
        await (async fn => { vi.resetModules(); try { return await fn(); } finally { vi.resetModules(); } })(async () => {
            const isolated = await import('../app/lib/tags/index.ts');
            const context = await import('../app/lib/tags/shell-context.ts');
            const build = vi.fn();
            context.registerCharacterTagsShellContext({ buildAvatarList: build });
            const entities = [{ id: 1 }];
            expect(isolated.getTagBlock({ id: 'a', name: 'Folder', folder_type: 'OPEN', color: 'red' }, entities, 2)).toBe(folder);
            expect(folder.id).toBe('BogusFoldera');
            expect(folder.attrs.tagid).toBe('a');
            expect(folder.parts['.avatar'].style.backgroundColor).toBe('red');
            expect(folder.parts['.bogus_folder_hidden_counter'].textContent).toBe('2 hidden');
            expect(build).toHaveBeenCalledWith([folder.parts['.bogus_folder_avatars_block']], entities);
        });
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('assigning a tag reprints a native list without jQuery', async () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    class Node extends EventTarget {
        constructor() { super(); this.style = {}; this.attrs = {}; this.children = []; this.classList = { add: vi.fn(), contains: () => false }; }
        setAttribute(name, value) { this.attrs[name] = value; }
        getAttribute(name) { return name === 'id' ? this.id : this.attrs[name]; }
        querySelector(selector) { return this.parts?.[selector] ?? null; }
        querySelectorAll(selector) { return selector === '.tag' ? this.children : []; }
        append(node) { this.children.push(node); }
        replaceChildren() { this.children = []; }
    }
    const template = { cloneNode() { const node = new Node(); node.parts = { '.tag_name': new Node(), '.tag_remove': new Node() }; return node; } };
    globalThis.document = { querySelector: selector => selector === '#tag_template .tag' ? template : null, getElementById: () => null };
    globalThis.$ = () => { throw new Error('native list reprint must not use jQuery'); };
    try {
        await (async fn => { vi.resetModules(); try { return await fn(); } finally { vi.resetModules(); } })(async () => {
            const isolated = await import('../app/lib/tags/index.ts');
            const context = await import('../app/lib/tags/shell-context.ts');
            context.registerCharacterTagsShellContext({ state: { characters: [{ avatar: 'a.png' }] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
            const tag = { id: 't', name: 'Tag', sort_order: 1 };
            isolated.loadTagsSettings({ tags: [tag], tag_map: {} });
            const host = new Node();
            expect(isolated.addTagsToEntity(tag, 'a.png', { tagListSelector: host, tagListOptions: { forEntityOrKey: 'a.png', sort: false } })).toBe(true);
            expect(isolated.tag_map['a.png']).toEqual(['t']);
            expect(host.children).toHaveLength(1);
            expect(host.children[0].parts['.tag_name'].textContent).toBe('Tag');
            isolated.printTagList(host, { tags: [tag], forEntityOrKey: 'a.png', sort: false, empty: false });
            expect(host.children).toHaveLength(1);
            const legacyHost = new Node();
            const wrapper = { jquery: '3.5.1', 0: legacyHost, length: 1, empty: vi.fn(() => legacyHost.replaceChildren()), hasClass: vi.fn(() => false) };
            isolated.printTagList(wrapper, { tags: [tag], forEntityOrKey: 'a.png', sort: false });
            expect(wrapper.empty).not.toHaveBeenCalled();
            expect(wrapper.hasClass).not.toHaveBeenCalled();
            expect(legacyHost.children[0].id).toBe('t');
            globalThis.document.querySelectorAll = () => [host, legacyHost];
            isolated.printTagList('.tags', { tags: [tag], forEntityOrKey: 'a.png', sort: false });
            expect(host.children).toHaveLength(1);
            expect(legacyHost.children).toHaveLength(1);
        });
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});
test('bulk editor uses live character owner and persists only valid captured avatar keys', () => {
    const originalDocument = globalThis.document;
    globalThis.document = { getElementById: () => null };
    let characters = [{ avatar: 'a.png' }, { avatar: 'b.png' }];
    const save = vi.fn(), refresh = vi.fn();
    registerCharacterTagsShellContext({ state: { get characters() { return characters; } }, saveSettingsDebounced: save, printCharactersDebounced: refresh });
    tags.loadTagsSettings({ tags: [{ id: 't', name: 'Tag' }], tag_map: {} });
    const runtime = tags.createBulkTagEditorRuntime(['a.png', 'b.png']);
    characters = [{ avatar: 'b.png' }, { avatar: 'c.png' }];
    try {
        runtime.commands.addTag('t');
        expect(tags.tag_map).toEqual({ 'b.png': ['t'] });
        expect(save).toHaveBeenCalledTimes(1);
        expect(refresh).toHaveBeenCalledTimes(1);
    } finally { globalThis.document = originalDocument; }
});

test('character library manager publishes React owner props and cleans up on close', async () => {
    const { Popup } = await import('../app/lib/dialogs/popup.ts');
    const originalDocument = globalThis.document;
    const originalDollar = globalThis.$;
    const cleanup = vi.fn();
    const publish = vi.fn(() => cleanup);
    const elements = [];
    const popupInstances = [];
    let resolveShow;
    const shown = new Promise(resolve => { resolveShow = resolve; });
    Popup.mockImplementation(function (content, type, inputValue, options) {
        expect(content).toBe(elements[0]);
        expect(type).toBe(1);
        expect(inputValue).toBeNull();
        expect(options).toEqual({ allowVerticalScrolling: true, wide: true, large: true });
        const instance = { show: vi.fn(() => shown), completeCancelled: vi.fn(() => { resolveShow(); }) };
        popupInstances.push(instance);
        return instance;
    });

    globalThis.document = { createElement: vi.fn(() => {
        const element = { children: [], append(child) { this.children.push(child); } };
        elements.push(element);
        return element;
    }) };
    globalThis.$ = () => { throw new Error('manager must not depend on jQuery'); };
    workspacePanelsMock.publishTagManagementProps = publish;
    registerCharacterTagsShellContext({ state: { characters: [] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
    try {
        const opening = tags.openCharacterTagManager();
        await vi.waitFor(() => {
            expect(Popup).toHaveBeenCalledTimes(1);
        });
        expect(popupInstances[0].show).toHaveBeenCalledTimes(1);
        expect(publish).toHaveBeenCalledWith(elements[1], expect.objectContaining({ runtime: expect.any(Object) }), expect.any(Function));
        publish.mock.calls[0][2]();
        expect(popupInstances[0].completeCancelled).toHaveBeenCalledTimes(1);
        expect(cleanup).not.toHaveBeenCalled();
        await opening;
        expect(cleanup).toHaveBeenCalledTimes(1);
    } finally {
        globalThis.document = originalDocument;
        globalThis.$ = originalDollar;
    }
});

test('clearing character filters invokes the search owner without a DOM input', () => {
    const oldDocument = globalThis.document, oldDollar = globalThis.$;
    globalThis.document = undefined;
    globalThis.$ = () => { throw new Error('clear filters must not use jQuery'); };
    const helper = { getFilterData: key => key === 'tag' ? { selected: [], excluded: [] } : 'UNDEFINED' };
    const resetCharacterSearch = vi.fn();
    registerCharacterTagsShellContext({ state: { entitiesFilter: helper }, resetCharacterSearch });
    try {
        tags.onClearAllFiltersClick(helper);
        expect(resetCharacterSearch).toHaveBeenCalledTimes(1);
    } finally { globalThis.document = oldDocument; globalThis.$ = oldDollar; }
});

test('tag deletion dialog creates its preview and merges associations without jQuery', async () => {
    const { callGenericPopup } = await import('../app/lib/dialogs/popup.ts');
    const { renderTemplateFragment } = await import('../app/lib/templates.ts');
    const original = { document: globalThis.document, HTMLElement: globalThis.HTMLElement, $: globalThis.$ };
    class Element { constructor() { this.style = {}; } }
    const name = { textContent: '' }, remove = new Element();
    const preview = new Element(); preview.cloneNode = () => preview; preview.querySelector = selector => selector === '.tag_name' ? name : remove;
    const list = { append: vi.fn() }, select = { value: 'b' };
    const host = { append: vi.fn(), querySelector: selector => selector === '#tag_to_delete' ? list : select };
    globalThis.document = { createElement: () => host, querySelector: () => preview, getElementById: () => null }; globalThis.HTMLElement = Element;
    globalThis.$ = () => { throw new Error('delete dialog must not use jQuery'); };
    renderTemplateFragment.mockResolvedValue({ nodeType: 11 });
    callGenericPopup.mockImplementation(async (content, type, input, options) => {
        expect(content).toBe(host); expect(name.textContent).toBe('Alpha');
        expect(preview.id).toBe('a'); expect(preview.style.backgroundColor).toBe('red');
        expect(remove.style.display).toBe('none'); expect(list.append).toHaveBeenCalledWith(preview);
        options.onClosing({ result: 1 });
        return 1;
    });
    registerCharacterTagsShellContext({ state: { characters: [] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
    tags.loadTagsSettings({ tags: [{ id: 'a', name: 'Alpha', color: 'red' }, { id: 'b', name: 'Beta' }], tag_map: { x: ['a'] } });
    try {
        await tags.createTagManagementRuntime().commands.deleteTag('a');
        expect(tags.tag_map.x).toEqual(['b']);
    } finally { globalThis.document = original.document; globalThis.HTMLElement = original.HTMLElement; globalThis.$ = original.$; }
});

test('tag initialization handles delegated manager click and registers events without jQuery', async () => {
    const freshTags = await import('../app/lib/tags/index.ts');
    const freshShell = await import('../app/lib/tags/shell-context.ts');
    const { eventSource } = await import('../app/lib/events.ts');
    const { Popup } = await import('../app/lib/dialogs/popup.ts');
    const original = { document: globalThis.document, Element: globalThis.Element, $: globalThis.$ };
    class Element extends EventTarget {
        closest(selector) { return selector === '.tags_view' ? this : null; }
        append() {}
    }
    const doc = new Element(); doc.createElement = () => new Element();
    globalThis.document = doc; globalThis.Element = Element;
    globalThis.$ = () => { throw new Error('tag initialization must not use jQuery'); };
    freshShell.registerCharacterTagsShellContext({
        ...popupMock,
        state: { power_user: { tag_sort_mode: 'manual' }, entitiesFilter: { getFilterData: () => ({ selected: [], excluded: [] }), setFilterData: vi.fn() } },
    });
    const cleanup = vi.fn();
    workspacePanelsMock.publishTagManagementProps = () => cleanup;
    Popup.mockImplementation(function () { return { show: vi.fn(() => Promise.resolve(undefined)), completeCancelled: vi.fn() }; });
    try {
        freshTags.initTags();
        expect(eventSource.on).toHaveBeenCalledWith('duplicated', expect.any(Function));
        expect(eventSource.makeFirst).toHaveBeenCalledWith('chat', expect.any(Function));
        const event = new Event('click', { bubbles: true, cancelable: true });
        doc.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        await vi.waitFor(() => {
            expect(Popup).toHaveBeenCalled();
            expect(cleanup).toHaveBeenCalledTimes(1);
        });
    } finally { globalThis.document = original.document; globalThis.Element = original.Element; globalThis.$ = original.$; }
});

test('message tag projection notifies React without mutating rows', () => {
    const original = globalThis.document;
    globalThis.document = { getElementById: () => { throw new Error('tag projection must not read rows'); } };
    const notify = vi.fn();
    const unsubscribe = messageTagRuntime.subscribe(notify);
    try {
        tags.applyCharacterTagsToMessageDivs({ mesIds: [1, 3] });
        expect(notify).toHaveBeenCalledTimes(1);
    } finally { unsubscribe(); globalThis.document = original; }
});

test('ASK import displays existing, new and folder tags and removal affects the final assignment without jQuery', async () => {
    const { callGenericPopup } = await import('../app/lib/dialogs/popup.ts');
    const { renderTemplateFragment } = await import('../app/lib/templates.ts');
    const original = { document: globalThis.document, $: globalThis.$ };
    class Node extends EventTarget {
        constructor() { super(); this.style = {}; this.children = []; this.attrs = {}; this.classList = { add: vi.fn(), contains: () => false }; }
        setAttribute(name, value) { this.attrs[name] = value; }
        append(node) { this.children.push(node); node.remove = () => { this.children = this.children.filter(child => child !== node); }; }
        querySelector(selector) { return this.elements?.[selector] ?? null; }
    }
    const lists = Object.fromEntries(['#import_existing_tags_list', '#import_new_tags_list', '#import_folder_tags_list', '#folder_tags_block'].map(key => [key, new Node()]));
    const host = new Node(); host.elements = lists;
    const template = { cloneNode() { const node = new Node(); node.elements = { '.tag_name': new Node(), '.tag_remove': new Node() }; return node; } };
    globalThis.document = { createElement: () => host, querySelector: selector => selector === '#tag_template .tag' ? template : null, getElementById: () => null };
    globalThis.$ = () => { throw new Error('ASK tag import must not use jQuery'); };
    const character = { avatar: 'a.png', name: 'Alice', tags: ['Existing', 'Fresh', 'ROOT', 'TAVERN'] };
    let characters = [character];
    const save = vi.fn(), refresh = vi.fn();
    registerCharacterTagsShellContext({ state: { get characters() { return characters; }, entitiesFilter: { getFilterData: () => ({ selected: ['folder'], excluded: [] }) } }, saveSettingsDebounced: save, printCharactersDebounced: refresh });

    tags.loadTagsSettings({ tags: [{ id: 'e', name: 'Existing', sort_order: 1 }, { id: 'folder', name: 'Folder', folder_type: 'OPEN', sort_order: 2 }], tag_map: {} });
    renderTemplateFragment.mockResolvedValue({ nodeType: 11 });
    callGenericPopup.mockImplementation(async content => {
        expect(content).toBe(host);
        expect(lists['#import_existing_tags_list'].children[0].elements['.tag_name'].textContent).toBe('Existing');
        expect(lists['#import_new_tags_list'].children[0].elements['.tag_name'].textContent).toBe('Fresh');
        expect(lists['#import_folder_tags_list'].children[0].elements['.tag_name'].textContent).toBe('Folder');
        lists['#import_new_tags_list'].children[0].elements['.tag_remove'].dispatchEvent(new Event('click'));
        expect(lists['#import_new_tags_list'].children).toHaveLength(0);
        return 1;
    });
    try {
        expect(await tags.importTags(character)).toBe(true);
        expect(tags.tag_map['a.png']).toEqual(['e', 'folder']);
        expect(tags.tags.some(tag => tag.name === 'Fresh')).toBe(false);
        expect(save).toHaveBeenCalled(); expect(refresh).toHaveBeenCalled();
        tags.loadTagsSettings({ tags: [{ id: 'e', name: 'Existing' }, { id: 'folder', name: 'Folder', folder_type: 'OPEN' }], tag_map: {} });
        callGenericPopup.mockResolvedValue(4);
        expect(await tags.importTags(character)).toBe(true);
        expect(tags.tag_map['a.png']).toEqual(['e', 'folder']);
        expect(tags.tags.some(tag => tag.name === 'Fresh')).toBe(false);
        tags.loadTagsSettings({ tags: [{ id: 'e', name: 'Existing' }, { id: 'folder', name: 'Folder', folder_type: 'OPEN' }], tag_map: {} });
        callGenericPopup.mockResolvedValue(2);
        expect(await tags.importTags(character)).toBeUndefined();
        expect(tags.tag_map['a.png']).toBeUndefined();
        callGenericPopup.mockImplementation(async () => { characters = []; return 1; });
        expect(await tags.importTags(character)).toBe(false);
        expect(tags.tag_map['a.png']).toBeUndefined();
        expect(tags.tags.some(tag => tag.name === 'Fresh')).toBe(false);
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});


test('ASK import limits card tags to 50 and retains removals without jQuery', async () => {
    const { callGenericPopup } = await import('../app/lib/dialogs/popup.ts');
    const { renderTemplateFragment } = await import('../app/lib/templates.ts');
    const original = { document: globalThis.document, $: globalThis.$ };
    class Node extends EventTarget {
        constructor() {
            super(); this.style = {}; this.children = []; this.attrs = {};
            const classes = new Set();
            this.classList = { add: (...names) => names.forEach(name => classes.add(name)), contains: name => classes.has(name) };
        }
        setAttribute(name, value) { this.attrs[name] = value; }
        getAttribute(name) { return name === 'id' ? this.id : this.attrs[name]; }
        append(node) { this.children.push(node); node.remove = () => { this.children = this.children.filter(child => child !== node); }; }
        replaceChildren() { this.children = []; }
        querySelector(selector) { return this.parts?.[selector] ?? null; }
        querySelectorAll(selector) { return selector === '.tag' ? this.children : []; }
    }
    const lists = Object.fromEntries(['#import_existing_tags_list', '#import_new_tags_list', '#import_folder_tags_list', '#folder_tags_block'].map(key => [key, new Node()]));
    const host = new Node(); host.parts = lists;
    const template = { cloneNode() { const node = new Node(); node.parts = { '.tag_name': new Node(), '.tag_remove': new Node() }; return node; } };
    globalThis.document = { createElement: () => host, querySelector: selector => selector === '#tag_template .tag' ? template : null, getElementById: () => null };
    globalThis.$ = () => { throw new Error('interactive import must not use jQuery'); };
    const existing = Array.from({ length: 51 }, (_, i) => ({ id: `t${i}`, name: `Tag ${i}`, sort_order: i }));
    const character = { avatar: 'long.png', name: 'Long', tags: existing.map(tag => tag.name) };
    registerCharacterTagsShellContext({ state: { characters: [character], entitiesFilter: { getFilterData: () => ({ selected: [], excluded: [] }) } }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
    tags.loadTagsSettings({ tags: existing, tag_map: {} });
    renderTemplateFragment.mockResolvedValue({ nodeType: 11 });
    callGenericPopup.mockImplementation(async () => {
        const list = lists['#import_existing_tags_list'];
        expect(list.children).toHaveLength(50);
        expect(list.children.some(node => node.id === 't50')).toBe(false);
        list.children[0].parts['.tag_remove'].dispatchEvent(new Event('click'));
        expect(list.children).toHaveLength(49);
        expect(list.children.some(node => node.id === 't0')).toBe(false);
        return 1;
    });
    try {
        expect(await tags.importTags(character)).toBe(true);
        expect(tags.tag_map['long.png']).toHaveLength(49);
        expect(tags.tag_map['long.png']).not.toContain('t0');
        expect(tags.tag_map['long.png']).not.toContain('t50');
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test.each([false, true])('importing card tags after another window saves settings (explicit clear: %s)', async clearTags => {
    const character = { avatar: 'imported.png', tags: ['Imported'] };
    const initial = {
        tags: [{ id: 'previous', name: 'Previous' }, { id: 'imported', name: 'Imported' }],
        tag_map: clearTags ? { [character.avatar]: ['previous'] } : {},
        amount_gen: 80,
    };
    let saved = { document: initial, revision: 1 };
    const fetchLatest = vi.fn(async () => saved);
    const post = async request => {
        const { settings_revision, ...document } = JSON.parse(request.body);
        if (settings_revision !== saved.revision) return { status: 409 };
        saved = { document, revision: saved.revision + 1 };
        return { ok: true, json: async () => ({ result: 'ok', settings_revision: saved.revision }) };
    };
    function createWindow() {
        const settings = structuredClone(initial);
        const live = { amount: initial.amount_gen };
        const saveSettingsDebounced = vi.fn();
        const activate = () => {
            registerCharacterTagsShellContext({
                state: { characters: [character], entitiesFilter: { getFilterData: () => ({ selected: [], excluded: [] }) } },
                saveSettingsDebounced, printCharactersDebounced: vi.fn(),
            });
            tags.loadTagsSettings(settings);
        };
        const persistence = createRuntimeSettingsPersistence({
            conflict: createSettingsWriteOwner(), isReady: () => true, isResponseCustomized: () => false,
            accountStorage: () => ({}), persistedCurrentVersion: () => '1', version: () => '1',
            activeCharacter: () => '', amountGen: () => live.amount, maxContext: () => 2048, mainApi: () => 'openai',
            worldInfoSettings: () => ({}), powerUser: () => ({}), featureSettings: () => ({}),
            tags: () => settings.tags, tagMap: () => settings.tag_map, oaiSettings: () => ({}), background: () => ({}),
            getRevision: () => 1, setRevision: () => {}, setDocument: () => {},
            beginSnapshot: () => {}, finishSnapshot: () => {}, compress: async request => request, headers: () => ({}),
            post, fetchLatest, onConflict: () => {}, onError: () => {}, emitUpdated: async () => {},
        });
        persistence.initialize(persistence.buildRuntimeSettingsPayload(), 1);
        return { activate, live, persistence, saveSettingsDebounced };
    }
    const importing = createWindow();
    const browsing = createWindow();

    browsing.activate();
    expect(tags.getTagKeyForEntity(0)).toBe(character.avatar);
    expect(browsing.saveSettingsDebounced).not.toHaveBeenCalled();
    const originalDocument = globalThis.document;
    globalThis.document = { getElementById: () => null };
    let afterBrowsing;
    try {
        if (clearTags) tags.assignTagIdsToAvatar(character.avatar, []);
        browsing.live.amount = 100;
        await browsing.persistence.saveSettings(0, { strict: true });
        afterBrowsing = saved.document;

        importing.activate();
        expect(await tags.importTags(character, { importSetting: tags.tag_import_setting.ALL })).toBe(true);
    } finally {
        globalThis.document = originalDocument;
    }
    expect(importing.saveSettingsDebounced).toHaveBeenCalled();
    const save = importing.persistence.saveSettings(0, { strict: true });
    if (clearTags) {
        await expect(save).rejects.toThrow('Failed to save settings: revision conflict');
        expect(importing.persistence.conflictRows()).toEqual([expect.objectContaining({
            path: ['tag_map', character.avatar], mine: ['previous', 'imported'], saved: [],
        })]);
        expect(saved.document.tag_map[character.avatar]).toEqual([]);
    } else {
        await save;
        expect(afterBrowsing.tag_map).toEqual({});
        expect(importing.persistence.conflictRows()).toEqual([]);
        expect(saved.document.tag_map[character.avatar]).toEqual(['imported']);
    }
    expect(fetchLatest).toHaveBeenCalledTimes(1);
    expect(saved.document.amount_gen).toBe(100);
});

test('tag entity key lookup accepts selector, element and legacy wrapper without jQuery', () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    const root = { parentElement: null, getAttribute: () => null };
    const row = { parentElement: root, getAttribute: name => name === 'data-chid' ? '0' : null };
    const nested = { parentElement: row, getAttribute: () => null };
    globalThis.document = { querySelectorAll: selector => selector === '.nested' ? [nested] : [], getElementById: () => null };
    globalThis.$ = () => { throw new Error('entity key lookup must not use jQuery'); };
    registerCharacterTagsShellContext({ state: { characters: [{ avatar: 'lookup.png' }] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
    tags.loadTagsSettings({ tags: [], tag_map: { 'lookup.png': [] } });
    try {
        expect(tags.getTagKeyForEntityElement('.nested')).toBe('lookup.png');
        expect(tags.getTagKeyForEntityElement(nested)).toBe('lookup.png');
        expect(tags.getTagKeyForEntityElement({ jquery: '3.7.1', 0: nested, length: 1 })).toBe('lookup.png');
        expect(tags.getTagKeyForEntityElement('.missing')).toBeUndefined();
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('removing an entity tag updates selector and legacy-wrapper lists without jQuery', () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    const removed = [];
    const tagNodes = id => [{ getAttribute: () => id, remove: () => removed.push(id) }, { getAttribute: () => 'other', remove: () => removed.push('other') }];
    const first = { querySelectorAll: () => tagNodes('t') }, second = { querySelectorAll: () => tagNodes('t') };
    globalThis.document = { querySelectorAll: () => [first, second], getElementById: () => null };
    globalThis.$ = () => { throw new Error('tag removal must not use jQuery'); };
    const character = { avatar: 'a.png' }, tag = { id: 't', name: 'Tag' };
    registerCharacterTagsShellContext({ state: { characters: [character] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });
    try {
        tags.loadTagsSettings({ tags: [tag], tag_map: { 'a.png': ['t'] } });
        expect(tags.removeTagFromEntity(tag, 'a.png', { tagListSelector: '.tags' })).toBe(true);
        expect(removed).toEqual(['t', 't']);
        tags.loadTagsSettings({ tags: [tag], tag_map: { 'a.png': ['t'] } });
        expect(tags.removeTagFromEntity(tag, 'a.png', { tagListSelector: { jquery: '3.7.1', 0: first, length: 1 } })).toBe(true);
        expect(removed).toEqual(['t', 't', 't']);
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('createTagMapFromList reads selector and legacy-wrapper lists without jQuery', () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    const first = { querySelectorAll: () => [{ getAttribute: () => 'a' }, { getAttribute: () => 'b' }] };
    const second = { querySelectorAll: () => [{ getAttribute: () => 'b' }] };
    globalThis.document = { querySelectorAll: () => [first, second], getElementById: () => null };
    globalThis.$ = () => { throw new Error('reading tag list must not use jQuery'); };
    registerCharacterTagsShellContext({ state: { characters: [] }, saveSettingsDebounced: vi.fn(), printCharactersDebounced: vi.fn() });


    tags.loadTagsSettings({ tags: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], tag_map: {} });
    try {
        tags.createTagMapFromList('.tags', 'first');
        expect(tags.tag_map.first).toEqual(['a', 'b']);
        tags.createTagMapFromList({ jquery: '3.7.1', 0: second, length: 1 }, 'second');
        expect(tags.tag_map.second).toEqual(['b']);
        tags.createTagMapFromList([first, second], 'array');
        expect(tags.tag_map.array).toEqual(['a', 'b']);
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('invalid tag list selectors fail natively without invoking jQuery', () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    const invalid = new SyntaxError('invalid native selector');
    globalThis.document = { querySelectorAll: () => { throw invalid; } };
    globalThis.$ = vi.fn(() => []);
    try {
        expect(() => tags.createTagMapFromList(':invalid-pseudo', 'first')).toThrow(invalid);
        expect(globalThis.$).not.toHaveBeenCalled();
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('native filter tag cycles selection and exclusion and updates the model', async () => {
    const original = { document: globalThis.document, $: globalThis.$ };
    class Node extends EventTarget {
        constructor() {
            super(); this.style = {}; this.children = []; this.attrs = {};
            const classes = new Set();
            this.classList = { add: (...items) => items.forEach(item => classes.add(item)), toggle: (item, enabled) => enabled ? classes.add(item) : classes.delete(item), contains: item => classes.has(item) };
        }
        setAttribute(key, value) { this.attrs[key] = String(value); }
        getAttribute(key) { return key === 'id' ? this.id : this.attrs[key] ?? null; }
        querySelector(selector) { return this.parts?.[selector] ?? null; }
        querySelectorAll(selector) {
            if (selector === '.tag') return this.children;
            if (selector.includes('.selected')) return this.children.filter(node => node.classList.contains('selected'));
            if (selector.includes('.excluded')) return this.children.filter(node => node.classList.contains('excluded'));
            return [];
        }
        closest() { return null; }
        append(node) { this.children.push(node); node.parentElement = this; }
    }
    const template = { cloneNode() { const node = new Node(); node.parts = { '.tag_name': new Node(), '.tag_remove': new Node() }; return node; } };
    globalThis.document = { querySelector: selector => selector === '#tag_template .tag' ? template : null };
    globalThis.$ = () => { throw new Error('filter must not use jQuery'); };
    try {
        await (async fn => { vi.resetModules(); try { return await fn(); } finally { vi.resetModules(); } })(async () => {
            const isolated = await import('../app/lib/tags/index.ts');
            const context = await import('../app/lib/tags/shell-context.ts');
            const helper = { getFilterData: () => ({ selected: [], excluded: [] }), setFilterData: vi.fn() };
            context.registerCharacterTagsShellContext({ state: { entitiesFilter: helper, DEFAULT_PRINT_TIMEOUT: 0 }, saveSettingsDebounced: vi.fn() });
            const tag = { id: 't', name: 'Tag' }, host = new Node();
            isolated.loadTagsSettings({ tags: [tag], tag_map: {} });
            isolated.appendTagToList(host, tag, { isFilter: true, isGeneralList: true });
            host.children[0].dispatchEvent(new Event('click'));
            expect(helper.setFilterData).toHaveBeenLastCalledWith('tag', { selected: ['t'], excluded: [] });
            host.children[0].dispatchEvent(new Event('click'));
            expect(helper.setFilterData).toHaveBeenLastCalledWith('tag', { selected: [], excluded: ['t'] });
        });
    } finally { globalThis.document = original.document; globalThis.$ = original.$; }
});

test('private legacy three-state toggler retains state transitions without an unused synthetic-click branch', () => {
    const source = fs.readFileSync(new URL('../app/lib/tags/filters.ts', import.meta.url), 'utf8');
    const body = source.slice(source.indexOf('function toggleTagThreeState('), source.indexOf('\nfunction runTagFilters('));
    expect(body).not.toContain('simulateClick');
    const FILTER_STATES = Object.fromEntries(['SELECTED', 'EXCLUDED', 'UNDEFINED'].map(key => [key, { class: key.toLowerCase() }]));
    const toggle = vm.runInNewContext(`(${stripTypeScriptTypes(body)})`, { FILTER_STATES, DEFAULT_FILTER_STATE: 'UNDEFINED', console });
    const classes = new Set(); let state;
    const element = { getAttribute() { return state; }, setAttribute(_key, value) { state = value; }, classList: { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); } } };
    expect(toggle(element)).toBe('SELECTED'); expect([...classes]).toEqual(['selected']);
    expect(toggle(element)).toBe('EXCLUDED'); expect([...classes]).toEqual(['excluded']);
    expect(toggle(element, { stateOverride: 'UNDEFINED' })).toBe('UNDEFINED'); expect([...classes]).toEqual(['undefined']);
});
