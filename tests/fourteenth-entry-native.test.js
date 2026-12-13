import { expect, jest, test } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import { readFileSync, readFileSync as fsRead } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCharacterAuthoringMirror, createCharacterSaveScheduler } from '../app/lib/characters/authoring-ops.js';
import { createGenerationControls } from '../app/lib/generation/shared-state.ts';
import { createMessageEditDeleteCommands } from '../app/lib/chat/message-edit-delete.js';
import { createCharacterExportPopupAdapter } from '../app/lib/characters/export-popup-adapter.js';
import { createHistoryPanelRuntime } from '../app/lib/chat/history-ops.js';
import { createDialogueController, createLegacyDialogueRuntime } from '../app/lib/dialogue-service.ts';
import { createChatViewCommands } from '../app/lib/chat/view-commands.js';
import { createGenerationParamsController } from '../app/lib/settings/generation-params.ts';
import { createBackgroundSettingsController } from '../app/lib/settings/background.ts';
import { createCharacterImportExportOperations } from '../app/lib/characters/import-export.js';
import { createCharacterLibrarySearchPerf } from '../app/lib/characters/library-search-perf.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function probe(expression) {
    return JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '--eval', `
        import { createGenerationParamsController } from ${JSON.stringify(path.join(repoRoot, 'app/lib/settings/generation-params.ts'))};
        import { createBackgroundSettingsController } from ${JSON.stringify(path.join(repoRoot, 'app/lib/settings/background.ts'))};
        ${expression}
    `], { cwd: repoRoot, encoding: 'utf8' }));
}

const messageRuntimeSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime.js', import.meta.url), 'utf8');
const messageCommandsSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-message-commands.js', import.meta.url), 'utf8');
const messageUiSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-message-ui.js', import.meta.url), 'utf8');
const authoringBridgeSource = readFileSync(new URL('../app/lib/characters/authoring-bridge.js', import.meta.url), 'utf8');
const sessionRuntimeSource = readFileSync(new URL('../app/lib/chat/session-runtime.js', import.meta.url), 'utf8');
const authoringRuntimeSource = readFileSync(new URL('../app/lib/characters/authoring-runtime.js', import.meta.url), 'utf8');
const libraryRuntimeSource = readFileSync(new URL('../app/lib/characters/library-runtime.js', import.meta.url), 'utf8');
const generationRuntimeSource = readFileSync(new URL('../app/lib/generation/runtime.js', import.meta.url), 'utf8');

test('authoring mirror emits a bubbling native input while suppressing edit saves', () => {
    const save = jest.fn();
    const observed = [];
    const input = { value: '', dispatchEvent: event => {
        observed.push({ type: event.type, bubbles: event.bubbles, value: input.value });
        handleInput('description_textarea', input.value);
    } };
    const document = { querySelector: selector => selector === '#name' ? input : null };
    const { setInputValue: setValue, handleInput } = createCharacterAuthoringMirror({ document, getMode: () => 'edit', save });
    setValue('#name', 'Alice');
    expect(observed).toEqual([{ type: 'input', bubbles: true, value: 'Alice' }]);
    expect(save).not.toHaveBeenCalled();
    expect(() => setValue('#missing', null)).not.toThrow();
    input.dispatchEvent = jest.fn(() => { throw new Error('listener failure'); });
    expect(() => setValue('#name', '')).toThrow('listener failure');
    handleInput('description_textarea', 'edited');
    expect(save).toHaveBeenCalledTimes(1);
});

test('history highlight passes the native row to the shared motion owner', () => {
    const highlight = jest.fn();
    const runtime = createHistoryPanelRuntime({
        load: jest.fn(), command: jest.fn(), save: jest.fn(), search: jest.fn(), highlight, afterClose: jest.fn(),
    });
    const bridge = runtime.props.listBridge;
    const row = { nodeType: 1 };
    bridge.highlightRow(row);
    expect(highlight).toHaveBeenCalledWith(row);
});

