/* global document, toastr */
import { beforeEach, expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';

vi.doMock('../app/lib/notifications.ts', () => ({ default: new Proxy({}, { get: (_target, key) => globalThis.toastr?.[key] }) }));
const emit = vi.fn(async () => {});
const event_types = { CHARACTER_EDITED: 'edited', CHARACTER_DUPLICATED: 'duplicated' };
vi.doMock('../app/lib/events.ts', () => ({ eventSource: { emit }, event_types }));
vi.doMock('../app/lib/characters/authoring-model.js', () => ({ buildCharacterAuthoringFormData: vi.fn(), getCharacterAuthoringWriteUrl: vi.fn() }));
vi.doMock('../app/lib/characters/list-state.ts', () => ({ getCharacterDeleteCandidates: vi.fn(), shouldRefreshCharacterAfterEdit: () => true }));
vi.doMock('../app/lib/request-context.ts', () => ({ getRequestHeaders: () => ({}) }));
vi.doMock('../app/lib/workspace/panels-bridge.ts', () => ({ loadWorkspacePanelsModule: vi.fn() }));
vi.doMock('../app/lib/dialogs/world-cascade-dialog.ts', () => ({ buildCascadeSectionHtml: vi.fn(), showDeleteConfirmWithCascade: vi.fn() }));
const { registerCharacterLifecycleShellContext } = await import('../app/lib/characters/lifecycle-shell-context.ts');
const lifecycle = await import('../app/lib/characters/character-lifecycle-service.js');
lifecycle.installCharacterLifecycleEvents((event, ...args) => emit(event_types[event], ...args));
let state, shell, identity;

function installReadPorts({ onRead } = {}) {
    const readCharacter = vi.fn(async avatar => {
        onRead?.(avatar);
        return { avatar, chat: 'fresh', shallow: false };
    });
    lifecycle.installCharacterReadPorts({
        readCharacter,
        refreshCharacters: vi.fn(async () => {}),
        preserveLoadedCharacterChat: vi.fn(),
        replaceCharacterAt: vi.fn(),
        getCharacters: () => state.characters,
        getCharacterId: () => state.this_chid,
        warnCharacterMissingFromList: vi.fn(),
    });
    return readCharacter;
}


beforeEach(() => {
    emit.mockClear();
    identity = {};
    state = { settingsReady: true, create_save: {}, this_chid: '0', characters: [{ avatar: 'alice.png', canonical_card_version: 'form-version', data: {} }, { avatar: 'bob.png', data: {} }], chat: [], chat_metadata: {}, favsToHotswap: vi.fn() };
    shell = {
        state, getDraftTagIds: () => [], getCharacterWorldDraftIdentity: () => identity,
        getOneCharacter: vi.fn(async () => {}), getFirstMessage: vi.fn(() => ({ mes: 'Alice greeting' })),
        clearChat: vi.fn(async () => {}), printMessages: vi.fn(), saveChatConditional: vi.fn(),
        setTemporaryChatStatus: vi.fn(), select_rm_create: vi.fn(), formatCreatorNotes: () => '', timestampToMoment: () => ({ toISOString: () => '' }),
        updateFavButtonState: vi.fn(), getThumbnailUrl: () => '', setWorldInfoButtonClass: vi.fn(), checkEmbeddedWorld: vi.fn(), getCharacterSource: () => null, saveSettingsDebounced: vi.fn(),
        t: strings => strings.join(''),
    };
    registerCharacterLifecycleShellContext(shell);
    installReadPorts();
    const field = { html() { return this; }, get: () => ({}), attr: (_name, value) => value === undefined ? 'editcharacter' : field, data: () => '0', val(value) { return value === undefined ? '' : this; }, clone() { return this; }, replaceWith() {} };
    globalThis.$ = () => field;
    globalThis.document = { getElementById: id => id === 'form_create' ? { getAttribute: () => 'editcharacter', setAttribute: vi.fn() } : null, querySelector: () => ({ dataset: { chid: '0' } }), querySelectorAll: () => [] };
    globalThis.FormData = class extends Map { constructor() { super([['avatar_url', 'alice.png']]); } };
    globalThis.CustomEvent = class {};
    globalThis.toastr = { error: vi.fn(), warning: vi.fn(), success: vi.fn(), info: vi.fn() };
    lifecycle.select_selected_character('0', { switchMenu: false });
    emit.mockClear();
});

test('legacy edit sends greetings belonging to the editor identity without jQuery data', async () => {
    state.characters[0].data.alternate_greetings = ['Alice greeting'];
    state.characters[1].data.alternate_greetings = ['Bob one', 'Bob two'];
    document.querySelector = () => ({ dataset: { chid: '1' } });
    globalThis.FormData = class extends Map {
        constructor() { super([['avatar_url', 'alice.png']]); this.appended = []; }
        append(key, value) { this.appended.push([key, value]); }
    };
    const oldDollar = globalThis.$;
    globalThis.$ = selector => {
        if (selector === '.open_alternate_greetings') throw new Error('edit greeting identity must not use jQuery');
        return oldDollar(selector);
    };
    globalThis.fetch = vi.fn(async () => ({ ok: false }));
    await lifecycle.createOrEditCharacter();
    expect(fetch.mock.calls[0][1].body.appended).toEqual([['alternate_greetings', 'Bob one'], ['alternate_greetings', 'Bob two']]);
});

test('legacy full form retains its captured version and draft on conflict', async () => {
    state.characters[0].canonical_card_version = 'newer-roster-version';
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 409 }));
    await lifecycle.createOrEditCharacter();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/characters/edit');
    expect(fetch.mock.calls[0][1].body.get('expected_card_json')).toBe('form-version');
    expect(toastr.error).toHaveBeenCalledWith(expect.stringContaining('draft has been kept'));
    expect(shell.getOneCharacter).not.toHaveBeenCalled();
});

