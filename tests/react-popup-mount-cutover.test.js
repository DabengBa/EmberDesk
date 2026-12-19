import { expect, vi, test } from 'vitest';
import { readRepoFile } from './helpers/frontend-compatibility-contract.js';

test('regex and tool-binding popup surfaces have one declarative React owner', () => {
    const panels = readRepoFile('app/workspace-panels.tsx');
    const regex = readRepoFile('app/lib/regex/index.js');
    const bindings = readRepoFile('app/lib/generation/tools/tool-bindings.js');
    const owner = readRepoFile('app/components/workspace/WorkspaceWorkspacePopupPanels.tsx');
    const store = readRepoFile('app/compat/workspace-popup-panels.ts');
    const host = readRepoFile('app/components/workspace/WorkspaceHost.tsx');
    const bulk = readRepoFile('app/lib/characters/bulk-edit/BulkEditOverlay.js');
    const bulkEditor = readRepoFile('app/components/tags/BulkTagEditor.tsx');

    // Native adapters publish snapshot data only; React owns popup content.
    expect(regex).toContain('import { openWorkspacePopupPanel } from \'../../compat/workspace-popup-panels.ts\';');
    expect(bindings).toContain('import { openWorkspacePopupPanel } from \'../../../compat/workspace-popup-panels.ts\';');
    expect(readRepoFile('vite.config.ts')).not.toContain('\'workspace/runtime\':');
    expect(regex).not.toMatch(/workspacePanels\.mountRegex(Editor|Debugger|ImportTarget)\(/);
    expect(bindings).not.toContain('workspace.mountToolBindingEditor(');
    expect(bindings).not.toContain('workspace.unmountSmallPanel(');
    expect(panels).not.toMatch(/export function mount(RegexEditor|RegexDebugger|RegexImportTarget|ToolBindingEditor)\(/);

    for (const token of [
        'export const WORKSPACE_POPUP_PANELS_EVENT = \'emberdesk:workspace-popup-panels\'',
        'export function subscribeWorkspacePopupPanels(',
        'export function getWorkspacePopupPanels(',
        'export function openWorkspacePopupPanel<',
        'export function closeWorkspacePopupPanel(',
    ]) {
        expect(store).toContain(token);
    }

    expect(host).toContain('import { WorkspaceWorkspacePopupPanels } from \'./WorkspaceWorkspacePopupPanels\';');
    expect(host).toContain('<WorkspaceWorkspacePopupPanels />');
    expect(host).toContain('activateDeclarativePopupPanels();');
    expect(host).toContain('activateWorkspacePopupPanels();');
    expect(host).not.toContain('Popup?.util?.popups');
    expect(host).not.toContain('completeCancelled()');
    expect(host).toContain('teardownDeclarativePopupPanels();');
    expect(host).toContain('teardownWorkspacePopupPanelsStore();');
    expect(bulk).not.toContain('body.querySelector(\'#bulkTagInput\')?.focus()');
    expect(bulkEditor).toContain('inputRef.current?.focus()');
    for (const token of [
        'import { RegexEditor } from \'../regex/RegexEditor\'',
        'import { RegexDebugger } from \'../regex/RegexDebugger\'',
        'import { RegexImportTargetControl } from \'../regex/RegexImportTargetControl\'',
        'import { ToolBindingEditor } from \'../regex/ToolBindingEditor\'',
        'kind="regexEditor"',
        'kind="regexDebugger"',
        'kind="regexImportTarget"',
        'kind="toolBindingEditor"',
        'useSyncExternalStore(subscribeWorkspacePopupPanels, getWorkspacePopupPanels, getWorkspacePopupPanels)',
    ]) {
        expect(owner).toContain(token);
    }
});

test('native regex popup commands and popup options are preserved', () => {
    const source = readRepoFile('app/lib/regex/index.js');
    for (const token of [
        'callGenericPopup(html, POPUP_TYPE.TEXT, t`Step-by-step Transformation`, { wide: true })',
        'callGenericPopup(content, POPUP_TYPE.TEXT, t`Final Output`, { wide: true, large: true })',
        'const popup = new Popup(debuggerHost, POPUP_TYPE.TEXT, \'\', { wide: true, allowVerticalScrolling: true })',
        'const popup = new Popup(template, POPUP_TYPE.CONFIRM, \'\', {',
        'onOpen: (popup) => { popup.closeButton.style.display = \'block\'; },',
        'const popup = new Popup(host, POPUP_TYPE.CONFIRM, \'\', {',
        'onClosing: (popup) => popup.result !== POPUP_RESULT.AFFIRMATIVE || (editorRef.current?.validate() ?? false)',
    ]) {
        expect(source).toContain(token);
    }
});

test('popup panel stores support independent same-kind instances and workspace teardown', async () => {
    const declarative = await import('../app/compat/declarative-popup-panels.ts');
    const workspace = await import('../app/compat/workspace-popup-panels.ts');
    const previousDocument = globalThis.document;
    const listeners = new Map();
    const addListener = (event, listener) => {
        const set = listeners.get(event) ?? new Set();
        set.add(listener);
        listeners.set(event, set);
    };
    const removeListener = (event, listener) => listeners.get(event)?.delete(listener);
    globalThis.document = {
        addEventListener: vi.fn(addListener),
        removeEventListener: vi.fn(removeListener),
        dispatchEvent: vi.fn(event => {
            for (const listener of listeners.get(event.type) ?? []) listener();
            return true;
        }),
    };
    try {
        const firstHost = { id: 'first' };
        const secondHost = { id: 'second' };
        const firstProps = { runtime: { commands: {} } };
        const secondProps = { runtime: { commands: {} } };
        const releaseFirst = declarative.publishTagManagementProps(firstHost, firstProps);
        const releaseSecond = declarative.publishTagManagementProps(secondHost, secondProps);
        expect(declarative.getTagManagementProps()).toMatchObject([
            { host: firstHost, props: firstProps },
            { host: secondHost, props: secondProps },
        ]);
        releaseFirst();
        expect(declarative.getTagManagementProps()).toMatchObject([{ host: secondHost, props: secondProps }]);
        releaseSecond();
        expect(declarative.getTagManagementProps()).toEqual([]);

        const firstEditorHost = { id: 'first-editor' };
        const secondEditorHost = { id: 'second-editor' };
        const controller = { submit: () => null };
        const firstEditorProps = { existing: null, bindings: [], controller };
        const secondEditorProps = { existing: null, bindings: [], controller };
        const closed = [];
        const openWithClose = (kind, props, host) => workspace.openWorkspacePopupPanel(kind, props, host, () => closed.push(kind));
        const releaseFirstEditor = openWithClose('toolBindingEditor', firstEditorProps, firstEditorHost);
        const releaseSecondEditor = openWithClose('toolBindingEditor', secondEditorProps, secondEditorHost);
        expect(workspace.getWorkspacePopupPanels().toolBindingEditor).toMatchObject([
            { host: firstEditorHost, props: firstEditorProps },
            { host: secondEditorHost, props: secondEditorProps },
        ]);
        releaseFirstEditor();
        expect(workspace.getWorkspacePopupPanels().toolBindingEditor).toMatchObject([
            { host: secondEditorHost, props: secondEditorProps },
        ]);
        releaseSecondEditor();
        expect(workspace.getWorkspacePopupPanels().toolBindingEditor).toEqual([]);

        // Workspace teardown must drop every live panel in both stores and
        // notify the shared teardown event before the popup runtime cancels
        // its dialogs.
        const teardownListener = vi.fn();
        const declarativeClose = vi.fn();
        declarative.publishTagManagementProps(firstHost, firstProps, declarativeClose);
        openWithClose('toolBindingEditor', firstEditorProps, firstEditorHost);
        const offDeclarativeTeardown = declarative.subscribeWorkspacePopupPanelTeardown(teardownListener);
        const offWorkspaceTeardown = workspace.subscribeWorkspacePopupPanelTeardown(teardownListener);
        declarative.teardownWorkspacePopupPanels();
        workspace.teardownWorkspacePopupPanels();
        expect(declarative.getTagManagementProps()).toEqual([]);
        expect(workspace.getWorkspacePopupPanels().toolBindingEditor).toEqual([]);
        expect(declarativeClose).toHaveBeenCalledTimes(1);
        expect(closed).toEqual(['toolBindingEditor']);
        expect(teardownListener).toHaveBeenCalled();
        offDeclarativeTeardown();
        offWorkspaceTeardown();

        declarative.activateDeclarativePopupPanels();
        workspace.activateWorkspacePopupPanels();
        const lateClose = vi.fn();

        const staleActivation = declarative.getDeclarativePopupPanelsActivation();
        declarative.teardownWorkspacePopupPanels();
        declarative.activateDeclarativePopupPanels();
        expect(declarative.isDeclarativePopupPanelsActivationCurrent(staleActivation)).toBe(false);
        expect(declarative.isDeclarativePopupPanelsActivationCurrent(declarative.getDeclarativePopupPanelsActivation())).toBe(true);

        expect(workspace.openWorkspacePopupPanel('regexEditor', { initial: null }, firstHost, lateClose)).toBeInstanceOf(Function);
        expect(workspace.getWorkspacePopupPanels().regexEditor).toHaveLength(1);
        workspace.teardownWorkspacePopupPanels();

        workspace.teardownWorkspacePopupPanels();
        expect(workspace.openWorkspacePopupPanel('regexEditor', { initial: null }, firstHost, lateClose)).toBeInstanceOf(Function);
        expect(workspace.getWorkspacePopupPanels().regexEditor).toHaveLength(0);
        expect(lateClose).toHaveBeenCalledTimes(1);
        workspace.activateWorkspacePopupPanels();
    } finally {
        globalThis.document = previousDocument;
    }
});
