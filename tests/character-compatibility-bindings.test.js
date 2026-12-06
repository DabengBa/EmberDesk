import { expect, jest, test } from '@jest/globals';
import { createCharacterCompatibilityBindings } from '../app/lib/characters/compatibility-bindings.js';

test('drop delegates URL only for empty files and retains the same files array', async () => {
    let drop;
    class Handler { constructor(selector, callback, options) { expect(selector).toBe('body'); expect(options).toEqual({ noAnimation: true }); drop = callback; } }
    const calls = [];
    const bindings = createCharacterCompatibilityBindings({ document: {}, DragAndDropHandler: Handler,
        importFromURL: async (items, files) => { calls.push(items); files.push('url-file'); },
        processDroppedFiles: async files => { calls.push([...files]); },
    });
    expect(bindings.bindCharacterCardDrop()).toBeInstanceOf(Handler);
    await drop([], { originalEvent: { dataTransfer: { items: 'uri' } } });
    await drop(['file'], {});
    expect(calls).toEqual(['uri', ['url-file'], ['file']]);
});

test('management controls dispatch live targets and reset the select after completion', async () => {
    const handlers = {};
    const doc = { getElementById: id => ({ addEventListener: (event, handler) => { handlers[id] = handler; } }), querySelector: () => null };
    const calls = [];
    const bindings = createCharacterCompatibilityBindings({ document: doc,
        getCharacterCardTarget: () => 'target', getCharacterSource: () => 'source',
        chooseCharacterReplacement: async (...args) => calls.push(args),
        importEmbeddedWorldInfo: async () => calls.push('import'), saveCharacterDebounced: () => calls.push('save'),
        emitManagementDropdown: async target => calls.push(target),
        confirmCharacterDeletion: jest.fn(), duplicateCharacter: jest.fn(),
    });
    bindings.bindCharacterControls();
    for (const id of ['replace_update', 'import_character_info', 'extension-action']) {
        const target = { selectedOptions: [{ id }], selectedIndex: 2 };
        await handlers['char-management-dropdown']({ target });
        expect(target.selectedIndex).toBe(0);
    }
    handlers.delete_button(); handlers.dupe_button();
    expect(calls).toEqual([['target', 'source'], 'import', 'save', 'extension-action']);
});
