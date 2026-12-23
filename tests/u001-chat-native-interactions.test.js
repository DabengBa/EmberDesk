import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/runtime/chat-interactions.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const initSource = source.slice(source.indexOf('function delegateClick('), source.indexOf('export async function onImageSwiped('));
const NODE_TYPE_ELEMENT = 1;

function setup() {
    const listeners = new Map();
    const form = { addEventListener: vi.fn(), classList: { add: vi.fn() } };
    const input = { files: [], addEventListener: vi.fn(), removeEventListener: vi.fn(), click: vi.fn() };
    const textarea = { addEventListener: vi.fn() };
    const mediaListeners = new Map();
    const chatRoot = {
        contains: () => true,
        addEventListener: (type, fn) => mediaListeners.set(type, [...(mediaListeners.get(type) ?? []), fn]),
    };
    const document = {
        addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
        getElementById: id => ({ chat: chatRoot, file_form: form, file_form_input: input, send_textarea: textarea }[id] ?? null),
    };
    const jq = vi.fn(() => ({ on: vi.fn(), off: vi.fn(), trigger: vi.fn() }));
    const chat = [{ extra: {} }];
    const save = vi.fn(async () => {});
    const emit = vi.fn(async () => {});
    const refresh = vi.fn();
    const hide = vi.fn(async () => {});
    const expand = vi.fn(() => ({ click: vi.fn() }));
    const remove = vi.fn(async () => {});
    const openFile = vi.fn(async () => {});
    const env = {
        document, $: jq, chat, saveChatConditional: save,
        eventSource: { emit, on: vi.fn() }, event_types: { MESSAGE_UPDATED: 'updated', CHAT_CHANGED: 'changed' },
        requireGenerationShellContext: () => ({ scheduleMainChatMessageListPanelRefresh: refresh }),
        hideChatMessageRange: hide, chatElement: chatRoot,
        expandMessageMedia: expand, deleteMessageMedia: remove,
        viewMessageFile: openFile,
        openAttachmentPicker: null, HTMLInputElement: class {}, DragAndDropHandler: class {},
        getChatMessageUiPorts: () => ({ DragAndDropHandler: class {} }),
        checkForCreatorNotesStyles: vi.fn(), console,
    };
    const init = new Function(...Object.keys(env), `${initSource.replace('export ', '')}; return initChatUtilities;`)(...Object.values(env));
    init(() => []);
    return { listeners, mediaListeners, chat, save, emit, refresh, hide, expand, remove, openFile, jq };
}

test('React message action descendants delegate to the matching row without jQuery', async () => {
    const h = setup();
    const row = { getAttribute: name => name === 'mesid' ? '0' : null };
    const button = { closest: selector => selector === '.mes' ? row : null };
    const child = { closest: selector => selector === '.mes_pin' ? button : null };
    for (const listener of h.listeners.get('click') ?? []) listener({ target: child });


    await new Promise(resolve => setImmediate(resolve));
    expect(h.chat[0].extra.pinned).toBe(true);
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(h.emit).toHaveBeenCalledWith('updated', 0);
    expect(h.refresh).toHaveBeenCalledTimes(1);
});

test('media actions delegate from descendants in the chat to the correct message and attachment', () => {
    const h = setup();
    const row = { nodeType: NODE_TYPE_ELEMENT, getAttribute: name => name === 'mesid' ? '4' : null };
    const media = { nodeType: NODE_TYPE_ELEMENT, getAttribute: name => name === 'data-index' ? '2' : null };
    const button = { nodeType: NODE_TYPE_ELEMENT, closest: selector => selector === '.mes' ? row : selector === '.mes_media_container' ? media : null };
    const child = { nodeType: NODE_TYPE_ELEMENT, closest: selector => selector === '.mes_img' ? button : null };
    for (const listener of h.mediaListeners.get('click') ?? []) listener({ target: child });
    expect(h.expand).toHaveBeenCalledWith(4, 2);
    expect(h.jq).not.toHaveBeenCalledWith(row);
});

test('media deletion passes the native row to the message operation', async () => {
    const h = setup();
    const row = { nodeType: NODE_TYPE_ELEMENT, getAttribute: name => name === 'mesid' ? '4' : null };
    const media = { nodeType: NODE_TYPE_ELEMENT, getAttribute: name => name === 'data-index' ? '2' : null };
    const button = { nodeType: NODE_TYPE_ELEMENT, closest: selector => selector === '.mes' ? row : selector === '.mes_media_container' ? media : null };
    const child = { nodeType: NODE_TYPE_ELEMENT, closest: selector => selector === '.mes_media_delete' ? button : null };
    for (const listener of h.mediaListeners.get('click') ?? []) listener({ target: child });
    await new Promise(resolve => setImmediate(resolve));
    expect(h.remove).toHaveBeenCalledWith(4, 2, row);
    expect(h.jq).not.toHaveBeenCalledWith(row);
});

