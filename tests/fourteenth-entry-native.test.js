import { expect, jest, test } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import { readFileSync, readFileSync as fsRead } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCharacterSaveScheduler } from '../app/lib/characters/authoring-ops.js';
import { createGenerationControls } from '../app/lib/generation/shared-state.ts';
import { createMessageEditDeleteCommands } from '../app/lib/chat/message-edit-delete.js';
import { createCharacterExportPopupAdapter } from '../app/lib/characters/export-popup-adapter.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function probe(expression) {
    return JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '--eval', `
        import { changeMainApi } from ${JSON.stringify(path.join(repoRoot, 'app/lib/settings/connection.ts'))};
        import { createGenerationParamsController } from ${JSON.stringify(path.join(repoRoot, 'app/lib/settings/generation-params.ts'))};
        import { createBackgroundSettingsController } from ${JSON.stringify(path.join(repoRoot, 'app/lib/settings/background.ts'))};
        ${expression}
    `], { cwd: repoRoot, encoding: 'utf8' }));
}

const source = readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
const connectionSource = readFileSync(new URL('../app/lib/settings/connection.ts', import.meta.url), 'utf8');
const generationSource = readFileSync(new URL('../app/lib/settings/generation-params.ts', import.meta.url), 'utf8');
const backgroundSource = readFileSync(new URL('../app/lib/settings/background.ts', import.meta.url), 'utf8');

test('authoring mirror emits a bubbling native input while suppressing edit saves', () => {
    const start = source.indexOf('let authoringMirrorWriteDepth = 0;');
    const end = source.indexOf('function applyCharacterAuthoringSaveModel', start);
    expect(start).toBeGreaterThanOrEqual(0);
    class Event {
        constructor(type, options) { this.type = type; this.bubbles = options.bubbles; }
    }
    const observed = [];
    const input = { value: '', dispatchEvent: event => observed.push({ event, depth: getDepth(), value: input.value }) };
    const document = { querySelector: selector => selector === '#name' ? input : null };
    const [setValue, getDepth] = new Function('document', 'Event', `${source.slice(start, end)}; return [setAuthoringInputValue, () => authoringMirrorWriteDepth];`)(document, Event);
    setValue('#name', 'Alice');
    expect(observed).toEqual([{ event: expect.objectContaining({ type: 'input', bubbles: true }), depth: 1, value: 'Alice' }]);
    expect(getDepth()).toBe(0);
    expect(() => setValue('#missing', null)).not.toThrow();
    input.dispatchEvent = jest.fn(() => { throw new Error('listener failure'); });    expect(() => setValue('#name', '')).toThrow('listener failure');
    expect(getDepth()).toBe(0);
});

test('history highlight passes the native row to the shared motion owner', () => {
    const match = source.match(/highlightRow\(row\)\s*\{[^}]+\}/);
    expect(match).not.toBeNull();
    const highlight = jest.fn();
    const bridge = new Function('flashHighlight', 'debounce_timeout', `return { ${match[0]} };`)(highlight, { extended: 1500 });
    const row = { nodeType: 1 };
    bridge.highlightRow(row);
    expect(highlight).toHaveBeenCalledWith(row, 1500);
});

