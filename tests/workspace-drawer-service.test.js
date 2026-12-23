import { strict as assert } from 'node:assert';
import { test } from 'vitest';
import { readFileSync } from 'node:fs';

import { loadTsModule } from './helpers/load-ts-module.mjs';


test('retired shell controls are not registered when their markup is absent', () => {
    const handlers = readFileSync(new URL('../app/lib/dom/numeric-input-wheel.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(handlers, /sliderId: '#(?:amount_gen|max_context)'/);
    assert.doesNotMatch(handlers, /sliderLocked|OpenAllWIEntries|CloseAllWIEntries/);
    assert.doesNotMatch(handlers, /doDrawerOpenClick|\.on\('click', '\.drawer-opener'/);
    const shell = readFileSync(new URL('../app/lib/workspace-drawer-domain.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(shell, /doDrawerOpenClick/);
    assert.doesNotMatch(shell, /doNavbarIconClick/);
    // The remaining native wheel handler serves current non-React-owned inputs.
    assert.match(handlers, /input\.hasAttribute\('step'\)/);
});

test('drawer commands serialize switches, honor veto and pin, and persist and notify', async () => {
    const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const records = new Map();
    const events = [];
    const drawers = new Map(['left-nav-panel', 'right-nav-panel', 'SettingsPanel'].map(id => [id, { id, open: false, pinned: false }]));
    const service = createWorkspaceDrawerService({
        get: id => drawers.get(id),
        list: () => [...drawers.values()],
        read: key => records.get(key) ?? null,
        write: (key, value) => records.set(key, value),
        notify: () => events.push([...drawers.values()].filter(item => item.open).map(item => item.id)),
    });
    await service.open('SettingsPanel');
    service.setCloseGuard('SettingsPanel', () => false);
    await Promise.all([service.open('left-nav-panel'), service.open('right-nav-panel')]);
    assert.deepEqual(events, [['SettingsPanel'], ['left-nav-panel', 'SettingsPanel'], ['right-nav-panel', 'SettingsPanel']]);
    assert.equal(records.get('LNavOpened'), 'false');
    assert.equal(service.close('SettingsPanel', { force: true }), false);
    service.setPinned('right-nav-panel', true);
    assert.equal(service.close('right-nav-panel'), false);
    assert.equal(records.get('NavLockOn'), 'true');
    assert.equal(service.close('right-nav-panel', { force: true }), true);
    assert.equal(records.get('NavOpened'), 'false');
    assert.equal(drawers.get('right-nav-panel').pinned, false);
});

test('restore initializes desktop defaults without overwriting stored values', async () => {
    const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const records = new Map([['LNavOpened', 'true'], ['LNavLockOn', 'true']]);
    const drawers = new Map(['left-nav-panel', 'right-nav-panel'].map(id => [id, { id, open: false, pinned: false }]));
    const service = createWorkspaceDrawerService({ get: id => drawers.get(id), list: () => [...drawers.values()], read: key => records.get(key) ?? null, write: (key, value) => records.set(key, value), notify: () => {} });


    service.initializePins({ mobile: false, width: 1200 });
    assert.equal(records.get('LNavOpened'), 'true');
    assert.equal(records.get('NavOpened'), 'false');
    assert.equal(records.get('NavLockOn'), 'false');
    assert.equal(drawers.get('left-nav-panel').pinned, true);
    assert.equal(drawers.get('right-nav-panel').pinned, false);
    assert.deepEqual(service.getRestorable({ mobile: false, width: 1200 }), ['left-nav-panel']);
    assert.deepEqual(service.getRestorable({ mobile: false, width: 1000 }), []);
});

test('preserved opens and closeUnpinned leave pinned and vetoed drawers open', async () => {
    const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const drawers = new Map(['left-nav-panel', 'SettingsPanel', 'WorldInfo'].map(id => [id, { id, open: false, pinned: false }]));
    const records = new Map();
    const events = [];
    const service = createWorkspaceDrawerService({ get: id => drawers.get(id), list: () => [...drawers.values()], read: key => records.get(key) ?? null, write: (key, value) => records.set(key, value), notify: () => events.push('change') });


    await service.open('left-nav-panel');
    service.setPinned('left-nav-panel', true);
    await service.open('SettingsPanel', { preserveOpenDrawers: true });
    service.setCloseGuard('SettingsPanel', () => false);
    await service.open('WorldInfo', { preserveOpenDrawers: true });
    service.closeUnpinned();
    assert.equal(drawers.get('left-nav-panel').open, true);
    assert.equal(drawers.get('SettingsPanel').open, true);
    assert.equal(drawers.get('WorldInfo').open, false);
    assert.equal(events.length, 4);
    service.setCloseGuard('SettingsPanel', null);
    assert.equal(service.close('SettingsPanel'), true);
});

test('outside pointer policy preserves excluded and inner targets, pins and guards', async () => {
    const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const drawers = ['SettingsPanel', 'RegexPanel', 'WorldInfo'].map(id => ({ id, open: true, pinned: id === 'WorldInfo' }));
    const writes = [];
    const service = createWorkspaceDrawerService({ get: id => drawers.find(d => d.id === id), list: () => drawers, read: () => null, write: (...args) => writes.push(args), notify: () => {} });
    service.setCloseGuard('SettingsPanel', () => false);
    const target = match => ({ closest: selector => match(selector) ? {} : null });
    for (const excluded of ['#character_cross', '#avatar-and-name-block', '#shadow_popup', '.popup', '#world_popup', '.ui-widget', '.text_pole', '#toast-container', '.wi-content-editor-modal', 'dialog[data-local-dialog]']) {
        service.handleOutsidePointer(target(selector => selector.split(',').map(part => part.trim()).includes(excluded)));
    }
    service.handleOutsidePointer(target(selector => selector === '.openDrawer'));
    assert.equal(drawers[1].open, true);
    service.handleOutsidePointer(target(() => false));
    assert.deepEqual(drawers.map(d => d.open), [true, false, true]);
    assert.deepEqual(writes, [['RegexNavOpened', 'false']]);
});

test('Escape drawer phases preserve visibility, priority, pins and veto semantics', async () => {
    const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const drawers = [
        { id: 'left-nav-panel', open: true, pinned: true, visible: true },
        { id: 'SettingsPanel', open: true, pinned: false, visible: true },
        { id: 'RegexPanel', open: false, pinned: false, visible: false },
        { id: 'WorldInfo', open: true, pinned: false, visible: true },
        { id: 'right-nav-panel', open: true, pinned: true, visible: true },
    ];
    const writes = [];
    const service = createWorkspaceDrawerService({ get: id => drawers.find(item => item.id === id), list: () => drawers.filter(item => item.open), listVisible: () => drawers.filter(item => item.visible), read: () => null, write: (...args) => writes.push(args), notify: () => {} });
    service.setCloseGuard('SettingsPanel', () => false);
    assert.equal(service.handleEscape('primary'), true);
    assert.equal(drawers[0].open, true);
    assert.equal(drawers[1].open, true);
    assert.deepEqual(writes, []);
    drawers[0].visible = false;
    service.setCloseGuard('SettingsPanel', null);
    assert.equal(service.handleEscape('primary'), true);
    assert.equal(drawers[1].open, false);
    assert.deepEqual(writes, [['SettingsNavOpened', 'false']]);
    drawers[1].visible = false;
    assert.equal(service.handleEscape('primary'), false);
    assert.equal(service.handleEscape('world'), true);
    assert.equal(drawers[3].open, false);
    assert.equal(service.handleEscape('right'), false);
    drawers[4].pinned = false;
    assert.equal(service.handleEscape('right'), true);
    assert.equal(drawers[4].open, false);
});
test('a guard with any falsy return refuses close as before', async () => {
    const { createWorkspaceDrawerService } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const drawer = { id: 'SettingsPanel', open: true, pinned: false };
    const service = createWorkspaceDrawerService({ get: () => drawer, list: () => [drawer], read: () => null, write: () => {}, notify: () => {} });
    service.setCloseGuard(drawer.id, () => undefined);
    assert.equal(service.close(drawer.id), false);
    assert.equal(drawer.open, true);
});

test('numeric wheel step is rounded, clamped and ignores invalid input', async () => {
    const { numericWheelValue } = await loadTsModule('app/lib/workspace-drawer-service.ts');
    assert.equal(numericWheelValue(0.2, 0.1, 0, 1, -1), 0.3);
    assert.equal(numericWheelValue(1, 0.1, 0, 1, -1), 1);
    assert.equal(numericWheelValue(0, 0, 0, 1, 1), null);
    assert.equal(numericWheelValue(0, 1, 0, 1, 0), null);
});

test('inline drawer feature detection tolerates browsers without CSS.supports', async () => {
    const { supportsFieldSizing } = await import('../app/lib/workspace-drawer-service.ts');
    assert.equal(supportsFieldSizing(undefined), false);
    assert.equal(supportsFieldSizing({}), false);
    assert.equal(supportsFieldSizing({ supports: () => true }), true);
    assert.equal(supportsFieldSizing({ supports: () => false }), false);
});

test('remaining inline drawers are React-controlled and generation parameters stay expanded', () => {
    const ai = readFileSync(new URL('../app/components/ai-config/AiConfigPanel.tsx', import.meta.url), 'utf8');
    assert.match(ai, /<section [^>]*aria-labelledby="ai-config-parameters-title"/);
    assert.doesNotMatch(ai, /inline-drawer-toggle/);
    for (const file of ['right-nav/RightNavPanel.tsx', 'character-popup/CharacterPopup.tsx']) {
        const source = readFileSync(new URL(`../app/components/${file}`, import.meta.url), 'utf8');
        assert.match(source, /useInlineDrawer/);
        assert.match(source, /aria-expanded/);
    }
});

test('retired inline and counter delegates do not own React controls', () => {
    const source = readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\.on\('click', '\.inline-drawer-toggle'/);
    assert.doesNotMatch(source, /\.on\('click', '\.inline-drawer-maximize'/);
    assert.doesNotMatch(source, /\.on\('(?:input|change|keydown|keyup|mouseup blur)', '\.range-block-counter input, \.neo-range-input'/);
    // The separate native wheel compatibility handler still covers non-React numbers.
    const wheel = readFileSync(new URL('../app/lib/dom/numeric-input-wheel.ts', import.meta.url), 'utf8');
    assert.match(wheel, /dataset\.workspaceNumeric !== 'react'/);
});

test('workspace bootstrap installs drawer service and restores through it', () => {
    const shell = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-view-commands.ts', import.meta.url), 'utf8');
    const ross = readFileSync(new URL('../app/lib/dom/RossAscends-mods.ts', import.meta.url), 'utf8');
    const entry = readFileSync(new URL('../app/components/workspace/workspace-entry.ts', import.meta.url), 'utf8');
    assert.match(entry, /installWorkspaceDrawerPorts\(\{ storage: accountStorage, factory: createWorkspaceDrawerService \}\)/);
    const domain = readFileSync(new URL('../app/lib/workspace-drawer-domain.ts', import.meta.url), 'utf8');
    assert.match(domain, /drawer\.open\(/);
    assert.match(shell, /getInstalledWorkspaceDrawerService\(\)\?\.close\(/);
    assert.match(ross, /drawerService\.initializePins\(/);
    assert.match(ross, /drawerService\.getRestorable\(/);
});

test('drawer commands have one synchronous owner before workspace bootstrap', () => {
    const shell = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-view-commands.ts', import.meta.url), 'utf8');
    assert.match(shell, /getInstalledWorkspaceDrawerService\(\)\?\.close\(/);
    assert.doesNotMatch(shell, /installWorkspaceDrawerPorts\(/);
    assert.doesNotMatch(shell, /function openWorkspaceChildSlotHostImmediate\(/);
    assert.doesNotMatch(shell, /if \(workspaceDrawerService\) return workspaceDrawerService\.(?:open|close)/);
});

test('shell drawer installation is owned by the typed domain module', () => {
    const domain = readFileSync(new URL('../app/lib/workspace-drawer-domain.ts', import.meta.url), 'utf8');
    assert.match(domain, /export function createWorkspaceDrawerAdapter/);
    assert.match(domain, /export function installWorkspaceDrawerService/);
    assert.match(domain, /export function notifyWorkspaceDrawerStateChange/);
    assert.match(domain, /emberdesk:workspace-drawer-change/);

    const shell = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-view-commands.ts', import.meta.url), 'utf8');
    assert.match(shell, /import \{[^}]*\bgetInstalledWorkspaceDrawerService\b[^}]*\} from '\.\.\/\.\.\/lib\/workspace-drawer-domain\.ts'/);
    assert.doesNotMatch(shell, /const WORKSPACE_DRAWER_CLOSE_GUARDS/);
    assert.doesNotMatch(shell, /let workspaceDrawerService/);
    assert.doesNotMatch(shell, /function notifyWorkspaceDrawerStateChange/);
});

test('created drawer adapter maps React-owned state, visibility and storage ports', async () => {
    const { createWorkspaceDrawerAdapter } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const makeElement = (id, classes = [], visible = false) => {
        const classList = new Set(classes);
        const element = {
            id,
            style: {},
            offsetWidth: visible ? 1 : 0,
            offsetHeight: 0,
            getClientRects: () => [],
        };
        Object.defineProperty(element, 'classList', {
            enumerable: true,
            value: {
                contains: name => classList.has(name),
                add: name => classList.add(name),
                remove: name => classList.delete(name),
            },
        });
        return { element, classList };
    };
    const primary = makeElement('left-nav-panel');
    const visible = makeElement('right-nav-panel', ['drawer-content'], true);
    const elements = new Map([[primary.element.id, primary.element], [visible.element.id, visible.element]]);
    const originalDocument = globalThis.document;
    const originalHTMLElement = globalThis.HTMLElement;
    globalThis.HTMLElement = class {};
    Object.setPrototypeOf(primary.element, globalThis.HTMLElement.prototype);
    Object.setPrototypeOf(visible.element, globalThis.HTMLElement.prototype);

    globalThis.document = {
        getElementById: id => elements.get(id) ?? null,
        querySelectorAll: selector => selector === '.openDrawer'
            ? [primary.element]
            : selector === '.drawer-content' ? [visible.element] : [],
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => true,
    };
    let adapter;
    let initialWrapped;
    let listed;
    let listedVisible;
    let getWorkspaceDrawerState;
    try {
        ({ getWorkspaceDrawerState } = await loadTsModule('app/lib/workspace-drawer-state.ts'));
        adapter = createWorkspaceDrawerAdapter({
            read: () => null,
            write: () => {},
            notify: () => {},
        });
        // Exercise owner-backed methods while the faux document is installed.
        initialWrapped = adapter.get('left-nav-panel');
        initialWrapped.open = true;
        adapter.get('right-nav-panel');
        listed = adapter.list().map(item => item.id);
        listedVisible = adapter.listVisible().map(item => item.id);
        initialWrapped.open = false;
    } finally {
        globalThis.document = originalDocument;
        globalThis.HTMLElement = originalHTMLElement;
    }

    const wrapped = initialWrapped;
    wrapped.open = true;
    wrapped.pinned = true;
    assert.deepEqual(getWorkspaceDrawerState().get('left-nav-panel'), { id: 'left-nav-panel', open: true, pinned: true });
    assert.equal(wrapped.open, true);
    assert.equal(wrapped.pinned, true);
    wrapped.open = false;
    assert.deepEqual(getWorkspaceDrawerState().get('left-nav-panel'), { id: 'left-nav-panel', open: false, pinned: true });
    assert.deepEqual(listed, ['left-nav-panel']);
    assert.deepEqual(listedVisible, ['right-nav-panel']);
});

test('installed drawer service replays guards and dispatches a single change event', async () => {
    const {
        installWorkspaceDrawerService,
        notifyWorkspaceDrawerStateChange,
        getInstalledWorkspaceDrawerService,
    } = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const drawer = { id: 'SettingsPanel', open: true, pinned: false };
    const ports = {
        get: id => (id === drawer.id ? drawer : null),
        list: () => [drawer],
        read: () => null,
        write: () => {},
        notify: notifyWorkspaceDrawerStateChange,
    };
    const events = [];
    const originalWindow = globalThis.window;
    globalThis.window = { dispatchEvent: event => { events.push(event.type); return true; } };
    try {
        let receivedPorts;
        const service = { open: async () => {}, close: () => false, setCloseGuard: () => {} };
        const factory = actualPorts => {
            receivedPorts = actualPorts;
            return service;
        };
        installWorkspaceDrawerService({ factory, ports, setGuard: () => {} });
        assert.equal(receivedPorts, ports);
        assert.equal(getInstalledWorkspaceDrawerService(), service);
        assert.equal(typeof service.open, 'function');
        assert.equal(typeof service.close, 'function');

        notifyWorkspaceDrawerStateChange();
        assert.deepEqual(events, ['emberdesk:workspace-drawer-change']);
    } finally {
        globalThis.window = originalWindow;
    }
});