test('retired prompt toggles do not dispatch; file-open keeps row indices', async () => {
    const h = setup();
    const row = { nodeType: NODE_TYPE_ELEMENT, getAttribute: name => name === 'mesid' ? '8' : null };
    const file = { nodeType: NODE_TYPE_ELEMENT, getAttribute: name => name === 'data-index' ? '3' : null };
    const button = { nodeType: NODE_TYPE_ELEMENT, closest: selector => selector === '.mes' ? row : selector === '.mes_file_container' ? file : null };
    for (const selected of ['.mes_hide', '.mes_unhide', '.mes_file_open']) {
        const child = { nodeType: NODE_TYPE_ELEMENT, closest: selector => selector === selected ? button : null };
        for (const listener of h.listeners.get('click') ?? []) listener({ target: child });
    }
    await new Promise(resolve => setImmediate(resolve));
    expect(h.hide).not.toHaveBeenCalled();
    expect(h.openFile).toHaveBeenCalledWith(8, 3);
});
test('embedding twice replaces the prior picker handler and updates the latest message', async () => {
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/runtime/chat-attachments.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const embedSource = source.slice(source.indexOf('function embedMessageFile('), source.indexOf('\n/**\n * Appends file content'));
    class Input {
        files = [{ name: 'note.txt' }];
        listeners = new Set();
        addEventListener(_type, fn) { this.listeners.add(fn); }
        removeEventListener(_type, fn) { this.listeners.delete(fn); }
        click() {}
    }
    const input = new Input();
    const messages = [{}, {}];
    const populate = vi.fn(async () => {});
    const emit = vi.fn(async () => {});
    const append = vi.fn();
    const save = vi.fn(async () => {});
    const env = {
        document: { getElementById: () => input }, HTMLInputElement: Input, chat: messages,
        $: () => { throw new Error('embed picker must not depend on jQuery'); },
        validateFile: async () => true, populateFileAttachment: populate, appendMediaToMessage: append,
        eventSource: { emit }, event_types: { MESSAGE_FILE_EMBEDDED: 'embedded' },
        saveChatConditional: save, SCROLL_BEHAVIOR: { KEEP: 'keep' }, console,
    };
    const embed = new Function(...Object.keys(env), `let embedChangeHandler; ${embedSource}; return embedMessageFile;`)(...Object.values(env));
    embed(0, 'old-row');
    embed(1, 'new-row');
    expect(input.listeners.size).toBe(1);
    for (const listener of input.listeners) await listener({ target: input });
    expect(populate).toHaveBeenCalledWith(messages[1], 'embed_file_input');
    expect(emit).toHaveBeenCalledWith('embedded', 1);
    expect(append).toHaveBeenCalledWith(messages[1], 'new-row', 'keep');
    expect(save).toHaveBeenCalledTimes(1);
});

test('attachment picker merges the latest selection once without jQuery', async () => {
    class Input {
        files = [{ name: 'old' }];
        listeners = new Set();
        addEventListener(type, fn) { if (type === 'change') this.listeners.add(fn); }
        removeEventListener(type, fn) { if (type === 'change') this.listeners.delete(fn); }
        click() {}
    }
    const input = new Input();
    class Transfer {
        files = [];
        items = { add: file => this.files.push(file) };
    }
    const attach = vi.fn(async () => {});

    const merge = vi.fn((old, current) => [...old, ...current]);
    const document = {
        addEventListener() {},
        getElementById: id => id === 'file_form_input' ? input : id === 'send_textarea' ? { addEventListener() {} } : null,
    };
    const env = {
        document, HTMLInputElement: Input, DataTransfer: Transfer, merge,
        $: element => {
            if (element === input) throw Error('picker must not depend on jQuery');
            return { on() {} };
        },
        openAttachmentPicker: null, onFileAttach: attach, isSameFile: () => false,
        eventSource: { on() {} }, event_types: { CHAT_CHANGED: 'changed' },
        chatElement: { addEventListener() {} }, DragAndDropHandler: class {}, getChatMessageUiPorts: () => ({ DragAndDropHandler: class {} }), checkForCreatorNotesStyles() {},
    };
    const init = new Function(...Object.keys(env), `${initSource.replace('export ', '')}; return () => { initChatUtilities(merge); return openAttachmentPicker; };`)(...Object.values(env));
    const open = init();
    open();
    open();
    input.files = [{ name: 'new' }];
    expect(input.listeners.size).toBe(1);
    for (const listener of input.listeners) await listener();
    expect(attach).toHaveBeenCalledWith([{ name: 'old' }, { name: 'new' }]);
});

