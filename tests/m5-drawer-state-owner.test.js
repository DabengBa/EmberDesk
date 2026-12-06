import { strict as assert } from 'node:assert';
import { test } from '@jest/globals';
import { readFileSync } from 'node:fs';

import { loadTsModule } from './helpers/load-ts-module.mjs';

const read = relativePath => readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');

function createWindow(target) {
    const listeners = new Map();
    return {
        target,
        dispatchEvent(event) {
            for (const listener of listeners.get(event.type) ?? []) listener(event);
            return true;
        },
        addEventListener(type, listener) {
            const current = listeners.get(type) ?? [];
            current.push(listener);
            listeners.set(type, current);
        },
        removeEventListener(type, listener) {
            listeners.set(type, (listeners.get(type) ?? []).filter(candidate => candidate !== listener));
        },
    };
}

test('drawer state is owned by one shared React store with compatibility classes as output', async () => {
    const domain = await loadTsModule('app/lib/workspace-drawer-domain.ts');
    const sharedWindow = createWindow({});
    const records = new Map();
    const originalWindow = globalThis.window;
    const originalDocument = globalThis.document;
    const originalHTMLElement = globalThis.HTMLElement;
    const originalCustomEvent = globalThis.CustomEvent;

    const makeElement = id => {
        const classes = new Set(['drawer-content', 'closedDrawer']);
        const element = {
            id,
            style: {},
            offsetWidth: 1,
            offsetHeight: 1,
            getClientRects: () => [],
        };
        Object.defineProperty(element, 'classList', {
            enumerable: true,
            value: {
                contains: name => classes.has(name),
                add: name => classes.add(name),
                remove: name => classes.delete(name),
                toggle: (name, force) => {
                    const enabled = force === undefined ? !classes.has(name) : Boolean(force);
                    if (enabled) classes.add(name); else classes.delete(name);
                    return enabled;
                },
            },
        });
        Object.defineProperty(element, 'ownerDocument', { enumerable: true, value: sharedWindow.target });
        return { element, classes };
    };
    const ids = ['left-nav-panel', 'right-nav-panel', 'SettingsPanel', 'WorldInfo'];
    const elements = new Map(ids.map(id => [id, makeElement(id)]));
    for (const { element } of elements.values()) Object.setPrototypeOf(element, globalThis.HTMLElement?.prototype ?? Object.prototype);
    globalThis.HTMLElement = globalThis.HTMLElement ?? class {};
    for (const { element } of elements.values()) Object.setPrototypeOf(element, globalThis.HTMLElement.prototype);
    globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
    globalThis.document = {
        getElementById: id => elements.get(id)?.element ?? null,
        querySelectorAll: selector => selector === '.drawer-content'
            ? [...elements.values()].map(item => item.element)
            : [],
        addEventListener: (type, listener) => sharedWindow.addEventListener(type, listener),
        removeEventListener: (type, listener) => sharedWindow.removeEventListener(type, listener),
        dispatchEvent: event => sharedWindow.dispatchEvent(event),
    };

    try {
        globalThis.window = sharedWindow;
        domain.installWorkspaceDrawerPorts({
            factory: domain.createWorkspaceDrawerService,
            storage: {
                getItem: key => records.get(key) ?? null,
                setItem: (key, value) => records.set(key, value),
            },
        });
        const service = domain.getInstalledWorkspaceDrawerService();

        const storeModule = await loadTsModule('app/lib/workspace-drawer-state.ts');
        const { subscribeWorkspaceDrawerState, getWorkspaceDrawerState, useWorkspaceDrawerState } = storeModule;
        assert.equal(typeof useWorkspaceDrawerState, 'function');

        let snapshot = getWorkspaceDrawerState();
        assert.equal(snapshot.get('SettingsPanel')?.open ?? false, false);
        const unsubscribe = subscribeWorkspaceDrawerState(() => { snapshot = getWorkspaceDrawerState(); });

        await service.open('SettingsPanel', { preserveOpenDrawers: true });

        assert.equal(snapshot.get('SettingsPanel')?.open, true, 'React store did not observe service state');
        assert.equal(getWorkspaceDrawerState().get('SettingsPanel')?.open, true);
        unsubscribe();
    } finally {
        globalThis.window = originalWindow;
        globalThis.document = originalDocument;
        globalThis.HTMLElement = originalHTMLElement;
        globalThis.CustomEvent = originalCustomEvent;
    }
});

test('React host renders drawer classes from owner state instead of hardcoded closed classes', () => {
    const host = read('app/components/workspace/WorkspaceHost.tsx');
    for (const id of ['WorldInfo', 'SettingsPanel', 'RegexPanel', 'left-nav-panel', 'right-nav-panel']) {
        assert.doesNotMatch(host, new RegExp(`id="${id}"[^>]*withLegacyClass\\('drawer-content closedDrawer'`));
    }
    assert.match(host, /useWorkspaceDrawerState/);
    assert.match(host, /drawerLegacyClass/);
});

test('React chrome reads drawer state from the owner rather than compatibility classes', () => {
    const panels = read('app/workspace-panels.tsx');
    assert.match(panels, /getWorkspaceDrawer/);
    assert.doesNotMatch(panels, /classList\.contains\('openDrawer'\)/);
    assert.doesNotMatch(panels, /classList\.contains\('pinnedOpen'\)/);
});
