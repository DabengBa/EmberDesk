import { expect, vi, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync, readFileSync as fsRead } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCharacterAuthoringMirror, createCharacterSaveScheduler } from '../app/lib/characters/authoring-ops.ts';
import { createGenerationControls } from '../app/lib/generation/shared-state.ts';
import { createMessageEditDeleteCommands } from '../app/lib/chat/message-edit-delete.ts';
import { createCharacterExportPopupAdapter } from '../app/lib/characters/export-popup-adapter.ts';
import { createHistoryPanelRuntime, createPastChatsPresenter } from '../app/lib/chat/history-ops.ts';
import { createDialogueController, createLegacyDialogueRuntime } from '../app/lib/dialogue-service.ts';
import { createChatViewCommands } from '../app/lib/chat/view-commands.ts';
import { createCharacterImportExportOperations } from '../app/lib/characters/import-export.ts';
import { createCharacterLibrarySearchPerf } from '../app/lib/characters/library-search-perf.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function probe(expression) {
    return JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '--eval', `
        import { createGenerationParamsController } from ${JSON.stringify(path.join(repoRoot, 'app/lib/settings/generation-params.ts'))};
        import { createBackgroundSettingsController } from ${JSON.stringify(path.join(repoRoot, 'app/lib/settings/background.ts'))};
        ${expression}
    `], { cwd: repoRoot, encoding: 'utf8' }));
}

const messageRuntimeSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime.ts', import.meta.url), 'utf8');
const messageCommandsSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-message-commands.ts', import.meta.url), 'utf8');
const messageUiSource = readFileSync(new URL('../app/components/main-chat/main-chat-runtime-message-ui.ts', import.meta.url), 'utf8');
const authoringBridgeSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/characters/authoring-runtime.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const sessionRuntimeSource = readFileSync(new URL('../app/lib/chat/session-runtime.ts', import.meta.url), 'utf8');
const authoringRuntimeSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/characters/authoring-runtime.ts', import.meta.url), 'utf8'), { mode: 'strip' });
const generationRuntimeSource = readFileSync(new URL('../app/lib/generation/runtime.ts', import.meta.url), 'utf8');

test('authoring mirror emits a bubbling native input while suppressing edit saves', () => {
    const save = vi.fn();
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
    input.dispatchEvent = vi.fn(() => { throw new Error('listener failure'); });
    expect(() => setValue('#name', '')).toThrow('listener failure');
    handleInput('description_textarea', 'edited');
    expect(save).toHaveBeenCalledTimes(1);
});

test('history highlight passes the native row to the shared motion owner', () => {
    const highlight = vi.fn();
    const runtime = createHistoryPanelRuntime({
        load: vi.fn(), command: vi.fn(), save: vi.fn(), search: vi.fn(), highlight, afterClose: vi.fn(),
    });
    const bridge = runtime.props.listBridge;
    const row = { nodeType: 1 };
    bridge.highlightRow(row);
    expect(highlight).toHaveBeenCalledWith(row);
});

test('native chat facade wires message-id and editor commands through the app chat runtime', () => {
    const charactersSource = readFileSync(new URL('../app/lib/characters/workspace-characters.ts', import.meta.url), 'utf8');
    expect(charactersSource).toContain('return selectChatId(characters, this_chid);');
    const chatStoreSource = readFileSync(new URL('../app/stores/chat-store.ts', import.meta.url), 'utf8');
    expect(chatStoreSource).toContain('setChatMetadata(mergeChatMetadata(chat_metadata, newValues, reset, getChatMetadataSession, chatMetadataSessions));');
    expect(messageRuntimeSource).not.toContain('function saveMetadata(');
    const chatOpsSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-history.ts', import.meta.url), 'utf8'), { mode: 'strip' });
    expect(chatOpsSource).toMatch(/export async function saveMetadata\(\)\s*\{\s*return await saveChatConditional\(\);/);
    expect(messageRuntimeSource).toMatch(/return getChatViewCommands\(\)\.updateViewMessageIds\(startIndex(?:\s+as\s+[^)]+)?\);/);
    expect(messageRuntimeSource).toContain('return getChatViewCommands().getFirstDisplayedMessageId();');
    expect(messageRuntimeSource).toContain('return getChatViewCommands().closeMessageEditor(what);');
    expect(sessionRuntimeSource).toContain('return await renameChatService(oldFileName, newName);');
    expect(stripTypeScriptTypes(messageRuntimeSource, { mode: 'strip' })).toMatch(/addOneMessage:\s*\(\.\.\.args\s*\)\s*=>\s*\(?messageOperations\.addOneMessage\s*\)?\(\.\.\.args\),/);
});

