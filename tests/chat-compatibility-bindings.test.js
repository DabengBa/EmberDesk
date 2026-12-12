import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';

const read = relativePath => readFileSync(new URL(`../${relativePath}`, import.meta.url), 'utf8');

class FakeElement {
    constructor(selector, { disabled = false } = {}) {
        this.selector = selector;
        this.disabled = disabled;
    }

    closest(selector) {
        return selector === this.selector ? this : null;
    }
}

function clickEvent(target, button = 0) {
    return { target, button, stopPropagation: jest.fn(), preventDefault: jest.fn() };
}

function createDocumentStub() {
    const listeners = new Map();
    return {
        addEventListener: jest.fn((type, handler) => {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(handler);
        }),
        listeners,
    };
}

describe('app-owned chat compatibility bindings', () => {
    let createChatCompatibilityBindings;

    beforeEach(async () => {
        ({ createChatCompatibilityBindings } = await import('../app/lib/chat/compatibility-bindings.js'));
    });

    test('delegates compatibility clicks with the original button, disabled and popup rules', async () => {
        const calls = [];
        const documentPort = createDocumentStub();
        const alternate = new FakeElement('.open_alternate_greetings');
        const disabledAlternate = new FakeElement('.open_alternate_greetings', { disabled: true });
        const showMore = new FakeElement('#show_more_messages');
        const library = new FakeElement('.open_characters_library');
        const popup = { completeAffirmative: jest.fn(async () => { calls.push(['complete']); }) };
        const findPopup = jest.fn(node => node === library ? popup : null);
        const openAlternateGreetings = function () { calls.push(['alternate', this]); };
        const loadEarlierChatMessages = jest.fn(async () => { calls.push(['load']); });
        const openCharacterLibrary = jest.fn(() => { calls.push(['library']); });

        const bindings = createChatCompatibilityBindings({
            document: documentPort,
            Element: FakeElement,
            openAlternateGreetings,
            loadEarlierChatMessages,
            getCharacterLibraryPopup: findPopup,
            openCharacterLibrary,
            DragAndDropHandler: class {},
            HTMLInputElement: class {},
            runHistoryRowCommand: jest.fn(),
        });
        bindings.bindChatActions();

        expect(documentPort.addEventListener).toHaveBeenCalledTimes(3);
        expect(documentPort.addEventListener.mock.calls.map(([type]) => type)).toEqual(['click', 'click', 'click']);
        const clickListeners = [...documentPort.listeners.get('click')];

        await clickListeners[0](clickEvent(alternate, 1));
        await clickListeners[0](clickEvent({ parentElement: disabledAlternate }));
        expect(calls).toEqual([]);

        await clickListeners[0](clickEvent({ parentElement: alternate }));
        expect(calls).toEqual([['alternate', alternate]]);
        expect(findPopup).not.toHaveBeenCalled();

        const showMoreEvent = clickEvent(showMore);
        await clickListeners[1](showMoreEvent);
        expect(showMoreEvent.stopPropagation).toHaveBeenCalledTimes(1);
        expect(showMoreEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(calls.at(-1)).toEqual(['load']);
        expect(loadEarlierChatMessages).toHaveBeenCalledTimes(1);

        const libraryEvent = clickEvent(library);
        await clickListeners[2](libraryEvent);
        expect(findPopup).toHaveBeenCalledWith(library);
        expect(calls.slice(-2)).toEqual([['complete'], ['library']]);
        expect(clickListeners).toHaveLength(3);
    });

    test('installs the history drop without a change event and forwards native files', async () => {
        const handlers = [];
        class FakeInput {
            constructor() { this.files = null; }
        }
        const input = new FakeInput();
        const otherInput = {};
        const getElementById = jest.fn(id => id === 'chat_import_file' ? input : otherInput);
        const runHistoryRowCommand = jest.fn(async () => {});

        class FakeDragAndDropHandler {
            constructor(selector, callback) { handlers.push({ selector, callback }); }
        }

        const bindings = createChatCompatibilityBindings({
            document: {
                addEventListener: jest.fn(),
                getElementById,
            },
            Element: FakeElement,
            DragAndDropHandler: FakeDragAndDropHandler,
            HTMLInputElement: FakeInput,
            runHistoryRowCommand,
            openAlternateGreetings: jest.fn(),
            loadEarlierChatMessages: jest.fn(),
            getCharacterLibraryPopup: jest.fn(),
            openCharacterLibrary: jest.fn(),
        });
        bindings.bindHistoryDrop();

        expect(handlers).toHaveLength(1);
        expect(handlers[0].selector).toBe('#select_chat_popup');
        const files = [{ name: 'dropped.json' }];
        await handlers[0].callback({}, { originalEvent: { dataTransfer: { files } } });
        expect(input.files).toBe(files);
        expect(runHistoryRowCommand).toHaveBeenCalledWith('importFiles', input);

        getElementById.mockReturnValue(otherInput);
        await handlers[0].callback({}, { originalEvent: { dataTransfer: { files: [] } } });
        expect(runHistoryRowCommand).toHaveBeenCalledTimes(1);
    });

    test('composition root delegates compatibility behavior to the app owner', () => {
        const native = read('app/compat/workspace-startup-native.ts');
        const entry = read('app/components/workspace/workspace-entry.ts');
        expect(native).toContain('createChatCompatibilityBindings({');
        expect(native).toContain('getCharacterLibraryPopup: (node: Element) => Popup.util.popups.find');
        expect(native).toContain('new URL(\'/scripts/workspace-interaction-commands.js\', location.href)');
        expect(native).toContain('HTMLInputElement, loadEarlierChatMessages, runHistoryRowCommand,');
        expect(native).toContain('openAlternateGreetings, openCharacterLibrary,');
        expect(entry).toContain('...getChatPreparationTasks(openWorkspaceShellCharacterLibrary),');
        expect(read('app/lib/chat/index.js')).toContain('export * from \'./compatibility-bindings.js\';');
    });
});
