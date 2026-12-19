import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';

const read = relative => readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8');

test('popup panel stores publish owner state with independent session cleanup', async () => {
    const store = await import('../app/lib/workspace/declarative-popup-panels.ts');
    const notify = vi.fn();
    const previousDocument = globalThis.document;
    globalThis.document = {
        addEventListener: vi.fn((event, listener) => { if (event === store.TAG_MANAGEMENT_PROPS_EVENT) documentListener = listener; }),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(event => {
            if (event.type === store.TAG_MANAGEMENT_PROPS_EVENT) documentListener?.();
            return true;
        }),
    };
    let documentListener;
    const unsubscribe = store.subscribeTagManagementProps(notify);
    const first = { runtime: { commands: {} } };
    const second = { runtime: { commands: {} } };
    const firstHost = { id: 'first' };
    const secondHost = { id: 'second' };
    try {
        const firstClose = vi.fn();
        const releaseFirst = store.publishTagManagementProps(firstHost, first, firstClose);
        expect(store.getTagManagementProps()).toMatchObject([{ host: firstHost, props: first }]);
        expect(notify).toHaveBeenCalledTimes(1);

        const secondClose = vi.fn();
        const releaseSecond = store.publishTagManagementProps(secondHost, second, secondClose);
        expect(notify).toHaveBeenCalledTimes(2);
        expect(store.getTagManagementProps()).toMatchObject([
            { host: firstHost, props: first },
            { host: secondHost, props: second },
        ]);
        releaseFirst();
        expect(store.getTagManagementProps()).toMatchObject([{ host: secondHost, props: second }]);
        releaseSecond();
        expect(store.getTagManagementProps()).toEqual([]);
        expect(notify).toHaveBeenCalledTimes(4);

        store.publishTagManagementProps(firstHost, first, firstClose);
        store.publishTagManagementProps(secondHost, second, secondClose);
        store.teardownWorkspacePopupPanels();
        expect(firstClose).toHaveBeenCalledTimes(1);
        expect(secondClose).toHaveBeenCalledTimes(1);
        expect(store.getTagManagementProps()).toEqual([]);

        store.teardownWorkspacePopupPanels();
        expect(store.publishTagManagementProps(firstHost, first, firstClose)).toBeInstanceOf(Function);
        expect(store.getTagManagementProps()).toEqual([]);
        expect(firstClose).toHaveBeenCalledTimes(1);
        store.activateDeclarativePopupPanels();
        const staleActivation = store.getDeclarativePopupPanelsActivation();
        store.teardownWorkspacePopupPanels();
        store.activateDeclarativePopupPanels();
        expect(store.isDeclarativePopupPanelsActivationCurrent(staleActivation)).toBe(false);
        expect(store.isDeclarativePopupPanelsActivationCurrent(store.getDeclarativePopupPanelsActivation())).toBe(true);
    } finally {
        store.clearTagManagementProps();
        unsubscribe();
        globalThis.document = previousDocument;
    }
});

test('the three popup surfaces are published declaratively, not mounted imperatively', () => {
    const panels = read('app/workspace-panels.tsx');
    const tags = read('app/lib/tags/index.js') + read('app/lib/tags/popup.js');
    const bulk = read('app/lib/characters/bulk-edit/BulkEditOverlay.js') + read('app/lib/characters/bulk-edit/tag-popup.js');
    const lifecycle = read('app/lib/characters/character-lifecycle-service.js') + read('app/lib/characters/character-lifecycle-world-popup.js');
    const host = read('app/components/workspace/WorkspaceDeclarativePopupPanels.tsx');

    expect(panels).not.toContain('export function mountTagManagement(');
    expect(panels).not.toContain('export function mountBulkTagEditor(');
    expect(panels).not.toContain('export function mountCharacterWorldInfoEditor(');
    expect(panels).toContain('export function publishTagManagementProps(');
    expect(panels).toContain('export function publishBulkTagEditorProps(');
    expect(panels).toContain('export function publishCharacterWorldInfoEditorProps(');
    expect(tags).toContain('publishTagManagementProps(');
    expect(tags).toContain('getDeclarativePopupPanelsActivation()');
    expect(tags).toContain('if (!isDeclarativePopupPanelsActivationCurrent(activation)) return;');
    expect(tags).not.toContain('mountTagManagement(');
    expect(bulk).toContain('publishBulkTagEditorProps(');
    expect(bulk).not.toContain('mountBulkTagEditor(');
    expect(lifecycle).toContain('publishCharacterWorldInfoEditorProps(');
    expect(lifecycle).not.toContain('mountCharacterWorldInfoEditor(');
    expect(host).toContain('useSyncExternalStore');
    expect(host).toContain('createPortal');
});
