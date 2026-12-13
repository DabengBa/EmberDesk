import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, jest, test } from '@jest/globals';

jest.unstable_mockModule('../public/scripts/i18n.js', () => ({ translate: text => text }));

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

async function loadService() {
    return import(`../public/scripts/world-info-workbench-service.js?t=${Date.now()}`);
}

function createBooks() {
    return {
        Ordered: {
            entries: {
                1: { uid: 1, comment: 'Low order', key: [], keysecondary: [], order: 10, position: 0, content: 'a', constant: false, disable: false },
                2: { uid: 2, comment: 'High order', key: [], keysecondary: [], order: 20, position: 1, content: 'b', constant: true, disable: false },
            },
        },
        Empty: { entries: {} },
    };
}

function makeSession(service, books, options = {}) {
    return service.createWorldInfoWorkbenchSession({
        worldNames: Object.keys(books),
        loadWorldInfo: async name => structuredClone(books[name] ?? null),
        saveWorldInfo: async (name, data) => { books[name] = structuredClone(data); },
        getSortOption: options.getSortOption,
    });
}

describe('world info default entry selection and empty editor CTA', () => {
    test('new non-empty book selects the first entry in the configured sorted order', async () => {
        const service = await loadService();
        const books = createBooks();
        const session = makeSession(service, books, {
            getSortOption: () => ({ sortField: 'order', sortOrder: 'desc', sortRule: null }),
        });

        expect(await session.selectWorldName('Ordered')).toBe(true);
        expect(session.getSelectedEntryUid()).toBe('2');
        expect(await session.getReactPanelState()).toMatchObject({
            selectedEntryUid: '2',
            selectedEntry: { uid: '2', comment: 'High order' },
        });
    });

    test('manual clear survives snapshots; dirty draft blocks a switch without overriding selection', async () => {
        const service = await loadService();
        const books = createBooks();
        const session = makeSession(service, books, {
            getSortOption: () => ({ sortField: 'order', sortOrder: 'desc', sortRule: null }),
        });

        await session.selectWorldName('Ordered');
        await session.selectEntry('');
        expect((await session.getReactPanelState()).selectedEntryUid).toBe('');
        expect(session.getSelectedEntryUid()).toBe('');

        let dirty = false;
        session.setSelectionBlocked(() => dirty);
        dirty = true;
        expect(await session.selectWorldName('Empty')).toBe(false);
        expect(session.getSelectedWorldName()).toBe('Ordered');
        expect(session.getSelectedEntryUid()).toBe('');
        dirty = false;
        expect(await session.selectWorldName('Empty')).toBe(true);
        expect(session.getSelectedWorldName()).toBe('Empty');
        expect(session.getSelectedEntryUid()).toBe('');
    });

    test('genuinely empty book stays unselected with creation available', async () => {
        const service = await loadService();
        const books = createBooks();
        const session = makeSession(service, books, {
            getSortOption: () => ({ sortField: 'order', sortOrder: 'desc', sortRule: null }),
        });

        expect(await session.selectWorldName('Empty')).toBe(true);
        const state = await session.getReactPanelState();
        expect(state.selectedEntryUid).toBe('');
        expect(state.selectedEntry).toBeNull();
        expect(state.canCreateEntry).toBe(true);
    });

    test('editor empty state offers a real create action only for an empty active book', () => {
        const editor = read('app/world-info-workbench-entry-editor.tsx');
        const panel = read('app/world-info-workbench-panel.tsx');
        const editorSource = editor.slice(editor.indexOf('export function EntryEditor('));
        expect(editorSource).toContain('data-world-info-react-action="new-entry-editor"');
        expect(editorSource).toContain('commands.createEntry()');
        expect(editorSource).toMatch(/worldName\s*&&\s*canCreateEntry/);
        const paneSource = panel.slice(panel.lastIndexOf('<EntryEditor'));
        expect(paneSource).toContain('canCreateEntry={totalEntryCount === 0 && bridgeState.canCreateEntry}');
    });
});
