import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

// Exercise the production popup consumers with no jQuery global.
const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/regex/index.ts', import.meta.url), 'utf8'));
function extract(start, end, context) {
    const from = source.indexOf(start);
    return runInNewContext(`(${source.slice(from, source.indexOf(end, from)).replace('export ', '')})`, context);
}
function element(tagName) {
    return { tagName, children: [], textContent: '', append(child) { this.children.push(child); } };
}
const t = (parts, ...values) => parts.reduce((s, part, i) => s + part + (values[i] ?? ''), '');

test('regex debugger uses a text-safe native pre for final output', async () => {
    let props;
    const popup = vi.fn();
    const context = {
        document: { createElement: element }, t,
        openWorkspacePopupPanel: (kind, value, host) => { props = value; props.host = host; return vi.fn(); },
        getDebugGroups: () => [], saveDebugOrder: () => {}, runForDebug: () => {}, debuggerRef: {},
        callGenericPopup: popup, POPUP_TYPE: { TEXT: 1 },
        Popup: class { async show() {} },
    };
    await extract('async function onRegexDebuggerOpenClick()', '\nconst regexImportController', context)();
    props.commands.openFinalPopup({ text: '<img onerror=alert(1)>' });
    expect(popup.mock.calls[0][0]).toMatchObject({ tagName: 'pre', textContent: '<img onerror=alert(1)>' });
    props.commands.openFinalPopup({ html: '<b>safe-rendered</b>' });
    expect(popup.mock.calls[1][0]).toBe('<b>safe-rendered</b>');
});

test('regex editor publishes props into the native host passed to Popup', async () => {
    let host, popupContent;
    const opened = [];
    const context = {
        document: { createElement: element }, t, getScriptsForTarget: () => [],
        openWorkspacePopupPanel: (kind, props, node) => {
            opened.push(kind);
            host = node;
            props.host = node;
            return () => opened.push(`close:${kind}`);
        },
        Popup: class { constructor(content) { popupContent = content; } async show() { return 0; } },
        POPUP_TYPE: { CONFIRM: 2 }, POPUP_RESULT: { AFFIRMATIVE: 1 },
        runRegexScript: () => {}, editorInfoFor: () => {},
    };
    const result = await extract('async function onRegexEditorOpenClick(', '\n/**\n * Pure info-block', context)(false, 0, {});
    expect(result).toBe('cancelled');
    expect(popupContent.children).toEqual([host]);
    expect(opened).toEqual(['regexEditor', 'close:regexEditor']);
});

test('regex init publishes drawer props for the declarative React owner', async () => {
    const panel = element('section');
    const mount = vi.fn();
    const events = [];
    const context = {
        document: {
            getElementById: () => panel,
            createElement: element,
            addEventListener: vi.fn(),
            dispatchEvent: event => { events.push(event); },
        },
        CustomEvent: class {
            constructor(type, init) { this.type = type; this.detail = init.detail; }
        },
        feature_settings: {}, migrateSettings: () => {},
        loadWorkspacePanelsModule: async () => ({ mountRegexSettings: mount }),
        regexListBridge: { refresh: vi.fn() }, createRegexPresetController: () => ({ id: 'presets' }),
        getScriptsByType: () => {}, getScriptsForTarget: () => {}, captureRegexTarget: () => {},
        saveScriptsByType: () => {}, saveSettingsStrict: () => {}, refreshRegexEffects: () => {},
        toastr: {}, uuidv4: () => {}, SCRIPT_TYPES: {}, regexToolbar: { id: 'toolbar' },
        getToolBindingsBridge: () => ({ id: 'bindings' }),
        publishRegexPanelProps: vi.fn(),
        loadRegexScripts: async () => {}, eventSource: { on: vi.fn() },
        event_types: {}, onMainApiChanged: () => {}, checkCharEmbeddedRegexScripts: () => {},
        purgeEmbeddedRegexScripts: () => {}, onPresetRenamed: () => {},
        checkPresetEmbeddedRegexScripts: () => {}, purgePresetEmbeddedRegexScripts: () => {},
    };
    context.globalThis = context;
    const from = source.indexOf('export async function init()');
    const init = runInNewContext(`(${source.slice(from).replace('export ', '')})`, context);
    await init();
    expect(panel.children).toEqual([]);
    expect(mount).not.toHaveBeenCalled();
    expect(context.publishRegexPanelProps).toHaveBeenCalledTimes(1);
    expect(context.publishRegexPanelProps).toHaveBeenCalledWith(expect.objectContaining({
        list: context.regexListBridge,
        toolbar: context.regexToolbar,
        presets: { id: 'presets' },
        toolBindings: { id: 'bindings' },
    }));
    expect(events).toHaveLength(0);
});
