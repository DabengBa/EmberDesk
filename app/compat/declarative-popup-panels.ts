import type { CharacterWorldInfoEditorProps } from '../components/character-world-info/CharacterWorldInfoEditor';
import type { BulkTagEditorProps } from '../components/tags/BulkTagEditor';
import type { TagManagementProps } from '../components/tags/TagManagement';

export const TAG_MANAGEMENT_PROPS_EVENT = 'emberdesk:tag-management-popup-props';
export const BULK_TAG_EDITOR_PROPS_EVENT = 'emberdesk:bulk-tag-editor-popup-props';
export const CHARACTER_WORLD_INFO_EDITOR_PROPS_EVENT = 'emberdesk:character-world-info-editor-popup-props';
export const WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT = 'emberdesk:workspace-popup-panels-teardown';

export interface DeclarativePopupSnapshot<T> {
    host: HTMLElement | null;
    props: T | null;
    revision: number;
    instance: number;
    close: (() => void) | null;
}

interface SnapshotMap {
    tagManagement: DeclarativePopupSnapshot<TagManagementProps>[];
    bulkTagEditor: DeclarativePopupSnapshot<BulkTagEditorProps>[];
    characterWorldInfoEditor: DeclarativePopupSnapshot<CharacterWorldInfoEditorProps>[];
}

type PanelKey = keyof SnapshotMap;
type PanelProps<K extends PanelKey> = NonNullable<SnapshotMap[K][number]['props']>;
type PanelScope = typeof globalThis & {
    __emberDeskDeclarativePopupPanels?: SnapshotMap;
    __emberDeskDeclarativePopupInstance?: number;
    __emberDeskDeclarativePopupPanelsTornDown?: boolean;
    __emberDeskDeclarativePopupPanelsActivation?: number;
};

const EVENTS: Record<PanelKey, string> = {
    tagManagement: TAG_MANAGEMENT_PROPS_EVENT,
    bulkTagEditor: BULK_TAG_EDITOR_PROPS_EVENT,
    characterWorldInfoEditor: CHARACTER_WORLD_INFO_EDITOR_PROPS_EVENT,
};

function scope(): PanelScope {
    return globalThis as PanelScope;
}

function emptyRoot(): SnapshotMap {
    return {
        tagManagement: [],
        bulkTagEditor: [],
        characterWorldInfoEditor: [],
    };
}

function root(): SnapshotMap {
    return scope().__emberDeskDeclarativePopupPanels ??= emptyRoot();
}

function dispatchEvent(type: string): void {
    if (typeof document === 'undefined' || typeof document.dispatchEvent !== 'function') return;
    document.dispatchEvent(new Event(type));
}

function notify(key: PanelKey): void {
    dispatchEvent(EVENTS[key]);
}

function notifyAll(): void {
    dispatchEvent(WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT);
}

function subscribe<K extends PanelKey>(key: K, listener: () => void): () => void {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => undefined;
    document.addEventListener(EVENTS[key], listener);
    return () => document.removeEventListener(EVENTS[key], listener);
}

export function activateDeclarativePopupPanels(): void {
    if (!scope().__emberDeskDeclarativePopupPanelsTornDown) return;
    scope().__emberDeskDeclarativePopupPanelsTornDown = false;
    scope().__emberDeskDeclarativePopupPanelsActivation = (scope().__emberDeskDeclarativePopupPanelsActivation ?? 1) + 1;
}

// Native open actions can await optional assets (for example the tag color
// picker). Capture the owner generation when the action starts so a late
// resolve after route exit/re-entry cannot publish into the new workspace.
export function getDeclarativePopupPanelsActivation(): number {
    return (scope().__emberDeskDeclarativePopupPanelsActivation ??= 1);
}

// Returns false when an open action captured before a teardown/re-entry now
// resolves into a different workspace activation. Native callers use this to
// avoid constructing an empty dialog for the abandoned activation.
export function isDeclarativePopupPanelsActivationCurrent(activation: number): boolean {
    return !scope().__emberDeskDeclarativePopupPanelsTornDown && getDeclarativePopupPanelsActivation() === activation;
}

// useSyncExternalStore compares getSnapshot() with Object.is, so every
// published transition must replace the root, not mutate an existing entry.
function commitPanels<K extends PanelKey>(key: K, panels: DeclarativePopupSnapshot<PanelProps<K>>[]): void {
    scope().__emberDeskDeclarativePopupPanels = { ...root(), [key]: panels } as SnapshotMap;
    notify(key);
}

