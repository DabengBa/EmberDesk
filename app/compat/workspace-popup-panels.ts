import type { RegexEditorHandle, RegexDebugGroup, RegexDebugResult, RegexDebuggerHandle, RegexScript } from '../components/regex/regex-types';
import type { RegexImportTargetHandle } from '../components/regex/RegexImportTargetControl';
import type { ToolBinding } from '../lib/tool-bindings-service';

export { getDeclarativePopupPanelsActivation, isDeclarativePopupPanelsActivationCurrent } from './declarative-popup-panels';

export type WorkspacePopupPanelKind = 'regexEditor' | 'regexDebugger' | 'regexImportTarget' | 'toolBindingEditor';

type MutableRef<T> = { current: T | null };

export type WorkspacePopupPanelProps = {
    regexEditor: {
        initial?: RegexScript | null;
        ref?: MutableRef<RegexEditorHandle>;
        onRun?: (script: RegexScript, input: string) => string;
        infoFor?: (script: RegexScript) => string;
    };
    regexDebugger: {
        getGroups?: () => RegexDebugGroup[];
        reorder?: (key: string, ids: string[]) => Promise<'saved'>;
        runForDebug?: (
            groups: RegexDebugGroup[],
            input: string,
            options: { displayMode: 'replace' | 'highlight'; renderMode: 'text' | 'message' },
        ) => RegexDebugResult;
        openEditor?: (type: import('../components/regex/regex-list-types').RegexScriptType, id?: string) => void;
        commands?: { openStepsPopup(html: string): void; openFinalPopup(result: { text: string; html?: string }): void };
        ref?: MutableRef<RegexDebuggerHandle>;
    };
    regexImportTarget: {
        characterName?: string;
        presetName?: string;
        ref?: MutableRef<RegexImportTargetHandle>;
    };
    toolBindingEditor: {
        existing: ToolBinding | null;
        bindings: ToolBinding[];
        controller: { submit: () => ToolBinding | null; registerSubmit(submit: () => ToolBinding | null): () => void };
    };
};

export type WorkspacePopupPanelSnapshot<K extends WorkspacePopupPanelKind> = {
    revision: number;
    instance: number;
    host: HTMLElement | null;
    props: WorkspacePopupPanelProps[K] | null;
    close: (() => void) | null;
};

type WorkspacePopupPanelSnapshots = { [K in WorkspacePopupPanelKind]: WorkspacePopupPanelSnapshot<K>[] };

type AnyWorkspacePopupPanelProps = WorkspacePopupPanelProps[WorkspacePopupPanelKind];

export interface WorkspacePopupPanelPorts {
    onError(kind: WorkspacePopupPanelKind, error: unknown): void;
}

export const WORKSPACE_POPUP_PANELS_EVENT = 'emberdesk:workspace-popup-panels';
export const WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT = 'emberdesk:workspace-popup-panels-teardown';

type PopupPanelScope = typeof globalThis & {
    __emberDeskWorkspacePopupPanelProps?: WorkspacePopupPanelSnapshots;
    __emberDeskWorkspacePopupPanelPorts?: WorkspacePopupPanelPorts;
    __emberDeskWorkspacePopupPanelInstance?: number;
    __emberDeskWorkspacePopupPanelsTornDown?: boolean;
};

function scope(): PopupPanelScope {
    return globalThis as PopupPanelScope;
}

function snapshots(): WorkspacePopupPanelSnapshots {
    return scope().__emberDeskWorkspacePopupPanelProps ??= {
        regexEditor: [],
        regexDebugger: [],
        regexImportTarget: [],
        toolBindingEditor: [],
    };
}

function emptySnapshots(): WorkspacePopupPanelSnapshots {
    return {
        regexEditor: [],
        regexDebugger: [],
        regexImportTarget: [],
        toolBindingEditor: [],
    };
}

function dispatchEvent(type: string): void {
    if (typeof document === 'undefined' || typeof document.dispatchEvent !== 'function') return;
    document.dispatchEvent(new Event(type));
}

