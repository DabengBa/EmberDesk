import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

jest.unstable_mockModule('../public/scripts/notifications.js', () => ({ default: {} }));
jest.unstable_mockModule('../public/scripts/events.js', () => ({ eventSource: {}, event_types: {} }));
jest.unstable_mockModule('../public/scripts/character-authoring.js', () => ({ buildCharacterAuthoringFormData: jest.fn(), getCharacterAuthoringWriteUrl: jest.fn() }));
jest.unstable_mockModule('../public/scripts/character-list-state.js', () => ({ getCharacterDeleteCandidates: jest.fn(), shouldRefreshCharacterAfterEdit: jest.fn() }));
jest.unstable_mockModule('../public/scripts/request-context.js', () => ({ getRequestHeaders: jest.fn() }));
jest.unstable_mockModule('../public/scripts/workspace-panels-react-bridge.js', () => ({ loadWorkspacePanelsModule: jest.fn() }));
jest.unstable_mockModule('../public/scripts/utils.js', () => ({ escapeHtml: value => value, waitUntilCondition: jest.fn() }));
jest.unstable_mockModule('../public/scripts/world-cascade-dialog.js', () => ({ buildCascadeSectionHtml: jest.fn(), showDeleteConfirmWithCascade: jest.fn() }));
const lifecycle = await import('../public/scripts/character-lifecycle-service.js');

test('real create-mode hide and selection visibility preserve inline and stylesheet display across repeated switches', () => {
    const option = { nodeName: 'OPTION', style: { display: '' }, cssHidden: true, isConnected: true };
    const action2 = { nodeName: 'OPTION', style: { display: 'grid' }, isConnected: true };
    const duplicate = { nodeName: 'BUTTON', style: { display: 'flex' }, isConnected: true };
    const settings = { nodeName: 'OPTION', style: { display: '' }, isConnected: true };
    const chat = { nodeName: 'BUTTON', style: { display: '' }, isConnected: true };
    const matches = { '#dupe_button': [duplicate], '.character-detail-edit-action': [option, action2], '#set_chat_character_settings': [settings], '.form_create_bottom_buttons_block .chat_lorebook_button': [chat] };
    const body = { appendChild: node => { node.parentNode = body; return node; }, removeChild: jest.fn() };
    const doc = { body, createElement: tag => ({ nodeName: tag, style: {} }), defaultView: { getComputedStyle: el => ({ display: el.style.display || (el.cssHidden ? 'none' : el.nodeName === 'OPTION' ? 'block' : 'inline-block') }) } };
    for (const el of [option, action2, duplicate, settings, chat]) el.ownerDocument = doc;
    doc.querySelectorAll = selector => matches[selector] ?? [];
    doc.getElementById = () => null;
    globalThis.document = doc;
    const source = readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const start = source.indexOf('function select_rm_create('), end = source.indexOf('function select_rm_characters(', start);
    expect(start).toBeGreaterThan(-1); expect(end).toBeGreaterThan(start);
    const chain = new Proxy({}, { get: () => () => chain });
    const $ = selector => { if (selector in matches) throw new Error('create visibility must not use jQuery'); return chain; };
    const context = { document: doc, $, selected_button: '', create_save: {}, default_avatar: '', formatCreatorNotes: () => '', setWorldInfoButtonClass: jest.fn(), updateFavButtonState: jest.fn(), checkEmbeddedWorld: jest.fn(), setCharacterSelectionVisibility: lifecycle.setCharacterSelectionVisibility };
    const create = runInNewContext(`(${source.slice(start, end).replace(/\/\*\*[\s\S]*?\*\/\s*$/, '')})`, context);
    create({ switchMenu: false });
    expect([option, action2, duplicate, settings, chat].map(el => el.style.display)).toEqual(['none', 'none', 'none', 'none', 'none']);
    create({ switchMenu: false }); // A repeated hide must not overwrite the saved inline values.
    for (const selector of Object.keys(matches)) lifecycle.setCharacterSelectionVisibility(selector, true);
    expect([option, action2, duplicate, settings, chat].map(el => el.style.display)).toEqual(['block', 'grid', 'flex', '', '']);
    create({ switchMenu: false });
    for (const selector of Object.keys(matches)) lifecycle.setCharacterSelectionVisibility(selector, true);
    expect([option, action2, duplicate, settings, chat].map(el => el.style.display)).toEqual(['block', 'grid', 'flex', '', '']);
    expect(() => lifecycle.setCharacterSelectionVisibility('.missing', true)).not.toThrow();
});