test.each(['old-chat', 'draft-chat'])('recent-chat merge rebases the legacy edit without overwriting a pending chat (%s)', async currentChat => {
    const previous = JSON.stringify({ chat: 'old-chat' });
    const cardJson = JSON.stringify({ chat: 'new-chat' });
    const next = JSON.stringify({ chat: 'new-chat', json_data: cardJson });
    Object.assign(state.characters[0], { chat: 'old-chat', canonical_card_version: previous });
    const chat = { value: currentChat }, json = { value: previous };
    const getElement = document.getElementById;
    document.getElementById = id => id === 'selected_chat_pole' ? chat : id === 'character_json_data' ? json : getElement(id);
    lifecycle.select_selected_character('0', { switchMenu: false });
    chat.value = currentChat;
    globalThis.FormData = class extends Map {
        constructor() { super([['avatar_url', 'alice.png'], ['chat', chat.value], ['json_data', json.value]]); }
    };
    globalThis.fetch = vi.fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ canonical_card_version: next }) })
        .mockResolvedValueOnce({ ok: false, status: 409 });
    const source = stripTypeScriptTypes(
        readFileSync(new URL('../app/lib/chat/chat-ops-lifecycle.ts', import.meta.url), 'utf8'),
        { mode: 'strip' },
    );
    const start = source.indexOf('export async function updateRemoteChatName(');
    const updateRemoteChatName = runInNewContext(`(${source.slice(start + 'export '.length, source.indexOf('\n}', start) + 2)})`, {
        state: { characters: state.characters }, fetch, getRequestHeaders: () => ({}),
        getCharacterPatchVersion: async character => character.canonical_card_version,
        acknowledgeLegacyCharacterWrite: lifecycle.acknowledgeLegacyCharacterWrite,
    });

    await updateRemoteChatName(0, 'new-chat');
    await lifecycle.createOrEditCharacter();
    const { body } = fetch.mock.calls[1][1];
    expect(body.get('expected_card_json')).toBe(next);
    expect(body.get('chat')).toBe(currentChat === 'old-chat' ? 'new-chat' : currentChat);
    expect(body.get('json_data')).toBe(cardJson);
});