function notify(): void {
    dispatchEvent(WORKSPACE_POPUP_PANELS_EVENT);
}

function commit<K extends WorkspacePopupPanelKind>(kind: K, panels: WorkspacePopupPanelSnapshot<K>[]): void {
    const next = { ...snapshots(), [kind]: panels };
    scope().__emberDeskWorkspacePopupPanelProps = next as WorkspacePopupPanelSnapshots;
    notify();
}

export function subscribeWorkspacePopupPanels(listener: () => void): () => void {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => undefined;
    document.addEventListener(WORKSPACE_POPUP_PANELS_EVENT, listener);
    return () => document.removeEventListener(WORKSPACE_POPUP_PANELS_EVENT, listener);
}

// WorkspaceHost setup calls this on every mount, including the second Strict
// Mode setup pass. A route exit leaves the teardown flag set, so publications
// that resolve after the owner is gone cannot recreate empty dialogs.
export function activateWorkspacePopupPanels(): void {
    scope().__emberDeskWorkspacePopupPanelsTornDown = false;
}

export function getWorkspacePopupPanels(): WorkspacePopupPanelSnapshots {
    return snapshots();
}

export function installWorkspacePopupPanelPorts(ports: WorkspacePopupPanelPorts): void {
    scope().__emberDeskWorkspacePopupPanelPorts = ports;
}

export function openWorkspacePopupPanel<K extends WorkspacePopupPanelKind>(
    kind: K,
    props: WorkspacePopupPanelProps[K],
    host: HTMLElement,
    close?: (() => void) | null,
): () => void {
    if (scope().__emberDeskWorkspacePopupPanelsTornDown) return () => undefined;
    const current = snapshots()[kind] as WorkspacePopupPanelSnapshot<K>[];
    const instance = (scope().__emberDeskWorkspacePopupPanelInstance ??= 0) + 1;
    scope().__emberDeskWorkspacePopupPanelInstance = instance;
    const revision = (current.at(-1)?.revision ?? 0) + 1;
    commit(kind, [...current, { revision, host, props, instance, close: close ?? null }]);
    let released = false;
    return () => {
        if (released) return;
        released = true;
        const latest = snapshots()[kind] as WorkspacePopupPanelSnapshot<K>[];
        if (!latest.some(panel => panel.instance === instance)) return;
        commit(kind, latest.filter(panel => panel.instance !== instance));
    };
}

export function closeWorkspacePopupPanel(kind: WorkspacePopupPanelKind): void {
    if (snapshots()[kind].length === 0) return;
    commit(kind, []);
}

export function releaseWorkspacePopupPanel(kind: WorkspacePopupPanelKind, props: AnyWorkspacePopupPanelProps): void {
    const current = snapshots()[kind];
    const panel = current.find(entry => entry.props === props);
    if (!panel?.host) return;
    commit(kind, current.filter(entry => entry !== panel));
}

export function teardownWorkspacePopupPanels(): void {
    scope().__emberDeskWorkspacePopupPanelsTornDown = true;
    const current = snapshots();
    const next = emptySnapshots();
    const ownedClose: Array<() => void> = [];
    for (const kind of Object.keys(current) as WorkspacePopupPanelKind[]) {
        for (const panel of current[kind]) if (panel.close) ownedClose.push(panel.close);
    }
    for (const close of ownedClose) {
        try {
            close();
        } catch (error) {
            console.error('Workspace popup panel teardown failed', error);
        }
    }
    scope().__emberDeskWorkspacePopupPanelProps = next;
    notify();
    dispatchEvent(WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT);
}

export function subscribeWorkspacePopupPanelTeardown(listener: () => void): () => void {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => undefined;
    document.addEventListener(WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT, listener);
    return () => document.removeEventListener(WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT, listener);
}

export function reportWorkspacePopupPanelError(kind: WorkspacePopupPanelKind, error: unknown): void {
    scope().__emberDeskWorkspacePopupPanelPorts?.onError(kind, error);
}