test('chat view commands own message IDs, editor close and metadata delegation in the app layer', () => {
    const labels = [{ textContent: '' }, { textContent: '' }];
    const rows = labels.map(label => ({
        attributes: {}, classList: { remove: vi.fn(), add: vi.fn() },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        getAttribute(name) { return this.attributes[name]; },
        querySelectorAll: selector => selector === '.mesIDDisplay' ? [label] : [],
    }));
    const summary = { classList: { remove: vi.fn() } };
    const chatElement = { querySelectorAll: selector => selector === '.mes[mesid]' ? rows : [...rows, summary] };
    const document = { querySelectorAll: () => rows };
    const updateEditArrowClasses = vi.fn();
    const cancelMessageEdit = vi.fn();
    const cancelMessageReasoningEdit = vi.fn();
    const commands = { cancelMessageEdit, cancelMessageReasoningEdit };
    const state = { this_edit_mes_id: 3, mainChatMessageUiState: new Map([[1, { reasoningEditing: true }], [2, {}]]) };
    const saveChatConditional = vi.fn(async () => 'saved');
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
    const callPopupSpy = vi.spyOn(controller, 'callPopup').mockResolvedValue('done');
    const runtime = createLegacyDialogueRuntime({
        controller,
        document: { getElementById: () => null },
        presentation: null,
        transitionOpacity: vi.fn(),
        getAnimationDuration: () => 0,
        getAnimationEasing: () => 'linear',
        translate: strings => strings[0],
        isNode: () => false,
    });
    await expect(runtime.callPopup('hello', 'input', 'value', { wide: true, rows: 3 })).resolves.toBe('done');
    expect(callPopupSpy).toHaveBeenCalledWith('input', 'value', 3);
});