test.each(['create', 'edit'])('the authoring favorite command writes through the current %s form', mode => {
    state.menu_type = mode;
    state.fav_ch_checked = false;
    shell.updateCharacterRow = vi.fn();
    shell.saveCharacterDebounced = vi.fn();
    shell.updateFavButtonState.mockImplementation(value => { state.fav_ch_checked = value; });

    lifecycle.toggleCharacterFormFavorite();
    expect(shell.updateFavButtonState).toHaveBeenCalledWith(true);
    if (mode === 'edit') {
        expect(shell.updateCharacterRow).toHaveBeenCalledWith('0', { fav: true });
        expect(shell.saveCharacterDebounced).toHaveBeenCalledTimes(1);
    } else {
        expect(shell.updateCharacterRow).not.toHaveBeenCalled();
        expect(shell.saveCharacterDebounced).not.toHaveBeenCalled();
    }
});

test('acknowledged favorite is carried into the next legacy full write', async () => {
    const favoriteVersion = JSON.stringify({ fav: true, data: { extensions: { fav: true } } });
    shell.updateFavButtonState.mockImplementation(value => { state.fav_ch_checked = value; });
    state.fav_ch_checked = false;
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 409 }));

    lifecycle.acknowledgeLegacyCharacterWrite('alice.png', 'form-version', favoriteVersion, { favorite: true });
    await lifecycle.createOrEditCharacter();
    const { body } = fetch.mock.calls[0][1];
    expect(body.get('expected_card_json')).toBe(favoriteVersion);
    expect(body.get('fav')).toBe('true');
});

test('new-chat reselection uses the committed card after an authoring projection error', async () => {
    const { buildCharacterAuthoringFormData } = await import('../app/lib/characters/authoring-model.js');
    const savedVersion = JSON.stringify({ description: 'saved description' });
    state.create_save = {};
    Object.assign(shell, {
        getCurrentCharacterAuthoringMode: () => 'edit',
        getCurrentCharacterAuthoringSource: () => state.characters[0],
        applyCharacterAuthoringSaveModel: vi.fn(),
    });
    installReadPorts({
        onRead: () => {
            Object.assign(state.characters[0], { canonical_card_version: savedVersion, json_data: savedVersion });
        },
    });
    buildCharacterAuthoringFormData.mockReturnValue(new Map([['avatar_url', 'alice.png'], ['expected_card_json', 'form-version']]));
    globalThis.fetch = vi.fn()
        .mockResolvedValueOnce({
            ok: false, status: 500,
            json: async () => ({ error: 'projection_failed', authority_committed: true, canonical_card_version: savedVersion }),
        })
        .mockResolvedValueOnce({ ok: false, status: 409 });
    try {
        await lifecycle.saveCharacterAuthoringFromPayload({ fields: { name: 'Alice' }, expectedCardJson: 'form-version' });
        // getChatResult fills the form again before new chat calls the legacy save.
        lifecycle.select_selected_character('0', { switchMenu: false });
        await lifecycle.createOrEditCharacter(new CustomEvent('newChat'));
        expect(fetch.mock.calls[1][1].body.get('expected_card_json')).toBe(savedVersion);
    } finally {
        buildCharacterAuthoringFormData.mockReset();
    }
});