test('visibility handles detached controls, already hidden controls and a hidden default without emitting events', () => {
    const detached = { nodeName: 'CUSTOM-A', style: { display: 'none' }, isConnected: false, dispatchEvent: jest.fn() };
    const hiddenDefault = { nodeName: 'CUSTOM-B', style: { display: 'none' }, isConnected: true, dispatchEvent: jest.fn() };
    const body = { appendChild: node => node, removeChild: jest.fn() };
    const doc = { body, createElement: name => ({ nodeName: name, style: {} }), defaultView: { getComputedStyle: () => ({ display: 'none' }) }, querySelectorAll: () => [detached, hiddenDefault] };
    detached.ownerDocument = doc; hiddenDefault.ownerDocument = doc;
    globalThis.document = doc;
    lifecycle.setCharacterSelectionVisibility('.controls', false);
    lifecycle.setCharacterSelectionVisibility('.controls', true);
    expect(detached.style.display).toBe('');
    expect(hiddenDefault.style.display).toBe('block');
    expect(detached.dispatchEvent).not.toHaveBeenCalled();
    expect(hiddenDefault.dispatchEvent).not.toHaveBeenCalled();
});

test('late-mounted React search input stays the only owner and keeps debounce and busy state', () => {
    const input = Object.assign(new EventTarget(), {
        value: '', attributes: {}, focus: jest.fn(),
        setAttribute(key, value) { this.attributes[key] = value; },
    });
    const status = { hidden: true };
    let mountedInput = null;
    const body = { appendChild: el => el, removeChild: jest.fn() };
    const doc = { body, createElement: nodeName => ({ nodeName, style: {} }), defaultView: { getComputedStyle: () => ({ display: 'none' }) },
        querySelector: selector => selector === '[data-character-library-command="search-status"]' ? status : null,
        querySelectorAll: () => [], getElementById: id => id === 'emberdesk-react-character-search' ? mountedInput : null };
    globalThis.document = doc;
    const source = readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const start = source.indexOf('function initCharacterSearch()'), end = source.indexOf('async function measureCharacterSearchForPerf(', start);
    let pending; const filter = { setFilterData: jest.fn() };
    const context = { document: doc, globalThis: {}, debounce: fn => value => { pending = () => fn(value); }, entitiesFilter: filter, FILTER_TYPES: { SEARCH: 'search' },
        setCharacterSelectionVisibility: jest.fn(),
        updateCharacterLibraryToolbarStateOwner: jest.fn(), syncReactCharacterLibraryToolbarState: jest.fn(),
        eventSource: { on: jest.fn() }, event_types: { APP_READY: 'ready' },
        accountStorage: { getItem: jest.fn(), setItem: jest.fn() },
        $: () => { throw new Error('character search must not use jQuery'); } };
    runInNewContext(`(${source.slice(start, end)})`, context)();
    expect(context.eventSource.on).not.toHaveBeenCalled();
    mountedInput = input;
    context.globalThis.__emberDeskCharacterLibrarySearchCommand('alice');
    expect(input.attributes['aria-busy']).toBe('true'); expect(status.hidden).toBe(false);
    expect(filter.setFilterData).not.toHaveBeenCalled();
    pending(); expect(filter.setFilterData).toHaveBeenCalledWith('search', 'alice');
    expect(input.attributes['aria-busy']).toBe('false'); expect(status.hidden).toBe(true);
    context.globalThis.__emberDeskCharacterLibrarySearchCommand('alice'); expect(filter.setFilterData).toHaveBeenCalledTimes(1);
    context.globalThis.__emberDeskCharacterLibrarySearchCommand('bob'); expect(input.attributes['aria-busy']).toBe('true');
    pending(); expect(filter.setFilterData).toHaveBeenLastCalledWith('search', 'bob');
    expect(context.setCharacterSelectionVisibility).not.toHaveBeenCalled();
    expect(context.accountStorage.setItem).not.toHaveBeenCalled();
});