test('native chat facade wires message-id and editor commands through the app chat runtime', () => {
    const charactersSource = readFileSync(new URL('../app/compat/workspace-characters.ts', import.meta.url), 'utf8');
    expect(charactersSource).toContain('return selectChatId(characters, this_chid);');
    const chatStoreSource = readFileSync(new URL('../app/stores/chat-store.ts', import.meta.url), 'utf8');
    expect(chatStoreSource).toContain('setChatMetadata(mergeChatMetadata(chat_metadata, newValues, reset, getChatMetadataSession, chatMetadataSessions));');
    expect(messageRuntimeSource).not.toContain('function saveMetadata(');
    const chatOpsSource = readFileSync(new URL('../app/lib/chat/chat-ops-history.js', import.meta.url), 'utf8');
    expect(chatOpsSource).toMatch(/export async function saveMetadata\(\)\s*\{\s*return await saveChatConditional\(\);/);
    expect(messageRuntimeSource).toContain('return getChatViewCommands().updateViewMessageIds(startIndex);');
    expect(messageRuntimeSource).toContain('return getChatViewCommands().getFirstDisplayedMessageId();');
    expect(messageRuntimeSource).toContain('return getChatViewCommands().closeMessageEditor(what);');
    expect(sessionRuntimeSource).toContain('return await renameChatService(oldFileName, newName);');
    expect(messageRuntimeSource).toContain('addOneMessage: (...args) => messageOperations.addOneMessage(...args),');
});

test('chat view commands own message IDs, editor close and metadata delegation in the app layer', () => {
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
    const view = createChatViewCommands({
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
    const controller = createDialogueController();
    const callPopupSpy = jest.spyOn(controller, 'callPopup').mockResolvedValue('done');
    const runtime = createLegacyDialogueRuntime({
        controller,
        document: { getElementById: () => null },
        presentation: null,
        transitionOpacity: jest.fn(),
        getAnimationDuration: () => 0,
        getAnimationEasing: () => 'linear',
        translate: strings => strings[0],
        isNode: () => false,
    });
    await expect(runtime.callPopup('hello', 'input', 'value', { wide: true, rows: 3 })).resolves.toBe('done');
    expect(callPopupSpy).toHaveBeenCalledWith('input', 'value', 3);
});

test('temporary chat status updates hidden and aria state without jQuery', () => {
    const status = { hidden: null, setAttribute: jest.fn() };
    const start = sessionRuntimeSource.indexOf('function setTemporaryChatStatus(');
    const end = sessionRuntimeSource.indexOf('\n}', start) + 2;
    expect(start).toBeGreaterThanOrEqual(0);
    const run = new Function('document', `${sessionRuntimeSource.slice(start, end)}; return setTemporaryChatStatus;`)({ getElementById: () => status });
    run(true);
    expect(status.hidden).toBe(false);
    expect(status.setAttribute).toHaveBeenLastCalledWith('aria-hidden', 'false');
    run(false);
    expect(status.hidden).toBe(true);
    expect(status.setAttribute).toHaveBeenLastCalledWith('aria-hidden', 'true');
});

test('bulk delete opens the shared controller only when generation is idle', () => {
    expect(messageCommandsSource).toContain('function openMessageDelete() {');
    expect(messageCommandsSource).toContain('return messageEditDeleteCommands.openMessageDelete();');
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
    expect(messageCommandsSource).toContain('function applyMessageEditText(messageId, inputText) {');
    expect(messageCommandsSource).toContain('return messageEditDeleteCommands.applyMessageEditText(messageId, inputText);');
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
    const connectionSource = readFileSync(path.join(repoRoot, 'app/lib/settings/connection.ts'), 'utf8');
    const apiStart = connectionSource.indexOf('export function changeMainApi(');
    const apiEnd = connectionSource.indexOf('\n}\n', apiStart) + 2;
    const changeMainApiSource = stripTypeScriptTypes(connectionSource.slice(apiStart, apiEnd)).replace('export ', '');
    const result = probe(`
        const nodes = Object.fromEntries(['openai_settings', 'openai_api-presets', 'range_block_openai'].map(id => [id, { style: {} }]));
        const calls = [];
        const ports = {
            document: { getElementById: id => nodes[id] },
            getMainApi: () => undefined,
            setMainApi: v => calls.push('setMainApi:' + v),
            setOnlineStatus: () => calls.push('status'),
            validateDisabledSamplers: () => calls.push('samplers'),
            setupChatCompletionPromptManager: () => calls.push('prompts'),
            forceCharacterEditorTokenize: () => calls.push('tokenize'),
            oaiSettings: {},
        };
        const run = new Function('getWorkspaceSettingsOwner', 'syncWorkspaceSessionOnlineStatus', ${JSON.stringify(changeMainApiSource)} + '; return changeMainApi;')(
            () => ({ getOnlineStatus: () => 'no_connection', setOnlineStatus: value => calls.push('owner:' + value) }),
            () => {},
        );
        run(ports, 'openai');
        console.log(JSON.stringify({ nodes, calls }));
    `);
    expect(result.nodes.openai_settings.style.display).toBe('block');
    expect(result.nodes.range_block_openai.style.display).toBe('block');
    expect(result.nodes['openai_api-presets'].style.display).toBe('flex');
    expect(result.calls).toEqual(['setMainApi:openai', 'status', 'samplers', 'prompts', 'tokenize']);
});

test('authoring mode and generation progress use native state', () => {
    const form = { getAttribute: () => 'editcharacter' };
    const textarea = { style: {} };
    const document = { getElementById: id => id === 'form_create' ? form : textarea };
    const modeStart = authoringBridgeSource.indexOf('function getCurrentCharacterAuthoringMode()');
    const modeEnd = authoringBridgeSource.indexOf('\n}', modeStart) + 2;
    expect(modeStart).toBeGreaterThanOrEqual(0);
    const mode = new Function('document', `${authoringBridgeSource.slice(modeStart, modeEnd)}; return getCurrentCharacterAuthoringMode;`)(document);
    const progressStart = generationRuntimeSource.indexOf('export function setGenerationProgress(');
    const progressEnd = generationRuntimeSource.indexOf('\n}', progressStart) + 2;
    expect(progressStart).toBeGreaterThanOrEqual(0);
    const progress = new Function('document', `${generationRuntimeSource.slice(progressStart, progressEnd).replace('export ', '')}; return setGenerationProgress;`)(document);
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
    const avatarListSource = fsRead(path.join(repoRoot, 'app/lib/characters/authoring-ops-avatar-list.js'), 'utf8');
    const createCharacterAvatarListRenderer = new Function('document', `return ${avatarListSource.replace(/^export /, '').replace(/;\s*$/, '')}`)({ createElement: () => wrapper });
    const create = new Function('document', 'createCharacterAvatarListRenderer', `return ${moduleSource.slice(start, end).replace(/^export /, '')}`)({ createElement: () => wrapper }, () => createCharacterAvatarListRenderer({ document: { createElement: () => wrapper }, default_avatar: '', getThumbnailUrl: () => '', INTERACTABLE_CONTROL_CLASS: '' }));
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
    expect(authoringRuntimeSource).toContain('createCharacterSaveScheduler(debounce, createOrEditCharacter, DEFAULT_SAVE_EDIT_TIMEOUT)');
    const createOrEditCharacter = jest.fn();
    const run = createCharacterSaveScheduler(fn => fn, createOrEditCharacter, 0);
    run();
    expect(createOrEditCharacter).toHaveBeenCalledTimes(1);
});

test('performance search uses visible native input and clears busy state', async () => {
    const librarySearchPerfSource = readFileSync(new URL('../app/lib/characters/library-search-perf.js', import.meta.url), 'utf8');
    const start = librarySearchPerfSource.indexOf('async function measureCharacterSearchForPerf(');
    let braceDepth = 0;
    let end = -1;
    for (let i = librarySearchPerfSource.indexOf('{', start); i < librarySearchPerfSource.length; i++) {
        if (librarySearchPerfSource[i] === '{') braceDepth++;
        else if (librarySearchPerfSource[i] === '}' && --braceDepth === 0) { end = i + 1; break; }
    }
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const hidden = { getClientRects: () => [] };
    const visible = { getClientRects: jest.fn(() => [1]), setAttribute: jest.fn() };
    const status = { hidden: true };
    const list = { querySelectorAll: () => [1, 2] };
    let listener;
    const run = createCharacterLibrarySearchPerf({ documentObject: { querySelector: selector => selector === '#rm_print_characters_block' ? list : status, getElementById: () => visible }, eventSource: { on: (_, fn) => { listener = fn; }, removeListener: jest.fn() }, pageLoadedEvent: 'loaded', entitiesFilter: { setFilterData: jest.fn() }, searchFilterType: 'search', printCharacters: async () => listener(), performanceObject: { now: () => 1 }, timerFunctions: { setTimeout: fn => { fn(); return 1; }, clearTimeout: jest.fn() } });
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
    const getSelectChatPresentation = jest.fn(() => mounted ? presentation : null);
    const setListState = jest.fn();
    const createOwner = new Function(`return ${moduleSource.slice(ownerStart, ownerEnd).replace(/^export /, '')}`)();
    const presenter = createOwner({
        getCurrentChatDetails: () => ({ sessionName: 'Current chat', avatarImgURL: '/thumbnail' }),
        getSelectChatListBridge: () => ({ controller, setListState }),
        getSelectChatPresentation,
        debounce: fn => fn,
        refreshChatBackupsBrowser: jest.fn(),
    });
    expect(await presenter.displayPastChats()).toBe(shouldFocus ? 'selection' : null);
    expect(calls).toEqual(shouldFocus ? ['focus'] : []);
    expect(presentation.focusSearch).toHaveBeenCalledTimes(shouldFocus ? 1 : 0);
    expect(controller.displayChats).toHaveBeenCalledWith('', []);
    expect(setListState).toHaveBeenCalledWith({ currentChat: 'Current chat', avatarImg: '/thumbnail', characterName: '' });
    expect(getSelectChatPresentation).toHaveBeenCalledTimes(open && rendered ? 1 : 0);
});

test('authoring bridge reads title and token summaries from native shell nodes', () => {
    const start = authoringBridgeSource.indexOf('function getCharacterAuthoringReactBridgeState(');
    const end = authoringBridgeSource.indexOf('/**', start);
    expect(start).toBeGreaterThanOrEqual(0);
    const nodes = { 'character_popup-button-h3': { textContent: '  Legacy title  ' }, result_info_total_tokens: { textContent: ' 42 ' }, result_info_permanent_tokens: { textContent: ' 5 ' } };
    const draft = { name: '', avatar: '', unsupportedFields: [] };
    const run = new Function('document', 'createCharacterAuthoringDraft', 'createCharacterAuthoringDraftFromCreateState', 'getCharacterAuthoringDirtyFields', 'getCharacterManagementDropdownActions', 'getAuthoringAuxWorldNames', 'isCharacterExternalMediaAllowed', 'getThumbnailUrl', `let create_save = {}, world_names = [], power_user = {}; function getCurrentCharacterAuthoringMode(){return 'create';} function getCurrentCharacterAuthoringSource(){return null;} ${authoringBridgeSource.slice(start, end)}; return getCharacterAuthoringReactBridgeState;`)({ getElementById: id => nodes[id] }, () => draft, () => draft, () => [], () => [], () => [], () => false, jest.fn());
    const state = run();
    expect(state.title).toBe('Legacy title');
    expect(state.tokenSummary).toEqual({ total: '42', permanent: '5' });
});


test.each([false, true])('replace current chat honors session changes during the list request (%s)', async stale => {
    let start = sessionRuntimeSource.indexOf('async function replaceCurrentChat(isCurrent)');
    expect(start).toBeGreaterThanOrEqual(0);
    let braceDepth = 0;
    let end = -1;
    for (let i = sessionRuntimeSource.indexOf('{', start); i < sessionRuntimeSource.length; i++) {
        if (sessionRuntimeSource[i] === '{') braceDepth++;
        else if (sessionRuntimeSource[i] === '}' && --braceDepth === 0) { end = i + 1; break; }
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
    const run = new Function('document', 'clearChat', 'fetch', 'getRequestHeaders', 'sortMoments', 'timestampToMoment', 'saveCharacterDebounced', 'getChat', 'getChatSessionVersion', 'getCurrentUserHandle', 'setChatMetadata', 'name2', 'humanizedDateTime', `let chat_metadata, characters = [${JSON.stringify(character)}], this_chid = 0; ${sessionRuntimeSource.slice(start, end)}; return replaceCurrentChat;`)({ getElementById: () => field }, clearChat, fetch, () => ({}), jest.fn(), jest.fn(), save, getChat, () => session, () => 'user', setMetadata, 'Bot', jest.fn(() => 'now'));
    await run(() => session === 0);
    expect(field.value).toBe(stale ? '' : 'saved');
    expect(clearChat).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(save).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(getChat).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(setMetadata).toHaveBeenCalledTimes(stale ? 0 : 1);
    if (!stale) expect(setMetadata).toHaveBeenCalledWith({});
});

test('closing a chat clears the direct character heading and emits chat change', async () => {
    const serviceSource = readFileSync(new URL('../app/lib/chat/chat-ops-lifecycle.js', import.meta.url), 'utf8');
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
    const input = { value: '' };
    const fields = [];
    class FormData { append(...args) { fields.push(args); } }
    expect(start).toBeGreaterThanOrEqual(0);
    const create = createCharacterImportExportOperations;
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
    const oldDocument = globalThis.document;
    const oldFormData = globalThis.FormData;
    try {
        globalThis.document = { getElementById: () => input };
        globalThis.FormData = FormData;
        await run({ name: 'CARD.JSON' });
    } finally {
        if (oldDocument === undefined) delete globalThis.document;
        else globalThis.document = oldDocument;
        globalThis.FormData = oldFormData;
    }
    expect(input.value).toBe('json');
    expect(fields).toContainEqual(['file_type', 'json']);
});

test('removing the last message uses the native row and resolves after motion', async () => {
    const start = messageUiSource.indexOf('function removeLastMessage()');
    const end = messageUiSource.indexOf('\n    }', start) + 6;
    expect(start).toBeGreaterThanOrEqual(0);
    const row = { matches: selector => selector === '.mes', remove: jest.fn() };
    const motion = jest.fn((element, options) => { options.complete(); options.settled(); });
    const run = new Function('getChatElement', 'transitionOpacity', 'animation_duration', `${messageUiSource.slice(start, end)}; return removeLastMessage;`)(() => ({ children: [{ matches: () => false }, row] }), motion, 10);
    await run();
    expect(motion).toHaveBeenCalledWith(row, expect.objectContaining({ opacity: 0, duration: 10 }));
    expect(row.remove).toHaveBeenCalledTimes(1);
});

test('native dialogue content helper still renders supplied markup', () => {
    const nodes = Object.fromEntries(['dialogue_popup', 'dialogue_popup_cancel', 'dialogue_popup_ok', 'dialogue_popup_input', 'dialogue_popup_text', 'shadow_popup'].map(id => [id, {
        style: {}, dataset: {}, classList: { toggle: jest.fn() }, setAttribute: jest.fn(), focus: jest.fn(), querySelector: () => null, replaceChildren: jest.fn(), insertAdjacentHTML: jest.fn(), append: jest.fn(),
    }]));
    const runtime = createLegacyDialogueRuntime({
        controller: null,
        document: { getElementById: id => nodes[id] },
        presentation: null,
        transitionOpacity: jest.fn(),
        getAnimationDuration: () => 0,
        getAnimationEasing: () => 'linear',
        translate: strings => strings[0],
        isNode: value => typeof value === 'object' && value?.nodeType === 1,
    });
    runtime.replaceDialogueContent('<b>hello</b>');
    expect(nodes.dialogue_popup_text.replaceChildren).toHaveBeenCalledTimes(1);
    expect(nodes.dialogue_popup_text.insertAdjacentHTML).toHaveBeenCalledWith('beforeend', '<b>hello</b>');
    const node = { nodeType: 1 };
    runtime.replaceDialogueContent(node);
    expect(nodes.dialogue_popup_text.append).toHaveBeenCalledWith(node);
});