test.each([
    ['matching authoring write', 'alice.png', 'form-version', false, true],
    ['matching authoring write with projection failure', 'alice.png', 'form-version', true, true],
    ['authoring write based on another snapshot', 'alice.png', 'other-version', false, false],
    ['authoring write for another avatar', 'bob.png', 'form-version', false, false],
])('%s only rebases the corresponding legacy form', async (_label, avatar, expectedCardJson, projectionFailed, advances) => {
    const { buildCharacterAuthoringFormData } = await import('../app/lib/characters/authoring-model.js');
    const savedVersion = JSON.stringify({ description: 'saved description', data: { extensions: { regex_scripts: [] } } });
    const jsonField = { value: '{"description":"old description"}' };
    const getElement = document.getElementById;
    document.getElementById = id => id === 'character_json_data' ? jsonField : getElement(id);
    state.create_save = {};
    Object.assign(shell, {
        getCurrentCharacterAuthoringMode: () => 'edit',
        getCurrentCharacterAuthoringSource: () => ({ avatar }),
        applyCharacterAuthoringSaveModel: vi.fn(),
    });
    buildCharacterAuthoringFormData.mockReturnValue(new Map([['avatar_url', avatar], ['expected_card_json', expectedCardJson]]));
    globalThis.fetch = vi.fn()
        .mockResolvedValueOnce({
            ok: !projectionFailed, status: projectionFailed ? 500 : 200,
            json: async () => ({ error: 'projection_failed', authority_committed: true, canonical_card_version: savedVersion }),
        })
        .mockResolvedValueOnce({ ok: false, status: 409 });
    try {
        await lifecycle.saveCharacterAuthoringFromPayload({ fields: { name: 'Alice' }, expectedCardJson, changedFields: [] });
        await lifecycle.createOrEditCharacter(new CustomEvent('newChat'));
        expect(fetch.mock.calls[1][1].body.get('expected_card_json')).toBe(advances ? savedVersion : 'form-version');
        expect(jsonField.value).toBe(advances ? savedVersion : '{"description":"old description"}');
    } finally {
        buildCharacterAuthoringFormData.mockReset();
    }
});

test('a completed edit refreshes its card but does not touch another selected chat', async () => {
    let respond;
    const readCharacter = installReadPorts();
    globalThis.fetch = vi.fn(() => new Promise(resolve => { respond = resolve; }));
    const saving = lifecycle.createOrEditCharacter();
    state.this_chid = '1';
    identity = {};
    const bobChat = [{ mes: 'Bob conversation' }];
    state.chat = bobChat;
    respond({ ok: true, json: async () => ({ canonical_card_version: 'new-version' }) });
    await saving;
    expect(readCharacter).toHaveBeenCalledWith('alice.png');
    expect(shell.getFirstMessage).not.toHaveBeenCalled();
    expect(shell.clearChat).not.toHaveBeenCalled();
    expect(state.chat).toBe(bobChat);
    expect(emit).not.toHaveBeenCalledWith('edited', expect.objectContaining({ detail: expect.objectContaining({ id: '1' }) }));
});

test('leaving and reopening the same character invalidates an earlier edit completion', async () => {
    let refreshed;
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ canonical_card_version: 'new-version' }) }));
    installReadPorts({ onRead: () => new Promise(resolve => { refreshed = resolve; }) });
    const saving = lifecycle.createOrEditCharacter();
    for (let i = 0; i < 8 && !refreshed; i++) await Promise.resolve();
    identity = {};
    refreshed();
    await saving;
    expect(shell.getFirstMessage).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
});

test('authoring reads legacy fallback fields without jQuery before issuing the write', async () => {
    const { buildCharacterAuthoringFormData } = await import('../app/lib/characters/authoring-model.js');
    const oldDocument = globalThis.document, oldDollar = globalThis.$;
    const fields = {
        selected_chat_pole: { value: 'chat-legacy' }, create_date_pole: { value: 'date-legacy' },
        character_json_data: { value: '{"legacy":true}' }, add_avatar_button: { files: [] },
    };
    globalThis.document = { getElementById: id => fields[id] ?? null };
    globalThis.$ = () => { throw new Error('authoring fallback must not use jQuery'); };
    state.create_save = {};
    shell.getCurrentCharacterAuthoringMode = () => 'edit';
    shell.getCurrentCharacterAuthoringSource = () => ({ avatar: 'alice.png' });


    const sentinel = new Error('stop after building');
    buildCharacterAuthoringFormData.mockImplementation(() => { throw sentinel; });
    try {
        await expect(lifecycle.saveCharacterAuthoringFromPayload({ fields: { name: 'Alice' }, expectedCardJson: 'form-version' })).rejects.toBe(sentinel);
        expect(buildCharacterAuthoringFormData).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
            existingAvatar: 'alice.png', chat: 'chat-legacy', createDate: 'date-legacy', jsonData: '{"legacy":true}', avatarFile: null,
        }));
    } finally {
        buildCharacterAuthoringFormData.mockReset(); globalThis.document = oldDocument; globalThis.$ = oldDollar;
    }
});