test('script.js chat facade wires message-id and editor commands through the app chat runtime', () => {
    const start = source.indexOf('import * as chatDomain from');
    const end = source.indexOf('const settingsOwner', start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(source).toContain('return chatOperations.getCurrentChatId(characters, this_chid);');
    expect(source).toContain('setChatMetadata(chatLifecycle.updateChatMetadata(chat_metadata, newValues, reset, getChatMetadataSession, chatMetadataSessions));');
    expect(source).not.toContain('function saveMetadata(');
    const chatOpsSource = readFileSync(new URL('../app/lib/chat/chat-ops-service.js', import.meta.url), 'utf8');
    expect(chatOpsSource).toMatch(/export async function saveMetadata\(\)\s*\{\s*return await saveChatConditional\(\);/);
    expect(source).toContain('return getChatViewCommands().updateViewMessageIds(startIndex);');
    expect(source).toContain('return getChatViewCommands().getFirstDisplayedMessageId();');
    expect(source).toContain('return getChatViewCommands().closeMessageEditor(what);');
    expect(source).toContain('return await renameChatService(oldFileName, newName);');
    expect(source).toContain('addOneMessage: (...args) => messageOperations.addOneMessage(...args),');
    expect(start).toBeLessThan(end);
});

test('chat view commands own message IDs, editor close and metadata delegation in the app layer', () => {
    const moduleSource = readFileSync(new URL('../app/lib/chat/view-commands.js', import.meta.url), 'utf8');
    const labels = [{ textContent: '' }, { textContent: '' }];
    const rows = labels.map(label => ({
        attributes: {}, classList: { remove: jest.fn(), add: jest.fn() },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        getAttribute(name) { return this.attributes[name]; },
        querySelectorAll: selector => selector === '.mesIDDisplay' ? [label] : [],
    }));
    const summary = { classList: { remove: jest.fn() } };
    const chatElement = { querySelectorAll: selector => selector === '.mes[mesid]' ? rows : [...rows, summary] };
    const document = { querySelectorAll: () => rows };
    const updateEditArrowClasses = jest.fn();
    const cancelMessageEdit = jest.fn();
    const cancelMessageReasoningEdit = jest.fn();
    const commands = { cancelMessageEdit, cancelMessageReasoningEdit };
    const state = { this_edit_mes_id: 3, mainChatMessageUiState: new Map([[1, { reasoningEditing: true }], [2, {}]]) };
    const saveChatConditional = jest.fn(async () => 'saved');
    const create = new Function('document', `return (${moduleSource.replace(/^export function createChatViewCommands/m, 'function createChatViewCommands')});`);
    const view = create()({
        document,
        getChatElement: () => chatElement,
        getFirstDisplayedMessageId: () => 10,
        updateEditArrowClasses,
        getChatMessageCommands: () => commands,
        state,
        saveChatConditional,
    });
    view.updateViewMessageIds();
    expect(rows.map(row => row.attributes.mesid)).toEqual(['10', '11']);
    expect(labels.map(label => label.textContent)).toEqual(['#10', '#11']);
    expect(summary.classList.remove).toHaveBeenCalledWith('last_mes');
    expect(rows[1].classList.add).toHaveBeenCalledWith('last_mes');
    expect(updateEditArrowClasses).toHaveBeenCalledTimes(1);
    expect(view.getFirstDisplayedMessageId()).toBe(10);
    view.closeMessageEditor('all');
    expect(cancelMessageEdit).toHaveBeenCalledWith(3);
    expect(cancelMessageReasoningEdit).toHaveBeenCalledTimes(1);
    expect(cancelMessageReasoningEdit).toHaveBeenCalledWith(1);
    return expect(view.saveMetadata()).resolves.toBe('saved');
});


test('dialogue popup delegates to the typed runtime owner', async () => {
    const start = source.indexOf('let legacyDialogueRuntime = createLegacyDialogueRuntime(');
    const end = source.indexOf('\n}\n', source.indexOf('export function callPopup(', start)) + 2;
    const runtime = { callPopup: jest.fn(() => Promise.resolve('done')) };
    const run = new Function('createLegacyDialogueRuntime', 'document', 'transitionOpacity', 'animation_duration', 'animation_easing', 't', 'Node', `${source.slice(start, end).replace('export ', '')}; return callPopup;`)(() => runtime, {}, jest.fn(), 0, 'linear', strings => strings[0], class {});
    await expect(run('hello', 'input', 'value', { wide: true, rows: 3 })).resolves.toBe('done');
    expect(runtime.callPopup).toHaveBeenCalledWith('hello', 'input', 'value', { wide: true, rows: 3 });
});

test('temporary chat status updates hidden and aria state without jQuery', () => {
    const start = source.indexOf('function setTemporaryChatStatus(');
    const end = source.indexOf('function syncTemporaryChatStatus(', start);
    const status = { hidden: null, setAttribute: jest.fn() };
    const run = new Function('document', `${source.slice(start, end)}; return setTemporaryChatStatus;`)({ getElementById: () => status });
    run(true);
    expect(status.hidden).toBe(false);
    expect(status.setAttribute).toHaveBeenLastCalledWith('aria-hidden', 'false');
    run(false);
    expect(status.hidden).toBe(true);
    expect(status.setAttribute).toHaveBeenLastCalledWith('aria-hidden', 'true');
});

test('bulk delete opens the shared controller only when generation is idle', () => {
    const start = source.indexOf('function openMessageDelete()');
    const end = source.indexOf('\n}', start) + 2;
    expect(start).toBeGreaterThanOrEqual(0);
    expect(source.slice(start, end)).toContain('messageEditDeleteCommands.openMessageDelete()');
    const open = jest.fn();
    const close = jest.fn();
    const makeRun = generating => createMessageEditDeleteCommands({
        getChat: () => [],
        regexPlacement: {},
        regexEdit: value => value,
        substitute: value => value,
        removeMacros: value => value,
        closeMessageEditor: close,
        isGenerating: () => generating,
        getBulkDeleteController: () => ({ open }),
        translate: strings => strings[0],
    });
    makeRun(false).openMessageDelete();
    makeRun(true).openMessageDelete();
    expect(close).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('Select a message to delete it and every message after it.');
});

test('edit-text application delegates to the chat-owned command owner', () => {
    const start = source.indexOf('function applyMessageEditText(');
    const end = source.indexOf('\n}', start) + 2;
    expect(start).toBeGreaterThanOrEqual(0);
    expect(source.slice(start, end)).toContain('return messageEditDeleteCommands.applyMessageEditText(messageId, inputText);');
});

test('generation preset synchronizes both paired controls, leaving absent values unchanged', () => {
    const result = probe(`
        const inputs = Object.fromEntries(['amount_gen', 'amount_gen_counter', 'max_context', 'max_context_counter'].map(id => [id, { value: '' }]));
        let amount_gen, max_context;
        const controller = createGenerationParamsController({
            document: { getElementById: id => inputs[id] },
            setAmountGen: v => { amount_gen = v; },
            getAmountGen: () => amount_gen,
            setMaxContext: v => { max_context = v; },
            getMaxContext: () => max_context,
        });
        controller({ genamt: 42 });
        const afterAmount = JSON.parse(JSON.stringify(inputs));
        controller({ max_length: 1024 });
        console.log(JSON.stringify({ afterAmount, afterMax: inputs }));
    `);
    expect(result.afterAmount).toMatchObject({ amount_gen: { value: '42' }, amount_gen_counter: { value: '42' }, max_context: { value: '' }, max_context_counter: { value: '' } });
    expect(result.afterMax).toMatchObject({ amount_gen: { value: '42' }, amount_gen_counter: { value: '42' }, max_context: { value: '1024' }, max_context_counter: { value: '1024' } });
});

test('stop button emits generation end once when transitioning from visible', () => {
    const button = { style: { display: 'none', removeProperty(prop) { if (prop === 'display') this.display = ''; } } };
    const emit = jest.fn();
    const publishChatEvent = (event, value) => emit(event === 'CHAT_CHANGED' ? 'change' : event, value);
    const { showStopButton: show, hideStopButton: hide } = createGenerationControls({
        document: { body: { dataset: {} }, getElementById: id => id === 'mes_stop' ? button : null },
        resetTerminal() {},
        emitEnded: emit,
        mountMessageList() {},
    });
    show();
    expect(button.style.display).toBe('flex');
    hide();
    hide();
    expect(button.style.display).toBe('');
    expect(emit).toHaveBeenCalledTimes(1);

});

test('API selection displays openai controls and invokes existing setup in order', () => {
    const result = probe(`
        const nodes = Object.fromEntries(['openai_settings', 'openai_api-presets', 'range_block_openai'].map(id => [id, { style: {} }]));
        const calls = [];
        changeMainApi({
            document: { getElementById: id => nodes[id] },
            getMainApi: () => undefined,
            setMainApi: v => calls.push('setMainApi:' + v),
            setOnlineStatus: () => calls.push('status'),
            validateDisabledSamplers: () => calls.push('samplers'),
            setupChatCompletionPromptManager: () => calls.push('prompts'),
            forceCharacterEditorTokenize: () => calls.push('tokenize'),
            oaiSettings: {},
        }, 'openai');
        console.log(JSON.stringify({ nodes, calls }));
    `);
    expect(result.nodes.openai_settings.style.display).toBe('block');
    expect(result.nodes.range_block_openai.style.display).toBe('block');
    expect(result.nodes['openai_api-presets'].style.display).toBe('flex');
    expect(result.calls).toEqual(['setMainApi:openai', 'status', 'samplers', 'prompts', 'tokenize']);
});

test('authoring mode and generation progress use native state', () => {
    const modeStart = source.indexOf('function getCurrentCharacterAuthoringMode()');
    const modeEnd = source.indexOf('// Session identity', modeStart);
    const progressStart = source.indexOf('export function setGenerationProgress(');
    const progressEnd = source.indexOf('export function cancelTtsPlay()', progressStart);
    const form = { getAttribute: () => 'editcharacter' };
    const textarea = { style: {} };
    const document = { getElementById: id => id === 'form_create' ? form : textarea };
    const [mode, progress] = new Function('document', `${source.slice(modeStart, modeEnd)} ${source.slice(progressStart, progressEnd).replace('export ', '')}; return [getCurrentCharacterAuthoringMode, setGenerationProgress];`)(document);
    expect(mode()).toBe('edit');
    progress(50);
    expect(textarea.style.background).toContain('50%');
    expect(textarea.style.transition).toBe('0.25s ease-in-out');
    progress(0);
    expect(textarea.style.background).toBe('');
    expect(textarea.style.transition).toBe('');
});

test('settings override popup keeps draft edits until affirmative confirmation', async () => {
    const moduleSource = fsRead(path.join(repoRoot, 'app/lib/characters/authoring-ops.js'), 'utf8');
    const start = moduleSource.indexOf('export function createAuthoringCharacterOperations(ports)');
    const end = moduleSource.length;
    const fields = { '.chat_scenario': {}, '.chat_system_prompt': {}, '.remove_scenario_override': {} };
    for (const field of Object.values(fields)) field.addEventListener = (type, handler) => { field[type] = handler; };
    const root = { querySelector: selector => fields[selector] };
    const wrapper = { set innerHTML(value) { this.html = value; }, content: root };
    const metadata = { scenario: 'old', system_prompt: 'prompt', mes_example: '' };
    const popup = jest.fn(async content => {
        expect(content).toBe(root);
        fields['.chat_scenario'].value = 'new';
        fields['.chat_scenario'].input();
        expect(metadata.scenario).toBe('old');
        return 0;
    });
    const create = new Function('document', `return ${moduleSource.slice(start, end).replace(/^export /, '')}`)({ createElement: () => wrapper });
    const run = create({
        toastr: { warn: jest.fn() },
        t: strings => strings[0],
        document: { createElement: () => wrapper, querySelector: () => null },
        Popup: {},
        POPUP_TYPE: { TEXT: 1 },
        POPUP_RESULT: { AFFIRMATIVE: 1 },
        callGenericPopup: popup,
        renderTemplateAsync: async () => '<div></div>',
        saveMetadata: jest.fn(),
        getThisChid: () => 0,
        getCharactersList: () => [{}],
        getChatMetadata: () => metadata,
    }).setCharacterSettingsOverrides;
    await run();
    expect(metadata.scenario).toBe('old');
    expect(popup).toHaveBeenCalledTimes(1);
});


test('background application updates native background image', () => {
    const result = probe(`
        const background = { style: {}, classList: { toggle: () => {} } };
        const controller = createBackgroundSettingsController({ getElementById: () => background });
        controller.load({ name: 'global.jpg', url: 'url("global.jpg")' });
        controller.apply();
        console.log(JSON.stringify({ image: background.style.backgroundImage }));
    `);
    expect(result.image).toBe('url("global.jpg")');
});

test('debounced save invokes createOrEditCharacter', () => {
    expect(source).toContain('createCharacterSaveScheduler(debounce, createOrEditCharacter, DEFAULT_SAVE_EDIT_TIMEOUT)');
    const createOrEditCharacter = jest.fn();
    const run = createCharacterSaveScheduler(fn => fn, createOrEditCharacter, 0);
    run();
    expect(createOrEditCharacter).toHaveBeenCalledTimes(1);
});

test('performance search uses visible native input and clears busy state', async () => {
    const start = source.indexOf('async function measureCharacterSearchForPerf(');
    const end = source.indexOf('\n}', start) + 2;
    const hidden = { getClientRects: () => [] };
    const visible = { getClientRects: jest.fn(() => [1]), setAttribute: jest.fn() };
    const status = { hidden: true };
    const list = { querySelectorAll: () => [1, 2] };
    let listener;
    const run = new Function('document', 'eventSource', 'event_types', 'entitiesFilter', 'FILTER_TYPES', 'printCharacters', 'performance', `${source.slice(start, end)}; return measureCharacterSearchForPerf;`)({ querySelector: () => list, getElementById: () => visible }, { on: (_, fn) => { listener = fn; }, removeListener: jest.fn() }, { CHARACTER_PAGE_LOADED: 'loaded' }, { setFilterData: jest.fn() }, { SEARCH: 'search' }, async () => listener(), { now: () => 1 });
    expect(visible.getClientRects).not.toHaveBeenCalled();
    const result = await run('alice');
    expect(visible.value).toBe('alice');
    expect(visible.setAttribute).toHaveBeenLastCalledWith('aria-busy', 'false');
    expect(status.hidden).toBe(true);
    expect(result.payload.renderedCharacterCount).toBe(2);
});

test('export popup controller shows and hides native popup without altering focus ownership', () => {
    const popup = { style: {} };
    const optionsMenuModuleRef = { createExportPopupController: ports => ports };
    const adapter = createCharacterExportPopupAdapter({
        document: { getElementById: () => popup, querySelector: jest.fn(), contains: () => true },
        HTMLElement: Object,
        Popper: { createPopper: jest.fn(() => ({ destroy: jest.fn(), update: jest.fn() })) },
        createExportPopupController: optionsMenuModuleRef.createExportPopupController,
    });
    const controller = adapter.getExportPopupController();
    controller.hide();
    expect(popup.style.display).toBe('none');
    controller.show();
    expect(popup.style.display).toBe('block');
});

test.each([
    [true, true, true, true],
    [false, true, true, false],
    [true, false, true, false],
    [true, true, false, false],
])('history search focus follows a successful open and data load (%s, %s, %s)', async (mounted, open, rendered, shouldFocus) => {
    const moduleSource = readFileSync(new URL('../app/lib/chat/history-ops.js', import.meta.url), 'utf8');
    const ownerStart = moduleSource.indexOf('export function createPastChatsPresenter(');
    const ownerEnd = moduleSource.length;
    expect(ownerStart).toBeGreaterThanOrEqual(0);
    expect(ownerEnd).toBeGreaterThan(ownerStart);
    const calls = [];
    const snapshot = { searchQuery: '', items: [], open };
    const controller = {
        setSearchQuery: jest.fn(), getSnapshot: () => snapshot,
        displayChats: jest.fn(async () => rendered), getRenderedSelection: () => 'selection',
    };
    const presentation = { focusSearch: jest.fn(() => calls.push('focus')) };
    const module = { getSelectChatPresentation: jest.fn(() => mounted ? presentation : null) };
    const setListState = jest.fn();
    const createOwner = new Function(`return ${moduleSource.slice(ownerStart, ownerEnd).replace(/^export /, '')}`)();
    const presenter = createOwner({
        getCurrentChatDetails: () => ({ sessionName: 'Current chat', avatarImgURL: '/thumbnail' }),
        loadWorkspacePanelsModule: async () => module,
        getSelectChatListBridge: () => ({ controller, setListState }),
        getSelectChatPresentation: current => current.getSelectChatPresentation(),
        debounce: fn => fn,
        refreshChatBackupsBrowser: jest.fn(),
    });
    expect(await presenter.displayPastChats()).toBe(shouldFocus ? 'selection' : null);
    expect(calls).toEqual(shouldFocus ? ['focus'] : []);
    expect(presentation.focusSearch).toHaveBeenCalledTimes(shouldFocus ? 1 : 0);
    expect(controller.displayChats).toHaveBeenCalledWith('', []);
    expect(setListState).toHaveBeenCalledWith({ currentChat: 'Current chat', avatarImg: '/thumbnail' });
    expect(module.getSelectChatPresentation).toHaveBeenCalledTimes(open && rendered ? 1 : 0);
});

test('authoring bridge reads title and token summaries from native shell nodes', () => {
    const start = source.indexOf('function getCharacterAuthoringReactBridgeState(');
    const end = source.indexOf('/**', start);
    const nodes = { 'character_popup-button-h3': { textContent: '  Legacy title  ' }, result_info_total_tokens: { textContent: ' 42 ' }, result_info_permanent_tokens: { textContent: ' 5 ' } };
    const draft = { name: '', avatar: '', unsupportedFields: [] };
    const run = new Function('document', 'createCharacterAuthoringDraftFromCreateState', 'getCharacterAuthoringDirtyFields', 'getCharacterManagementDropdownActions', 'getAuthoringAuxWorldNames', `let create_save = {}, world_names = [], power_user = {}; function getCurrentCharacterAuthoringMode(){return 'create';} function getCurrentCharacterAuthoringSource(){return null;} ${source.slice(start, end)}; return getCharacterAuthoringReactBridgeState;`)({ getElementById: id => nodes[id] }, () => draft, () => [], () => [], () => []);
    const state = run();
    expect(state.title).toBe('Legacy title');
    expect(state.tokenSummary).toEqual({ total: '42', permanent: '5' });
});


test.each([false, true])('replace current chat honors session changes during the list request (%s)', async stale => {
    let start = source.indexOf('async function replaceCurrentChat(isCurrent)');
    expect(start).toBeGreaterThanOrEqual(0);
    let braceDepth = 0;
    let end = -1;
    for (let i = source.indexOf('{', start); i < source.length; i++) {
        if (source[i] === '{') braceDepth++;
        else if (source[i] === '}' && --braceDepth === 0) { end = i + 1; break; }
    }
    expect(end).toBeGreaterThan(start);
    const field = { value: '' }, getChat = jest.fn(), save = jest.fn();
    const character = { avatar: 'a.png', chat: '' };
    let session = 0;
    const clearChat = jest.fn(async () => { session++; });
    const fetch = async () => ({ ok: true, json: async () => {
        if (stale) session++;
        return [{ file_name: 'saved.jsonl' }];
    } });
    const setMetadata = jest.fn();
    const run = new Function('document', 'clearChat', 'fetch', 'getRequestHeaders', 'sortMoments', 'timestampToMoment', 'saveCharacterDebounced', 'getChat', 'getChatSessionVersion', 'getCurrentUserHandle', 'setChatMetadata', `let chat_metadata, characters = [${JSON.stringify(character)}], this_chid = 0; ${source.slice(start, end)}; return replaceCurrentChat;`)({ getElementById: () => field }, clearChat, fetch, () => ({}), jest.fn(), jest.fn(), save, getChat, () => session, () => 'user', setMetadata);
    await run(() => session === 0);
    expect(field.value).toBe(stale ? '' : 'saved');
    expect(clearChat).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(save).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(getChat).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(setMetadata).toHaveBeenCalledTimes(stale ? 0 : 1);
    if (!stale) expect(setMetadata).toHaveBeenCalledWith({});
});

test('closing a chat clears the direct character heading and emits chat change', async () => {
    const serviceSource = readFileSync(new URL('../app/lib/chat/chat-ops-service.js', import.meta.url), 'utf8');
    let start = serviceSource.indexOf('export async function closeCurrentChat()');
    expect(start).toBeGreaterThanOrEqual(0);
    let braceDepth = 0;
    let end = -1;
    for (let i = serviceSource.indexOf('{', start); i < serviceSource.length; i++) {
        if (serviceSource[i] === '{') braceDepth++;
        else if (serviceSource[i] === '}' && --braceDepth === 0) { end = i + 1; break; }
    }
    expect(end).toBeGreaterThan(start);
    const heading = { tagName: 'H2', textContent: 'old' };
    const emit = jest.fn();
    let currentMetadata = { old: true };
    const setMetadata = jest.fn(value => { currentMetadata = value; });
    const state = {
        is_send_press: false, isChatSaving: false, this_edit_mes_id: 'edit', selected_button: 'chat',
        get chat_metadata() { return currentMetadata; },
        set chat_metadata(value) { setMetadata(value); },
    };
    const publishChatEvent = (event, value) => emit(event === 'CHAT_CHANGED' ? 'change' : event, value);
    const run = new Function('state', 'document', 'waitUntilCondition', 'debounce_timeout', 'clearChat', 'setCharacterId', 'setCharacterName', 'setActiveCharacter', 'shell', 'select_rm_characters', 'publishChatEvent', 'getCurrentChatId', 'toastr', 't', 'globalThis', `${serviceSource.slice(start, end).replace('export ', '')}; return closeCurrentChat;`)(
        state, { getElementById: () => ({ children: [heading] }) }, async () => {}, { extended: 1 }, async () => {}, jest.fn(), jest.fn(), jest.fn(),
        () => ({ syncWorkspaceSessionFromRuntime: jest.fn() }), jest.fn(), publishChatEvent, () => null, { info: jest.fn() }, strings => strings.join(''), { document: { getElementById: () => ({ children: [heading] }) } },
    );
    expect(await run()).toBe(true);
    expect(heading.textContent).toBe('');
    expect(emit).toHaveBeenCalledWith('change', null);
    expect(currentMetadata).toEqual({});
    expect(setMetadata).toHaveBeenCalledWith({});
});

test('character import normalizes the native file type and sends matching multipart field', async () => {
    const moduleSource = fsRead(path.join(repoRoot, 'app/lib/characters/import-export.js'), 'utf8');
    const start = moduleSource.indexOf('export function createCharacterImportExportOperations(ports)');
    const end = moduleSource.length;
    const input = { value: '' };
    const fields = [];
    class FormData { append(...args) { fields.push(args); } }
    const create = new Function('document', 'FormData', `return ${moduleSource.slice(start, end).replace(/^export /, '')}`)({ getElementById: () => input }, FormData);
    const run = create({
        t: strings => strings[0],
        document: { getElementById: () => input },
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        getRequestHeaders: () => ({}),
        toastr: {},
        getCharacters: async () => {},
        getCharactersList: () => [],
        getThisChid: () => undefined,
        getName1: () => 'User',
        getIsSendPress: () => false,
    }).importCharacter;
    await run({ name: 'CARD.JSON' });
    expect(input.value).toBe('json');
    expect(fields).toContainEqual(['file_type', 'json']);
});

test('removing the last message uses the native row and resolves after motion', async () => {
    const start = source.indexOf('function removeLastMessage()');
    const end = source.indexOf('\n}\n', start) + 2;
    const row = { matches: selector => selector === '.mes', remove: jest.fn() };
    const motion = jest.fn((element, options) => { options.complete(); options.settled(); });
    const run = new Function('chatElement', 'transitionOpacity', 'animation_duration', `${source.slice(start, end)}; return removeLastMessage;`)({ children: [{ matches: () => false }, row] }, motion, 10);
    await run();
    expect(motion).toHaveBeenCalledWith(row, expect.objectContaining({ opacity: 0, duration: 10 }));
    expect(row.remove).toHaveBeenCalledTimes(1);
});

test('native dialogue content helper still renders supplied markup', () => {
    const start = source.indexOf('function replaceDialogueContent(');
    const end = source.indexOf('\n}\n', start) + 2;
    const nodes = Object.fromEntries(['dialogue_popup', 'dialogue_popup_cancel', 'dialogue_popup_ok', 'dialogue_popup_input', 'dialogue_popup_text', 'shadow_popup'].map(id => [id, {
        style: {}, dataset: {}, classList: { toggle: jest.fn() }, setAttribute: jest.fn(), focus: jest.fn(), querySelector: () => null, replaceChildren: jest.fn(), insertAdjacentHTML: jest.fn(), append: jest.fn(),
    }]));
    const run = new Function('document', 'Node', `${source.slice(start, end)}; return replaceDialogueContent;`)({ getElementById: id => nodes[id] }, class {});
    run('<b>hello</b>');
    expect(nodes.dialogue_popup_text.replaceChildren).toHaveBeenCalledTimes(1);
    expect(nodes.dialogue_popup_text.insertAdjacentHTML).toHaveBeenCalledWith('beforeend', '<b>hello</b>');
});