function publish<K extends PanelKey>(key: K, host: HTMLElement, props: PanelProps<K>, close: (() => void) | null = null): () => void {
    if (scope().__emberDeskDeclarativePopupPanelsTornDown) return () => undefined;
    const current = root()[key] as DeclarativePopupSnapshot<PanelProps<K>>[];
    const instance = (scope().__emberDeskDeclarativePopupInstance ??= 0) + 1;
    scope().__emberDeskDeclarativePopupInstance = instance;
    const revision = (current.at(-1)?.revision ?? 0) + 1;
    commitPanels(key, [...current, { host, props, revision, instance, close }]);
    let released = false;
    return () => {
        if (released) return;
        released = true;
        const latest = root()[key] as DeclarativePopupSnapshot<PanelProps<K>>[];
        if (!latest.some(entry => entry.instance === instance)) return;
        commitPanels(key, latest.filter(entry => entry.instance !== instance) as DeclarativePopupSnapshot<PanelProps<K>>[]);
    };
}

function clear<K extends PanelKey>(key: K): void {
    const current = root()[key];
    if (current.length === 0) return;
    commitPanels(key, []);
}

function get<K extends PanelKey>(key: K): SnapshotMap[K] {
    return root()[key] as SnapshotMap[K];
}

export function teardownWorkspacePopupPanels(): void {
    scope().__emberDeskDeclarativePopupPanelsTornDown = true;
    scope().__emberDeskDeclarativePopupPanelsActivation = (scope().__emberDeskDeclarativePopupPanelsActivation ?? 1) + 1;
    const current = root();
    let next: SnapshotMap | null = null;
    const ownedClose: Array<() => void> = [];
    for (const key of Object.keys(current) as PanelKey[]) {
        if (current[key].length === 0) continue;
        next ??= { ...current };
        for (const panel of current[key]) if (panel.close) ownedClose.push(panel.close);
        (next as unknown as Record<string, unknown>)[key] = [];
    }
    for (const close of ownedClose) {
        try {
            close();
        } catch (error) {
            console.error('Declarative popup panel teardown failed', error);
        }
    }
    if (!next) return;
    scope().__emberDeskDeclarativePopupPanels = next;
    for (const key of Object.keys(next) as PanelKey[]) notify(key);
    notifyAll();
}

export function subscribeWorkspacePopupPanelTeardown(listener: () => void): () => void {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => undefined;
    document.addEventListener(WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT, listener);
    return () => document.removeEventListener(WORKSPACE_POPUP_PANELS_TEARDOWN_EVENT, listener);
}

export function subscribeTagManagementProps(listener: () => void): () => void {
    return subscribe('tagManagement', listener);
}

export function getTagManagementProps(): DeclarativePopupSnapshot<TagManagementProps>[] {
    return get('tagManagement');
}
export const getTagManagementPropsSnapshot = (): DeclarativePopupSnapshot<TagManagementProps>[] => root().tagManagement;

export function publishTagManagementProps(host: HTMLElement, props: TagManagementProps, close?: (() => void) | null): () => void {
    return publish('tagManagement', host, props, close ?? null);
}

export function clearTagManagementProps(): void {
    clear('tagManagement');
}

export function subscribeBulkTagEditorProps(listener: () => void): () => void {
    return subscribe('bulkTagEditor', listener);
}

export function getBulkTagEditorProps(): DeclarativePopupSnapshot<BulkTagEditorProps>[] {
    return get('bulkTagEditor');
}
export const getBulkTagEditorPropsSnapshot = (): DeclarativePopupSnapshot<BulkTagEditorProps>[] => root().bulkTagEditor;

export function publishBulkTagEditorProps(host: HTMLElement, props: BulkTagEditorProps, close?: (() => void) | null): () => void {
    return publish('bulkTagEditor', host, props, close ?? null);
}

export function clearBulkTagEditorProps(): void {
    clear('bulkTagEditor');
}

export function subscribeCharacterWorldInfoEditorProps(listener: () => void): () => void {
    return subscribe('characterWorldInfoEditor', listener);
}

export function getCharacterWorldInfoEditorProps(): DeclarativePopupSnapshot<CharacterWorldInfoEditorProps>[] {
    return get('characterWorldInfoEditor');
}
export const getCharacterWorldInfoEditorPropsSnapshot = (): DeclarativePopupSnapshot<CharacterWorldInfoEditorProps>[] => root().characterWorldInfoEditor;

export function publishCharacterWorldInfoEditorProps(host: HTMLElement, props: CharacterWorldInfoEditorProps, close?: (() => void) | null): () => void {
    return publish('characterWorldInfoEditor', host, props, close ?? null);
}

export function clearCharacterWorldInfoEditorProps(): void {
    clear('characterWorldInfoEditor');
}