test('conditional edit advances its version and reports a committed projection failure', async () => {
    const { buildCharacterAuthoringFormData } = await import('../app/lib/characters/authoring-model.js');
    state.create_save = {};
    shell.getCurrentCharacterAuthoringMode = () => 'edit';
    shell.getCurrentCharacterAuthoringSource = () => ({ avatar: 'alice.png' });
    shell.applyCharacterAuthoringSaveModel = vi.fn();
    buildCharacterAuthoringFormData.mockReturnValue(new Map([['avatar_url', 'alice.png']]));
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ error: 'projection_failed', authority_committed: true, canonical_card_version: 'new-version' }) }));
    try {
        const result = await lifecycle.saveCharacterAuthoringFromPayload({ fields: { name: 'Alice' }, expectedCardJson: 'old-version', changedFields: ['description'] });
        expect(result).toEqual(expect.objectContaining({ ok: true, canonicalCardVersion: 'new-version', projectionFailed: true }));
        expect(toastr.warning).toHaveBeenCalled();
    } finally { buildCharacterAuthoringFormData.mockReset(); }
});

test('character conflict guidance matches in English and Chinese', () => {
    const locales = JSON.parse(readFileSync(new URL('../public/locales/zh-cn.json', import.meta.url), 'utf8'));
    const key = 'This character changed elsewhere. Your draft has been kept; copy your changes before reloading.';
    expect(locales[key]).toMatch(/重新加载前复制/);
});

test('legacy creation validates the native form without jQuery before generating', async () => {
    const oldDocument = globalThis.document, oldDollar = globalThis.$;
    const form = { getAttribute: () => 'createcharacter' }, avatar = { innerHTML: 'stale' };
    globalThis.document = { getElementById: id => ({ form_create: form, rm_info_avatar: avatar, character_name_pole: { value: 'Alice' } })[id] ?? null };
    globalThis.$ = () => { throw new Error('legacy form validation must not use jQuery'); };
    state.is_send_press = true;
    globalThis.fetch = vi.fn();
    try {
        await lifecycle.createOrEditCharacter();
        expect(avatar.innerHTML).toBe('');
        expect(fetch).not.toHaveBeenCalled();
        expect(toastr.error).toHaveBeenCalled();
    } finally { globalThis.document = oldDocument; globalThis.$ = oldDollar; }
});

