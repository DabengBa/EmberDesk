import { expect, test, vi } from 'vitest';

vi.doMock('../app/lib/events.ts', () => ({
    event_types: { CHARACTER_GROUP_OVERLAY_STATE_CHANGE_BEFORE: 'before', CHARACTER_GROUP_OVERLAY_STATE_CHANGE_AFTER: 'after' },
    eventSource: { emit: vi.fn(() => Promise.resolve()) },
}));

const { BulkEditOverlaySelection } = await import('../app/lib/characters/bulk-edit/selection.ts');

test('clear resets the lastSelected anchor so a new bulk session cannot shift-select across sessions', () => {
    class Element extends EventTarget {
        constructor(characterId) {
            super();
            this.attributes = { 'data-chid': String(characterId) };
        }

        getAttribute(name) {
            return this.attributes[name] ?? null;
        }
    }

    const originalDocument = globalThis.document;
    const originalHTMLElement = globalThis.HTMLElement;
    const rows = [1, 2, 3, 4, 5].map(id => new Element(id));
    globalThis.document = { querySelectorAll: () => rows };
    globalThis.HTMLElement = Element;

    try {
        const selection = new BulkEditOverlaySelection();
        selection.add(2);
        selection.lastSelected = { characterId: 2, select: true };

        // An anchor from the previous bulk session must not seed a range in the next one.
        selection.clear();
        expect(selection.lastSelected).toEqual({ characterId: undefined, select: undefined });

        const onToggle = vi.fn();
        selection.toggleCharactersInRange(rows[4], true, {
            containerId: 'rm_print_characters_block',
            characterClass: 'character_select',
            onToggle,
        });
        expect(onToggle).not.toHaveBeenCalled();

        // A fresh anchor still supports normal shift-range selection.
        selection.add(4);
        selection.lastSelected = { characterId: 4, select: true };
        selection.toggleCharactersInRange(rows[1], true, {
            containerId: 'rm_print_characters_block',
            characterClass: 'character_select',
            onToggle,
        });
        expect(onToggle.mock.calls.map(([row]) => row.getAttribute('data-chid'))).toEqual(['2', '3']);
    } finally {
        globalThis.document = originalDocument;
        globalThis.HTMLElement = originalHTMLElement;
    }
});