test('expanded editor copies input back to its original field and emits a bubbling input event', async () => {
    const listeners = [];
    const original = {
        value: 'original', dataset: { macros: '' }, classList: { contains: () => true },
        getAttribute: name => name === 'aria-label' ? 'Description' : null,
        hasAttribute: () => false,
        labels: [], previousElementSibling: null, selectionStart: 1, selectionEnd: 3,
        dispatchEvent: vi.fn(),
    };
    const created = [];
    const document = {
        addEventListener: (type, fn) => { if (type === 'click') listeners.push(fn); },
        getElementById: id => id === 'description' ? original : id === 'send_textarea' ? { addEventListener() {} } : null,
        createElement: tag => {
            const element = { tag, dataset: {}, classList: { add() {} }, setAttribute() {}, append() {}, appendChild() {}, addEventListener(type, fn) { this[type] = fn; }, focus() {}, setSelectionRange: vi.fn() };
            created.push(element);
            return element;
        },
    };
    const popup = vi.fn(async (_wrapper, _type, _text, options) => options.onOpen());
    class FakeEvent { constructor(type, options) { this.type = type; this.bubbles = options.bubbles; } }
    const env = {
        document, Event: FakeEvent, $: () => { throw Error('editor must not depend on jQuery'); },
        callGenericPopup: popup, POPUP_TYPE: { TEXT: 'text' }, t: strings => strings[0],
        openAttachmentPicker: null, chatElement: { addEventListener() {} }, DragAndDropHandler: class {},
        getChatMessageUiPorts: () => ({ DragAndDropHandler: class {}, callGenericPopup: popup, POPUP_TYPE: { TEXT: 'text' } }),
        eventSource: { on() {} }, event_types: { CHAT_CHANGED: 'changed' }, checkForCreatorNotesStyles() {},
    };
    // Other, not-yet-migrated registrations remain jQuery-based.
    env.$ = element => {
        if (element === document) return { on() {} };
        if (element === '#creators_note_styles_button') return { on() {} };
        throw Error('editor must not depend on jQuery');
    };
    new Function(...Object.keys(env), `${initSource.replace('export ', '')}; initChatUtilities(() => []);`)(...Object.values(env));
    const button = { getAttribute: name => name === 'data-for' ? 'description' : null };
    const child = { closest: selector => selector === '.editor_maximize' ? button : null };
    const event = { target: child, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    for (const listener of listeners) listener(event);
    const textarea = created.find(element => element.tag === 'textarea');
    expect(textarea.value).toBe('original');
    expect(textarea.dataset.macrosAutocomplete).toBe('always');
    expect(textarea.setSelectionRange).toHaveBeenCalledWith(1, 3);
    textarea.value = 'updated';
    textarea.input();
    expect(original.value).toBe('updated');
    expect(original.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'input', bubbles: true }));
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalled();
});

test('creator styles button registers natively and preserves its state classes', () => {
    const clickHandlers = [];
    const toggle = vi.fn();
    const button = { addEventListener: (type, fn) => { if (type === 'click') clickHandlers.push(fn); }, classList: { toggle } };
    const document = {
        addEventListener() {},
        getElementById: id => id === 'creators_note_styles_button' ? button : id === 'send_textarea' ? { addEventListener() {} } : null,
    };
    const dialog = vi.fn();
    const env = {
        document, $: () => { throw Error('creator styles button must not use jQuery'); },
        openGlobalStylesPreferenceDialog: dialog, openAttachmentPicker: null,
        chatElement: { addEventListener() {} }, DragAndDropHandler: class {}, getChatMessageUiPorts: () => ({ DragAndDropHandler: class {} }), eventSource: { on() {} },
        event_types: { CHAT_CHANGED: 'changed' }, checkForCreatorNotesStyles() {},
    };
    new Function(...Object.keys(env), `${initSource.replace('export ', '')}; initChatUtilities(() => []);`)(...Object.values(env));
    const event = { stopPropagation: vi.fn() };
    expect(clickHandlers).toHaveLength(1);
    clickHandlers[0](event);
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(dialog).toHaveBeenCalled();

    const styles = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/messages/chat-creator-styles.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    const fn = styles.slice(styles.indexOf('function setGlobalStylesButtonClass('));
    const setClass = new Function('document', '$', `${fn}; return setGlobalStylesButtonClass;`)(document, env.$);
    setClass(null);
    setClass(true);
    setClass(false);
    expect(toggle.mock.calls).toEqual([
        ['empty', true], ['allowed', false], ['forbidden', false],
        ['empty', false], ['allowed', true], ['forbidden', false],
        ['empty', false], ['allowed', false], ['forbidden', true],
    ]);
});