test('successful legacy creation clears all field mirrors without jQuery or change events', async () => {
    const fields = Object.fromEntries(['character_name_pole', 'description_textarea', 'tags_textarea', 'depth_prompt_depth', 'depth_prompt_role'].map(id => [id, { value: 'stale' }]));
    const mirrorChanged = vi.fn();
    for (const id of ['character_world', 'alternate_greetings_template']) {
        fields[id] = new EventTarget();
        fields[id].value = 'stale';
        fields[id].addEventListener('change', mirrorChanged);
        fields[id].addEventListener('input', mirrorChanged);
    }
    const form = { getAttribute: () => 'createcharacter' };
    fields.form_create = form;
    const cross = { click: vi.fn() };
    fields.character_cross = cross;
    const avatar = { file: new File(['image'], 'avatar.png'), crop: { x: 12 } };
    fields['character_popup-button-h3'] = { textContent: 'Edit character' };
    fields.character_name_pole.value = 'New';
    globalThis.document = { getElementById: id => fields[id] ?? null };
    globalThis.FormData = class extends Map { constructor() { super(); } append(key, value) { this.set(key, value); } };
    const chain = { trigger() { return this; }, val() { return this; }, clone() { return this; }, replaceWith() { return this; }, text() { return this; } };
    globalThis.$ = selector => {
        if (selector === '#add_avatar_button') throw new Error('avatar reset must preserve the input without jQuery');
        if (selector === '#character_cross') throw new Error('creation popup close must not use jQuery');
        if (['#character_name_pole', '#description_textarea', '#tags_textarea', '#depth_prompt_depth', '#depth_prompt_role', '#character_popup-button-h3', '#character_world', '#alternate_greetings_template'].includes(selector)) throw new Error(`creation reset uses jQuery: ${selector}`);
        return chain;
    };
    state.create_save = { avatar, alternate_greetings: [], extensions: {}, extra_books: [] };
    shell.ensureImageFormatSupported = async file => file;
    state.depth_prompt_depth_default = 4; state.depth_prompt_role_default = 0;
    Object.assign(shell, { assignTagIdsToAvatar: vi.fn(), getCharacters: vi.fn(async () => { expect(cross.click).toHaveBeenCalledTimes(1); }), select_rm_info: vi.fn() });
    globalThis.fetch = vi.fn(async () => ({ ok: true, text: async () => 'new.png' }));
    await lifecycle.createOrEditCharacter();
    expect(cross.click).toHaveBeenCalledTimes(1);

    expect(fields.character_name_pole.value).toBe('');
    expect(fields.description_textarea.value).toBe('');
    expect(fields.tags_textarea.value).toBe('');
    expect(fields.character_world.value).toBe('');
    expect(fields.alternate_greetings_template.value).toBe('');
    expect(mirrorChanged).not.toHaveBeenCalled();
    expect(String(fields.depth_prompt_depth.value)).toBe('4');
    expect(String(fields.depth_prompt_role.value)).toBe('0');
    expect(fields['character_popup-button-h3'].textContent).toBe('Create character');
    expect(state.create_save).toEqual(expect.objectContaining({ name: '', world: '', depth_prompt_depth: 4, depth_prompt_role: 0, alternate_greetings: [] }));
    expect(shell.assignTagIdsToAvatar).toHaveBeenCalledWith('new.png', []);
    expect(shell.select_rm_info).toHaveBeenCalledWith('char_create', 'new.png', 'alice.png');
    expect(fetch.mock.calls[0][1].body.get('avatar')).toBe(avatar.file);
    expect(decodeURIComponent(fetch.mock.calls[0][0])).toBe('/api/characters/create?crop={"x":12}');
    expect(state.create_save.avatar).toBeNull();
});

test('a current character edit restores the save control without jQuery', async () => {
    const saveButton = { setAttribute: vi.fn() };
    globalThis.document = { getElementById: id => id === 'form_create' ? { getAttribute: () => 'editcharacter' } : id === 'create_button' ? saveButton : null, querySelector: () => ({ dataset: { chid: '0' } }) };
    const field = { data: () => '0', val() { return this; }, clone() { return this; }, replaceWith() {} };
    globalThis.$ = selector => {
        if (selector === '#create_button') throw new Error('edit save control must not use jQuery');
        if (selector === '#add_avatar_button') throw new Error('avatar reset must preserve the input without jQuery');
        return field;
    };
    state.chat_metadata.tainted = true;
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ canonical_card_version: 'new-version' }) }));
    const avatar = { file: new File(['edited'], 'upload.png'), crop: { x: 5 } };
    shell.ensureImageFormatSupported = async file => file;
    await lifecycle.createOrEditCharacter(undefined, avatar);
    expect(saveButton.setAttribute).toHaveBeenCalledWith('value', 'Save');
    expect(emit).toHaveBeenCalledWith('edited', expect.objectContaining({ detail: expect.objectContaining({ id: '0' }) }));
    expect(fetch.mock.calls[0][1].body.get('avatar_url')).toBe('alice.png');
    expect(fetch.mock.calls[0][1].body.get('avatar')).toBe(avatar.file);
    expect(decodeURIComponent(fetch.mock.calls[0][0])).toBe('/api/characters/edit?crop={"x":5}');
});

test('authoring does not save a shallow character without a version', async () => {
    state.create_save = {};
    state.characters[0].shallow = true;
    Object.assign(shell, {
        getCurrentCharacterAuthoringMode: () => 'edit',
        getCurrentCharacterAuthoringSource: () => state.characters[0],
        applyCharacterAuthoringSaveModel: vi.fn(),
    });
    globalThis.fetch = vi.fn();
    await expect(lifecycle.saveCharacterAuthoringFromPayload({ fields: { name: 'Alice' } })).rejects.toThrow('Character not loaded');
    expect(fetch).not.toHaveBeenCalled();
});