test('temporary chat status updates hidden and aria state without jQuery', () => {
    const status = { hidden: null, setAttribute: vi.fn() };
    const start = sessionRuntimeSource.indexOf('function setTemporaryChatStatus(');
    const end = sessionRuntimeSource.indexOf('\n}', start) + 2;
    expect(start).toBeGreaterThanOrEqual(0);
    const run = new Function('document', `${stripTypeScriptTypes(sessionRuntimeSource.slice(start, end), { mode: 'strip' })}; return setTemporaryChatStatus;`)({ getElementById: () => status });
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
    const open = vi.fn();
    const close = vi.fn();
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
    expect(messageCommandsSource).toMatch(/function applyMessageEditText\(messageId(?::\s*[^,)]+)?,\s*inputText(?::\s*[^)]+)?\)\s*\{/);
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
    const emit = vi.fn();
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
    const moduleSource = stripTypeScriptTypes(fsRead(path.join(repoRoot, 'app/lib/characters/authoring-ops.ts'), 'utf8'), { mode: 'strip' });
    const start = moduleSource.indexOf('export function createAuthoringCharacterOperations(ports');
    const end = moduleSource.length;
    const fields = { '.chat_scenario': {}, '.chat_system_prompt': {}, '.remove_scenario_override': {} };
    for (const field of Object.values(fields)) field.addEventListener = (type, handler) => { field[type] = handler; };
    const root = { querySelector: selector => fields[selector] };
    const wrapper = { set innerHTML(value) { this.html = value; }, content: root };
    const metadata = { scenario: 'old', system_prompt: 'prompt', mes_example: '' };
    const popup = vi.fn(async content => {
        expect(content).toBe(root);
        fields['.chat_scenario'].value = 'new';
        fields['.chat_scenario'].input();
        expect(metadata.scenario).toBe('old');
        return 0;
    });
    const avatarListSource = stripTypeScriptTypes(fsRead(path.join(repoRoot, 'app/lib/characters/authoring-ops-avatar-list.ts'), 'utf8'), { mode: 'strip' });
    const createCharacterAvatarListRenderer = new Function('document', `${avatarListSource.replace(/^export /gm, '')}; return createCharacterAvatarListRenderer;`)({ createElement: () => wrapper });
    const create = new Function('document', 'createCharacterAvatarListRenderer', `return ${moduleSource.slice(start, end).replace(/^export /, '')}`)({ createElement: () => wrapper }, () => createCharacterAvatarListRenderer({ document: { createElement: () => wrapper }, default_avatar: '', getThumbnailUrl: () => '', INTERACTABLE_CONTROL_CLASS: '' }));
    const run = create({
        toastr: { warn: vi.fn() },
        t: strings => strings[0],
        document: { createElement: () => wrapper, querySelector: () => null },
        Popup: {},
        POPUP_TYPE: { TEXT: 1 },
        POPUP_RESULT: { AFFIRMATIVE: 1 },
        callGenericPopup: popup,
        renderTemplateAsync: async () => '<div></div>',
        saveMetadata: vi.fn(),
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
    const createOrEditCharacter = vi.fn();
    const run = createCharacterSaveScheduler(fn => fn, createOrEditCharacter, 0);
    run();
    expect(createOrEditCharacter).toHaveBeenCalledTimes(1);
});

test('performance search uses visible native input and clears busy state', async () => {
    const librarySearchPerfSource = readFileSync(new URL('../app/lib/characters/library-search-perf.ts', import.meta.url), 'utf8');
    const start = librarySearchPerfSource.indexOf('async function measureCharacterSearchForPerf(');
    let braceDepth = 0;
    let end = -1;
    for (let i = librarySearchPerfSource.indexOf('{', start); i < librarySearchPerfSource.length; i++) {
        if (librarySearchPerfSource[i] === '{') braceDepth++;
        else if (librarySearchPerfSource[i] === '}' && --braceDepth === 0) { end = i + 1; break; }
    }
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const visible = { getClientRects: vi.fn(() => [1]), setAttribute: vi.fn() };
    const status = { hidden: true };
    const list = { querySelectorAll: () => [1, 2] };
    let listener;
    const run = createCharacterLibrarySearchPerf({ documentObject: { querySelector: selector => selector === '#rm_print_characters_block' ? list : status, getElementById: () => visible }, eventSource: { on: (_, fn) => { listener = fn; }, removeListener: vi.fn() }, pageLoadedEvent: 'loaded', entitiesFilter: { setFilterData: vi.fn() }, searchFilterType: 'search', printCharacters: async () => listener(), performanceObject: { now: () => 1 }, timerFunctions: { setTimeout: fn => { fn(); return 1; }, clearTimeout: vi.fn() } });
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
        document: { getElementById: () => popup, querySelector: vi.fn(), contains: () => true },
        HTMLElement: Object,
        Popper: { createPopper: vi.fn(() => ({ destroy: vi.fn(), update: vi.fn() })) },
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
    expect(createPastChatsPresenter).toBeInstanceOf(Function);
    const calls = [];
    const snapshot = { searchQuery: '', items: [], open };
    const controller = {
        setSearchQuery: vi.fn(), getSnapshot: () => snapshot,
        displayChats: vi.fn(async () => rendered), getRenderedSelection: () => 'selection',
    };
    const presentation = { focusSearch: vi.fn(() => calls.push('focus')) };
    const getSelectChatPresentation = vi.fn(() => mounted ? presentation : null);
    const setListState = vi.fn();
    const presenter = createPastChatsPresenter({
        getCurrentChatDetails: () => ({ sessionName: 'Current chat', avatarImgURL: '/thumbnail' }),
        getSelectChatListBridge: () => ({ controller, setListState }),
        getSelectChatPresentation,
        debounce: fn => fn,
        refreshChatBackupsBrowser: vi.fn(),
    });
    expect(presenter.getSelectChatSearchCommand()('early')).toBeUndefined();
    expect(controller.setSearchQuery).not.toHaveBeenCalled();
    expect(await presenter.displayPastChats()).toBe(shouldFocus ? 'selection' : null);
    expect(calls).toEqual(shouldFocus ? ['focus'] : []);
    expect(presentation.focusSearch).toHaveBeenCalledTimes(shouldFocus ? 1 : 0);
    expect(controller.displayChats).toHaveBeenCalledWith('', []);
    expect(setListState).toHaveBeenCalledWith({ currentChat: 'Current chat', avatarImg: '/thumbnail', characterName: '' });
    expect(getSelectChatPresentation).toHaveBeenCalledTimes(open && rendered ? 1 : 0);
});

test('authoring bridge reads title and token summaries from native shell nodes', () => {
    const start = authoringBridgeSource.indexOf('function getCharacterAuthoringReactBridgeState(');
    const end = authoringBridgeSource.indexOf('\n}', start) + 2;
    expect(start).toBeGreaterThanOrEqual(0);
    const nodes = { 'character_popup-button-h3': { textContent: '  Legacy title  ' }, result_info_total_tokens: { textContent: ' 42 ' }, result_info_permanent_tokens: { textContent: ' 5 ' } };
    const draft = { name: '', avatar: '', unsupportedFields: [] };
    const run = new Function('document', 'createCharacterAuthoringDraft', 'createCharacterAuthoringDraftFromCreateState', 'getCharacterAuthoringDirtyFields', 'getCharacterManagementDropdownActions', 'getAuthoringAuxWorldNames', 'isCharacterExternalMediaAllowed', 'getThumbnailUrl', 'requireCharacterLifecycleShellContext', `let create_save = {}, world_names = [], power_user = {}; function getCurrentCharacterAuthoringMode(){return 'create';} function getCurrentCharacterAuthoringSource(){return null;} ${authoringBridgeSource.slice(start, end)}; return getCharacterAuthoringReactBridgeState;`)({ getElementById: id => nodes[id] }, () => draft, () => draft, () => [], () => [], () => [], () => false, vi.fn(), () => ({ state: { power_user: {} } }));
    const state = run();
    expect(state.title).toBe('Legacy title');
    expect(state.tokenSummary).toEqual({ total: '42', permanent: '5' });
});


test.each([false, true])('replace current chat honors session changes during the list request (%s)', async stale => {
    const strippedSessionRuntimeSource = stripTypeScriptTypes(sessionRuntimeSource, { mode: 'strip' });
    let start = strippedSessionRuntimeSource.indexOf('async function replaceCurrentChat(');
    expect(start).toBeGreaterThanOrEqual(0);
    let braceDepth = 0;
    let end = -1;
    for (let i = strippedSessionRuntimeSource.indexOf('{', start); i < strippedSessionRuntimeSource.length; i++) {
        if (strippedSessionRuntimeSource[i] === '{') braceDepth++;
        else if (strippedSessionRuntimeSource[i] === '}' && --braceDepth === 0) { end = i + 1; break; }
    }
    expect(end).toBeGreaterThan(start);
    const field = { value: '' }, getChat = vi.fn(), save = vi.fn();
    const character = { avatar: 'a.png', chat: '' };
    let session = 0;
    const clearChat = vi.fn(async () => { session++; });
    const fetch = async () => ({ ok: true, json: async () => {
        if (stale) session++;
        return [{ file_name: 'saved.jsonl' }];
    } });
    const setMetadata = vi.fn();
    const run = new Function('document', 'clearChat', 'fetch', 'getRequestHeaders', 'sortMoments', 'timestampToMoment', 'saveCharacterDebounced', 'getChat', 'getChatSessionVersion', 'getCurrentUserHandle', 'setChatMetadata', 'name2', 'humanizedDateTime', `let chat_metadata, characters = [${JSON.stringify(character)}], this_chid = 0; ${strippedSessionRuntimeSource.slice(start, end)}; return replaceCurrentChat;`)({ getElementById: () => field }, clearChat, fetch, () => ({}), vi.fn(), vi.fn(), save, getChat, () => session, () => 'user', setMetadata, 'Bot', vi.fn(() => 'now'));
    await run(() => session === 0);
    expect(field.value).toBe(stale ? '' : 'saved');
    expect(clearChat).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(save).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(getChat).toHaveBeenCalledTimes(stale ? 0 : 1);
    expect(setMetadata).toHaveBeenCalledTimes(stale ? 0 : 1);
    if (!stale) expect(setMetadata).toHaveBeenCalledWith({});
});

test('closing a chat clears the direct character heading and emits chat change', async () => {
    const serviceSource = stripTypeScriptTypes(readFileSync(new URL('../app/lib/chat/chat-ops-lifecycle.ts', import.meta.url), 'utf8'), { mode: 'strip' });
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
    const emit = vi.fn();
    let currentMetadata = { old: true };
    const setMetadata = vi.fn(value => { currentMetadata = value; });
    const state = {
        is_send_press: false, isChatSaving: false, this_edit_mes_id: 'edit', selected_button: 'chat',
        get chat_metadata() { return currentMetadata; },
        set chat_metadata(value) { setMetadata(value); },
    };
    const publishChatEvent = (event, value) => emit(event === 'CHAT_CHANGED' ? 'change' : event, value);
    const run = new Function('state', 'document', 'waitUntilCondition', 'debounce_timeout', 'clearChat', 'setCharacterId', 'setCharacterName', 'setActiveCharacter', 'shell', 'select_rm_characters', 'publishChatEvent', 'getCurrentChatId', 'toastr', 't', 'globalThis', `${serviceSource.slice(start, end).replace('export ', '')}; return closeCurrentChat;`)(
        state, { getElementById: () => ({ children: [heading] }) }, async () => {}, { extended: 1 }, async () => {}, vi.fn(), vi.fn(), vi.fn(),
        () => ({ syncWorkspaceSessionFromRuntime: vi.fn() }), vi.fn(), publishChatEvent, () => null, { info: vi.fn() }, strings => strings.join(''), { document: { getElementById: () => ({ children: [heading] }) } },
    );
    expect(await run()).toBe(true);
    expect(heading.textContent).toBe('');
    expect(emit).toHaveBeenCalledWith('change', null);
    expect(currentMetadata).toEqual({});
    expect(setMetadata).toHaveBeenCalledWith({});
});

test('character import normalizes the native file type and sends matching multipart field', async () => {
    const moduleSource = fsRead(path.join(repoRoot, 'app/lib/characters/import-export.ts'), 'utf8');
    const start = moduleSource.indexOf('export function createCharacterImportExportOperations(ports');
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
    const row = { matches: selector => selector === '.mes', remove: vi.fn() };
    const motion = vi.fn((element, options) => { options.complete(); options.settled(); });
    const run = new Function('getChatElement', 'transitionOpacity', 'animation_duration', `${stripTypeScriptTypes(messageUiSource.slice(start, end))}; return removeLastMessage;`)(() => ({ children: [{ matches: () => false }, row] }), motion, 10);
    await run();
    expect(motion).toHaveBeenCalledWith(row, expect.objectContaining({ opacity: 0, duration: 10 }));
    expect(row.remove).toHaveBeenCalledTimes(1);
});

test('native dialogue content helper still renders supplied markup', () => {
    const nodes = Object.fromEntries(['dialogue_popup', 'dialogue_popup_cancel', 'dialogue_popup_ok', 'dialogue_popup_input', 'dialogue_popup_text', 'shadow_popup'].map(id => [id, {
        style: {}, dataset: {}, classList: { toggle: vi.fn() }, setAttribute: vi.fn(), focus: vi.fn(), querySelector: () => null, replaceChildren: vi.fn(), insertAdjacentHTML: vi.fn(), append: vi.fn(),
    }]));
    const runtime = createLegacyDialogueRuntime({
        controller: null,
        document: { getElementById: id => nodes[id] },
        presentation: null,
        transitionOpacity: vi.fn(),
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