test('authoring returns the version from the committed write', async () => {
    const { buildCharacterAuthoringFormData, getCharacterAuthoringWriteUrl } = await import('../app/lib/characters/authoring-model.js');
    state.create_save = {};
    Object.assign(shell, {
        getCurrentCharacterAuthoringMode: () => 'edit',
        getCurrentCharacterAuthoringSource: () => state.characters[0],
        applyCharacterAuthoringSaveModel: vi.fn(),
    });
    buildCharacterAuthoringFormData.mockReturnValue(new Map([['avatar_url', 'alice.png']]));
    getCharacterAuthoringWriteUrl.mockReturnValue('/api/characters/edit');
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ canonical_card_version: 'committed version' }) }));
    try {
        const result = await lifecycle.saveCharacterAuthoringFromPayload({ fields: { name: 'Alice' }, expectedCardJson: 'old version', changedFields: [] });
        expect(result.canonicalCardVersion).toBe('committed version');
    } finally {
        buildCharacterAuthoringFormData.mockReset();
        getCharacterAuthoringWriteUrl.mockReset();
    }
});

test('authoring forwards its snapshot and surfaces a conflict without refreshing the draft source', async () => {
    const { buildCharacterAuthoringFormData, getCharacterAuthoringWriteUrl } = await import('../app/lib/characters/authoring-model.js');
    const readCharacter = installReadPorts();
    state.create_save = {};
    Object.assign(shell, {
        getCurrentCharacterAuthoringMode: () => 'edit',
        getCurrentCharacterAuthoringSource: () => state.characters[0],
        applyCharacterAuthoringSaveModel: vi.fn(),
    });

    const form = new Map([['avatar_url', 'alice.png']]);
    buildCharacterAuthoringFormData.mockReturnValue(form);
    getCharacterAuthoringWriteUrl.mockReturnValue('/api/characters/edit');
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 409 }));
    const model = { fields: { name: 'Alice', description: 'unsaved draft' }, expectedCardJson: 'old version' };
    try {
        await expect(lifecycle.saveCharacterAuthoringFromPayload(model)).rejects.toThrow('status 409');
        expect(buildCharacterAuthoringFormData).toHaveBeenCalledWith(model, expect.anything());
        expect(fetch.mock.calls[0][1].body).toBe(form);
        expect(toastr.error).toHaveBeenCalledWith(expect.stringContaining('draft has been kept'));
        expect(readCharacter).not.toHaveBeenCalled();
        expect(model.fields.description).toBe('unsaved draft');
    } finally {
        buildCharacterAuthoringFormData.mockReset();
        getCharacterAuthoringWriteUrl.mockReset();
    }
});
test('payload edit does not attach or clear the confirmed creation upload', async () => {
    const { buildCharacterAuthoringFormData, getCharacterAuthoringWriteUrl } = await import('../app/lib/characters/authoring-model.js');
    const file = new File(['avatar'], 'avatar.png', { type: 'image/png' });
    const upload = { file, crop: { x: 4 } };
    state.create_save = { avatar: upload };
    Object.assign(shell, {
        getCurrentCharacterAuthoringMode: () => 'edit',
        getCurrentCharacterAuthoringSource: () => state.characters[0],
        ensureImageFormatSupported: vi.fn(async value => value),
        applyCharacterAuthoringSaveModel: vi.fn(),
    });
    buildCharacterAuthoringFormData.mockReturnValue(new Map([['avatar_url', 'alice.png']]));
    getCharacterAuthoringWriteUrl.mockReturnValue('/api/characters/edit');
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ canonical_card_version: 'new-version' }) }));
    try {
        const result = await lifecycle.saveCharacterAuthoringFromPayload({ fields: { name: 'Alice' }, expectedCardJson: 'form-version', changedFields: [] });
        expect(result.ok).toBe(true);
        expect(buildCharacterAuthoringFormData).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ avatarFile: null }));
        expect(state.create_save.avatar).toBe(upload);
    } finally {
        buildCharacterAuthoringFormData.mockReset();
        getCharacterAuthoringWriteUrl.mockReset();
    }
});
