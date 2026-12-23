import { expect, vi, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { createRegexListBridge } from '../app/lib/regex/list-controller.ts';
import { deleteValueByPath, setValueByPath } from '../app/lib/utils/primitives.ts';
import { createRuntimeSettingsConflictGuard } from '../app/lib/settings/react-runtime-provider.ts';
import { createRuntimeSettingsPersistence, withStrictSettingsSaveFailureHandler } from '../app/lib/settings/runtime-settings-persistence.ts';
import { createBackgroundSettingsController, createWorkspaceSettingsOwner } from '../app/lib/settings/workspace-settings.ts';

// Unit proof: production functions with controlled browser and persistence boundaries.
// The lane creates isolated data/tmp roots; the invoking worker owns cleanup. Budget: 10s.
function functions(path, start, end, context) {
    const raw = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    const source = path.endsWith('.ts') ? stripTypeScriptTypes(raw) : raw;
    const code = source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
        .replaceAll('export ', '');
    return runInNewContext(`(() => { ${code}; return { getRegexScripts, getScriptsByType, captureRegexTarget, getScriptsForTarget, saveScriptsByType, authorizeRegexTarget }; })()`, context);
}

function setup() {
    const alice = { avatar: 'alice.png', data: { extensions: { regex_scripts: [{ id: 'a' }] } } };
    const bob = { avatar: 'bob.png', data: { extensions: { regex_scripts: [{ id: 'b' }] } } };
    const preset = { extensions: { regex_scripts: [{ id: 'p' }] } };
    let selected = 'one';
    const manager = {
        apiId: 'api', getSelectedPresetName: () => selected,
        getCompletionPresetByName: name => name === 'one' ? preset : undefined,
        readPresetExtensionField: ({ path }) => path === 'regex_scripts' ? preset.extensions.regex_scripts : [],
        writePresetExtensionField: vi.fn(async () => {}),
    };
    const context = {
        SCRIPT_TYPES: { GLOBAL: 0, SCOPED: 1, PRESET: 2 }, SCRIPT_TYPE_UNKNOWN: -1,
        DEFAULT_GET_REGEX_SCRIPTS_OPTIONS: { allowedOnly: false }, characters: [alice, bob], this_chid: 0,
        feature_settings: {}, getPresetManager: () => manager, saveSettingsDebounced: vi.fn(),
        requestSettingsSave: (...args) => context.saveSettingsDebounced(...args),
        saveSettingsStrict: vi.fn(async () => {}), withStrictSettingsSaveFailureHandler, writeExtensionField: vi.fn(async () => {}),
        setPath: (obj, [key, id], val) => { obj[key] ??= {}; obj[key][id] = val; }, console,
    };
    context.getCurrentPresetAPI = () => manager.apiId;
    context.getCurrentPresetName = () => manager.getSelectedPresetName();
    const api = functions('app/lib/regex/engine.ts', 'export function getRegexScripts(', '\n/**\n * Check if character', context);
    return { ...api, context, alice, bob, manager, preset, select: name => { selected = name; } };
}

function remoteSyncFixture(featureSettings) {
    let revision = 2;
    let document;
    const service = createRuntimeSettingsPersistence({
        conflict: { hasConflict: () => false },
        isReady: () => true,
        schedule: () => {},
        isResponseCustomized: () => false,
        restoreResponse: () => {},
        version: () => '1',
        ensureVersion: async () => {},
        persistedCurrentVersion: () => '1',
        accountStorage: () => ({}),
        activeCharacter: () => null,
        amountGen: () => 1,
        maxContext: () => 1,
        mainApi: () => 'x',
        worldInfoSettings: () => ({}),
        powerUser: () => ({}),
        featureSettings: () => featureSettings,
        tags: () => [],
        tagMap: () => ({}),
        oaiSettings: () => ({}),
        background: () => ({}),
        getRevision: () => revision,
        setRevision: value => { revision = value; },
        setDocument: value => { document = value; },
        beginSnapshot: () => ({}),
        finishSnapshot: () => {},
        compress: async request => request,
        headers: () => ({}),
        post: async () => ({ ok: true, json: async () => ({ result: 'ok', settings_revision: 3 }) }),
        applyResolution: () => {},
        onConflict: () => {},
        onError: () => {},
        emitUpdated: async () => {},
    });
    const { settings_revision, ...initial } = service.buildRuntimeSettingsPayload();
    service.initialize(initial, settings_revision);
    return { service, initial, getRevision: () => revision, getDocument: () => document };
}

test('captured character survives selection and index changes, and rejects removal', async () => {
    const s = setup();
    const target = s.captureRegexTarget(1);
    s.context.characters.reverse();
    s.context.this_chid = 0;
    expect(s.getScriptsForTarget(target)).toEqual([{ id: 'a' }]);
    await s.saveScriptsByType([{ id: 'new' }], 1, target);
    expect(s.context.writeExtensionField).toHaveBeenCalledWith(1, 'regex_scripts', [{ id: 'new' }], expect.anything());
    s.context.characters.splice(1, 1);
    await expect(s.saveScriptsByType([], 1, target)).rejects.toThrow();
});

test('captured preset is saved by name after switching and rejects replacement', async () => {
    const s = setup();
    const target = s.captureRegexTarget(2);
    s.select('two');
    expect(s.getScriptsForTarget(target)).toEqual([{ id: 'p' }]);
    await s.saveScriptsByType([{ id: 'new' }], 2, target);
    expect(s.manager.writePresetExtensionField).toHaveBeenCalledWith(expect.objectContaining({ name: 'one', value: [{ id: 'new' }] }));
    s.manager.getCompletionPresetByName = () => ({});
    await expect(s.saveScriptsByType([], 2, target)).rejects.toThrow();
});

test('strict save reports target removal during the pending write', async () => {
    const s = setup();
    const target = s.captureRegexTarget(1);
    let finish;
    s.context.writeExtensionField.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = s.saveScriptsByType([], 1, target);
    s.context.characters.splice(0, 1);
    finish();
    await expect(pending).rejects.toThrow('no longer exists');
});

test('authorization persists even when already allowed and reports failure', async () => {
    const s = setup();
    const target = s.captureRegexTarget(1);
    s.context.feature_settings.character_allowed_regex = ['alice.png'];
    s.context.saveSettingsStrict.mockRejectedValueOnce(new Error('offline'));
    await expect(s.authorizeRegexTarget(target)).rejects.toThrow('offline');
    expect(s.context.feature_settings.character_allowed_regex).toEqual(['alice.png']);
    await s.authorizeRegexTarget(target);
    expect(s.context.saveSettingsStrict).toHaveBeenCalledTimes(2);
});

test('global strict failure leaves newer memory intact; legacy remains debounced', async () => {
    const s = setup();
    let reject;
    s.context.saveSettingsStrict.mockImplementationOnce(() => new Promise((_, r) => { reject = r; }));
    const first = s.saveScriptsByType([{ id: 'first' }], 0, s.captureRegexTarget(0));
    await s.saveScriptsByType([{ id: 'later' }], 0);
    reject(new Error('offline'));
    await expect(first).rejects.toThrow('offline');
    expect(s.context.feature_settings.regex).toEqual([{ id: 'later' }]);
    expect(s.context.saveSettingsDebounced).toHaveBeenCalled();
});

test('allowed client execution honors the global opt-out without changing stored rules', () => {
    const s = setup();
    s.context.feature_settings.regex = [{ id: 'g', disabled: false }];
    s.context.feature_settings.character_allowed_regex = ['alice.png'];
    s.context.feature_settings.preset_allowed_regex = { api: ['one'] };
    const ids = scripts => scripts.map(script => script.id).sort();

    expect(s.getScriptsByType(0, { allowedOnly: true })).toEqual([{ id: 'g', disabled: false }]);
    expect(ids(s.getRegexScripts({ allowedOnly: true }))).toEqual(['a', 'g', 'p']);

    s.context.feature_settings.regex_global_disabled = true;
    expect(s.getScriptsByType(0, { allowedOnly: true })).toEqual([]);
    expect(ids(s.getRegexScripts({ allowedOnly: true }))).toEqual(['a', 'p']);
    expect(ids(s.getRegexScripts())).toEqual(['a', 'g', 'p']);
    expect(s.context.feature_settings.regex).toEqual([{ id: 'g', disabled: false }]);
});

test('global authorization persists an explicit opt-out and restores defaults on failure', async () => {
    const s = setup();
    s.context.feature_settings.regex = [{ id: 'g', disabled: false }];
    const target = s.captureRegexTarget(0);

    await s.authorizeRegexTarget(target, false);
    expect(s.context.feature_settings.regex_global_disabled).toBe(true);
    expect(s.context.saveSettingsStrict).toHaveBeenCalledTimes(1);
    expect(s.context.feature_settings.regex).toEqual([{ id: 'g', disabled: false }]);

    await s.authorizeRegexTarget(target, true);
    expect(Object.hasOwn(s.context.feature_settings, 'regex_global_disabled')).toBe(false);
    expect(s.context.saveSettingsStrict).toHaveBeenCalledTimes(2);

    s.context.saveSettingsStrict.mockRejectedValueOnce(new Error('offline'));
    await expect(s.authorizeRegexTarget(target, false)).rejects.toThrow('offline');
    expect(Object.hasOwn(s.context.feature_settings, 'regex_global_disabled')).toBe(false);
});

test('failed global authorization does not undo a different current value', async () => {
    const s = setup();
    let reject;
    s.context.saveSettingsStrict.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const pending = s.authorizeRegexTarget(s.captureRegexTarget(0), true);
    s.context.feature_settings.regex_global_disabled = true;
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(s.context.feature_settings.regex_global_disabled).toBe(true);
});

test('global toolbar setter mirrors the persisted scope and refresh contract', async () => {
    const s = setup();
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/regex/index.ts', import.meta.url), 'utf8'));
    const start = source.indexOf('const regexToolbar = {') + 'const regexToolbar = '.length;
    const end = source.indexOf('\n};', start) + 2;
    const reloadCurrentChat = vi.fn(async () => {});
    const context = { ...s.context, captureRegexTarget: s.captureRegexTarget, authorizeRegexTarget: s.authorizeRegexTarget,
        reloadCurrentChat, t: text => text[0] };
    const toolbar = runInNewContext(`(${source.slice(start, end)})`, context);

    expect(toolbar.globalAllowed).toBe(true);
    await toolbar.setGlobalAllowed(false);
    expect(s.context.feature_settings.regex_global_disabled).toBe(true);
    expect(toolbar.globalAllowed).toBe(false);
    expect(reloadCurrentChat).toHaveBeenCalledTimes(1);
    await toolbar.setGlobalAllowed(true);
    expect(toolbar.globalAllowed).toBe(true);
    expect(reloadCurrentChat).toHaveBeenCalledTimes(2);

    reloadCurrentChat.mockImplementationOnce(async () => { throw new Error('refresh failed'); });
    await expect(toolbar.setGlobalAllowed(false)).rejects.toThrow('refresh failed');
    expect(toolbar.globalAllowed).toBe(false);
});

test('remote regex global owner syncs existing tabs without overwriting unsaved local edits', () => {
    const s = setup();
    const sync = remoteSyncFixture(s.context.feature_settings);
    s.context.feature_settings.character_allowed_regex = ['local-unsaved'];
    s.context.feature_settings.regex = [{ id: 'g', disabled: false }];

    expect(s.getScriptsByType(0, { allowedOnly: true })).toEqual([{ id: 'g', disabled: false }]);
    expect(sync.service.syncRemoteCanonical({
        ...sync.initial,
        feature_settings: { character_allowed_regex: ['remote'], regex: [{ id: 'g', disabled: false }], regex_global_disabled: true },
    }, 3)).toBe(true);

    expect(s.context.feature_settings).toEqual({ character_allowed_regex: ['local-unsaved'], regex: [{ id: 'g', disabled: false }], regex_global_disabled: true });
    expect(s.getScriptsByType(0, { allowedOnly: true })).toEqual([]);

    expect(sync.service.syncRemoteCanonical({
        ...sync.initial,
        feature_settings: { character_allowed_regex: ['remote'], regex: [{ id: 'g', disabled: false }] },
    }, 4)).toBe(true);
    expect(Object.hasOwn(s.context.feature_settings, 'regex_global_disabled')).toBe(false);
    expect(s.getScriptsByType(0, { allowedOnly: true })).toEqual([{ id: 'g', disabled: false }]);
});

test('remote sync preserves an unsaved local regex global edit', () => {
    const s = setup();
    const sync = remoteSyncFixture(s.context.feature_settings);
    s.context.feature_settings.regex = [{ id: 'g', disabled: false }];

    sync.service.syncRemoteCanonical({
        ...sync.initial,
        feature_settings: { regex: [{ id: 'g', disabled: false }], regex_global_disabled: true },
    }, 3);
    expect(s.getScriptsByType(0, { allowedOnly: true })).toEqual([]);

    s.context.feature_settings.regex_global_disabled = false;
    expect(sync.service.syncRemoteCanonical({
        ...sync.initial,
        feature_settings: { regex: [{ id: 'g', disabled: false }] },
    }, 4)).toBe(true);
    expect(s.context.feature_settings.regex_global_disabled).toBe(false);
    expect(s.getScriptsByType(0, { allowedOnly: true })).toEqual([{ id: 'g', disabled: false }]);
});

function extract(path, start, end, context) {
    const raw = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    const source = path.endsWith('.ts') ? stripTypeScriptTypes(raw) : raw;
    const i = source.indexOf(start);
    return runInNewContext(`(${source.slice(i, source.indexOf(end, i)).replace('export ', '')})`, context);
}

function settingsSetup(featureSettings = {}) {
    const requests = [];
    const context = {
        getBackgroundSettings: createBackgroundSettingsController().getSettings,
        settingsOwner: createWorkspaceSettingsOwner(),
        settingsReady: true, generationCaller: { TempResponseLength: { isCustomized: () => false } }, currentVersion: '1',
        deferredStartup: { version: () => '1', ensureVersion: async () => {} }, settings: {},
        resolvePersistedCurrentVersion: () => '1', accountStorage: { getState: () => ({}) }, active_character: null,
        amount_gen: 1, max_context: 1, main_api: 'x', getWorldInfoSettings: () => ({}), power_user: {},
        feature_settings: featureSettings, tags: [], tag_map: {}, oai_settings: {}, background_settings: {}, settingsDocumentRevision: 1,
        beginSettingsSaveSnapshot: () => ({}), finishSettingsSaveSnapshot: vi.fn(), compressRequest: async x => x,
        getRequestHeaders: () => ({}), withWorkspaceTabHeader: headers => headers,
        fetchWithCsrfRecovery: (_, request) => new Promise(resolve => requests.push({ request, resolve })),
        requestSettings: async () => ({ ok: true, json: async () => ({ settings_revision: 4, settings: { amount_gen: 3 } }) }),
        resolveStartupSettingsPlan: ({ data }) => data,
        eventSource: { emit: async () => {} }, event_types: { SETTINGS_UPDATED: 'updated' },
        toastr: { error: vi.fn(), warning: vi.fn() }, t: strings => strings[0], console: { warn: vi.fn(), error: vi.fn() },
        saveSettingsDebounced: vi.fn(),
        runtimeSettingsConflict: createRuntimeSettingsConflictGuard(), window: { dispatchEvent: vi.fn() }, Event: class Event {},
    };
    context.createRuntimeSettingsPersistence = createRuntimeSettingsPersistence;
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/settings/runtime.ts', import.meta.url), 'utf8'));
    const start = source.indexOf('const runtimeSettingsPersistence = createRuntimeSettingsPersistence({');
    const end = source.indexOf('\n}', source.indexOf('export async function saveSettings(', start)) + 2;
    const { saveSettings: save, buildRuntimeSettingsPayload } = runInNewContext(
        `(() => { ${source.slice(start, end).replace('export async function', 'async function')};
            const { settings_revision, ...initial } = buildRuntimeSettingsPayload();
            runtimeSettingsPersistence.initialize(initial, settings_revision);
            return { saveSettings, buildRuntimeSettingsPayload }; })()`, context,
    );
    context.buildRuntimeSettingsPayload = buildRuntimeSettingsPayload;
    context.saveSettings = save;
    return { save, context, requests };
}

const tick = () => new Promise(setImmediate);
const success = revision => ({ ok: true, json: async () => ({ result: 'ok', settings_revision: revision }) });

test.each([1, 2].flatMap(type => [true, false].map(allowed => ({ type, allowed }))))(
    'failed authorization rolls back before a queued settings save builds its payload: %j', async ({ type, allowed }) => {
        const settings = settingsSetup();
        const regex = setup();
        const id = type === 1 ? 'alice.png' : 'one';
        const list = allowed ? ['unrelated'] : [id, 'unrelated'];
        if (type === 1) regex.context.feature_settings.character_allowed_regex = list;
        else regex.context.feature_settings.preset_allowed_regex = { api: list };
        const getSavedList = payload => type === 1
            ? payload.feature_settings.character_allowed_regex
            : payload.feature_settings.preset_allowed_regex.api;
        settings.context.feature_settings = regex.context.feature_settings;
        // Exercise the real strict wrapper's asynchronous forwarding boundary.
        regex.context.saveSettingsStrict = extract('app/lib/generation/presets/preset-manager.js', 'export async function saveSettingsStrict(', '\n/**', { saveSettings: settings.save });
        const authorization = regex.authorizeRegexTarget(regex.captureRegexTarget(type), allowed);
        const failed = expect(authorization).rejects.toThrow('offline');
        await tick();
        expect(getSavedList(JSON.parse(settings.requests[0].request.body)).includes(id)).toBe(allowed);
        list.push('another');
        const later = settings.save(0, { strict: true });
        settings.requests[0].resolve({ ok: false, status: 500, statusText: 'offline' });
        await failed;
        await tick();
        expect(settings.requests).toHaveLength(2);
        const saved = JSON.parse(settings.requests[1].request.body);
        settings.requests[1].resolve(success(2));
        await later;
        expect(list.includes(id)).toBe(!allowed);
        expect(getSavedList(saved)).toEqual(list);
        expect(getSavedList(saved)).toEqual(expect.arrayContaining(['unrelated', 'another']));
    });

test('strict settings waits for response, fails closed on revision conflicts and rejects HTTP errors', async () => {
    const s = settingsSetup();
    s.context.amount_gen = 2;
    let settled = false;
    const save = s.save(0, { strict: true }).finally(() => { settled = true; });
    await tick();
    expect(settled).toBe(false);
    s.requests[0].resolve({ ok: false, status: 409, json: async () => ({ settings_revision: 4 }) });
    await expect(save).rejects.toThrow('revision conflict');
    expect(s.context.settingsDocumentRevision).toBe(1);
    expect(s.requests).toHaveLength(1);
    await expect(s.save(0, { strict: true })).rejects.toThrow('runtime settings conflict');
    expect(s.requests).toHaveLength(1);
    const fresh = settingsSetup();
    fresh.context.amount_gen = 2;
    const failed = fresh.save(0, { strict: true });
    await tick();
    fresh.requests[0].resolve({ ok: false, status: 500, statusText: 'offline' });
    await expect(failed).rejects.toThrow('offline');
    const legacy = fresh.save();
    await tick();
    fresh.requests[1].resolve({ ok: false, status: 500, statusText: 'offline' });
    await expect(legacy).resolves.toBeUndefined();
});

test('queued settings and temporary override never report strict success', async () => {
    const s = settingsSetup();
    s.context.settingsReady = false;
    await expect(s.save(0, { strict: true })).rejects.toThrow('queued');
    await expect(s.save()).resolves.toBeUndefined();
    s.context.settingsReady = true;
    s.context.generationCaller.TempResponseLength.isCustomized = () => true;
    await expect(s.save(0, { strict: true })).rejects.toThrow('queued');
    expect(s.requests).toHaveLength(0);
    expect(s.context.saveSettingsDebounced).toHaveBeenCalledTimes(3);
});

test('character strict non-OK rejects without reverting a later edit', async () => {
    let finish;
    const character = { avatar: 'a', data: { extensions: {} } };
    const context = {
        readFeatureSettingsContext: () => ({ characters: [character], characterId: 0 }), UNSET_VALUE: '__unset',
        extensionFieldWrites: new WeakMap(),
        getCharacterPatchVersion: async () => 'card-version',
        setValueByPath: (object, path, value) => { object.data.extensions.regex_scripts = value; },
        deleteValueByPath: vi.fn(), getRequestHeaders: () => ({}), console,
        fetch: () => new Promise(resolve => { finish = resolve; }),
    };
    const write = extract('app/lib/settings/feature-settings.ts', 'export async function writeExtensionField(', '\n/**', context);
    const first = write(0, 'regex_scripts', [{ id: 'first' }], { strict: true });
    character.data.extensions.regex_scripts = [{ id: 'later' }];
    await tick();
    finish({ ok: false, statusText: 'offline' });
    await expect(first).rejects.toThrow('offline');
    expect(character.data.extensions.regex_scripts).toEqual([{ id: 'later' }]);
});

test('bulk extension write sends roster snapshots and applies only successful versions', async () => {
    const alice = { avatar: 'alice.png', canonical_card_version: 'alice-old', data: { extensions: {} } };
    const bob = { avatar: 'bob.png', canonical_card_version: 'bob-old', data: { extensions: {} } };
    const response = { updated: ['alice.png'], skipped: [], failed: ['bob.png'], conflicts: ['bob.png'], canonical_card_versions: { 'alice.png': 'alice-new' } };
    const fetch = vi.fn(async () => ({ ok: true, json: async () => response }));
    const context = {
        readFeatureSettingsContext: () => ({ characters: [alice, bob] }), UNSET_VALUE: '__@@UNSET@@__',
        getCharacterPatchVersion: async character => character.canonical_card_version,
        acknowledgeLegacyCharacterWrite: vi.fn(),
        getRequestHeaders: () => ({}), setValueByPath, deleteValueByPath: vi.fn(), fetch, console,
    };
    const write = extract('app/lib/settings/feature-settings.ts', 'export async function writeExtensionFieldBulk(', '\nconst coreFeatureInitPromises', context);
    const result = await write([], 'example', 'value', { filterPath: 'data.extensions.example' });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ avatars: [], expected_card_json_by_avatar: { 'alice.png': 'alice-old', 'bob.png': 'bob-old' }, data: { data: { extensions: { example: 'value' } } }, filter: { path: 'data.extensions.example' } });
    expect(result).toBe(response);
    expect(alice.canonical_card_version).toBe('alice-new');
    expect(alice.data.extensions.example).toBe('value');
    expect(context.acknowledgeLegacyCharacterWrite.mock.calls).toEqual([['alice.png', 'alice-old', 'alice-new']]);
    expect(bob.canonical_card_version).toBe('bob-old');
    expect(bob.data.extensions.example).toBeUndefined();
});

function presetSetup() {
    const preset = { extensions: {} };
    const settings = { extensions: {} };
    let selected = 'one';
    let revision = 0;
    const context = {
        ensurePlainObject: value => value, setPath: (obj, key, value) => { obj[key] = value; },
        saveSettings: vi.fn(async () => {}), structuredClone,
        getOpenAIPresetService: () => ({ getSelectionRevision: () => revision }),
    };
    const source = readFileSync(new URL('../app/lib/generation/presets/preset-manager.js', import.meta.url), 'utf8');
    const start = source.indexOf('    async writePresetExtensionField(');
    const end = source.indexOf('\n    }\n}', start) + 6;
    const method = runInNewContext(`({${source.slice(start, end)}}).writePresetExtensionField`, context);
    const manager = { getPresetList: () => ({ settings }), getSelectedPresetName: () => selected,
        getCompletionPresetByName: name => name === 'one' ? preset : undefined,
        savePreset: vi.fn(async () => {}) };
    return { write: options => method.call(manager, { name: 'one', path: 'regex_scripts', value: [], strict: true, expectedPreset: preset, ...options }),
        context, manager, preset, select: name => { selected = name; revision++; } };
}

test('strict preset rejects either settings or named-preset failure', async () => {
    const s = presetSetup();
    s.context.saveSettings.mockRejectedValueOnce(new Error('settings failed'));
    await expect(s.write()).rejects.toThrow('settings failed');
    expect(s.manager.savePreset).not.toHaveBeenCalled();
    s.manager.savePreset.mockRejectedValueOnce(new Error('preset failed'));
    await expect(s.write()).rejects.toThrow('preset failed');
    expect(s.context.saveSettings).toHaveBeenCalledTimes(3);
    await expect(s.write()).resolves.toBeUndefined();
});

test('strict preset saved after selection switches does not mutate selected settings', async () => {
    const s = presetSetup();
    s.select('two');
    await s.write({ value: [{ id: 'one' }] });
    expect(s.context.saveSettings).not.toHaveBeenCalled();
    expect(s.manager.savePreset).toHaveBeenCalledWith('one', s.preset, { skipUpdate: true });
});

test('preset selection change during settings save rejects before writing or touching replacement settings', async () => {
    const s = presetSetup();
    let finish;
    s.context.saveSettings.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = s.write();
    s.select('two');
    finish();
    await expect(pending).rejects.toThrow('selection changed');
    expect(s.manager.savePreset).not.toHaveBeenCalled();
});

test('preset authorization uses captured API and name after selection changes', async () => {
    const s = setup();
    const target = s.captureRegexTarget(2);
    s.select('two');
    s.context.saveSettingsStrict.mockRejectedValueOnce(new Error('offline'));
    await expect(s.authorizeRegexTarget(target)).rejects.toThrow('offline');
    expect(s.context.feature_settings.preset_allowed_regex.api ?? []).toEqual([]);
    await s.authorizeRegexTarget(target);
    expect(s.context.saveSettingsStrict).toHaveBeenCalledTimes(2);
});

// Focused unit proofs: controlled persistence, no external resources; 10s budget.
test.each([true, false])('authorization %s rolls back failure without losing unrelated authorization', async allowed => {
    const s = setup();
    s.context.feature_settings.character_allowed_regex = allowed ? [] : ['alice.png'];
    const target = s.captureRegexTarget(1);
    let reject;
    s.context.saveSettingsStrict.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const pending = s.authorizeRegexTarget(target, allowed);
    s.context.feature_settings.character_allowed_regex.push('bob.png');
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(s.context.feature_settings.character_allowed_regex.includes('alice.png')).toBe(!allowed);
    expect(s.context.feature_settings.character_allowed_regex).toContain('bob.png');
});

test('older authorization failure does not undo newer authorization for the same target', async () => {
    const s = setup();
    const target = s.captureRegexTarget(1);
    let reject;
    s.context.saveSettingsStrict.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const pending = s.authorizeRegexTarget(target);
    await s.authorizeRegexTarget(target);
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(s.context.feature_settings.character_allowed_regex).toContain('alice.png');
});

test.each([1, 2].flatMap(type => [false, true].flatMap(initial => [false, true].map(newerFirst => ({ type, initial, newerFirst })))))(
    'two failed authorization changes restore confirmed state: %j', async ({ type, initial, newerFirst }) => {
        const s = setup();
        const id = type === 1 ? 'alice.png' : 'one';
        const list = initial ? [id, 'unrelated'] : ['unrelated'];
        if (type === 1) s.context.feature_settings.character_allowed_regex = list;
        else s.context.feature_settings.preset_allowed_regex = { api: list };
        const target = s.captureRegexTarget(type);
        const rejects = [];
        s.context.saveSettingsStrict.mockImplementation(() => new Promise((_, reject) => rejects.push(reject)));
        const older = s.authorizeRegexTarget(target, !initial).catch(error => error.message);
        const newer = s.authorizeRegexTarget(target, initial).catch(error => error.message);
        list.push('added while saving');
        const first = newerFirst ? 1 : 0;
        rejects[first](new Error('offline'));
        await (newerFirst ? newer : older);
        rejects[1 - first](new Error('offline'));
        expect(await Promise.all([older, newer])).toEqual(['offline', 'offline']);
        expect(list.includes(id)).toBe(initial);
        expect(list).toEqual(expect.arrayContaining(['unrelated', 'added while saving']));
    });

test.each([false, true].flatMap(newerFirst => [false, true].map(olderFails => ({ newerFirst, olderFails }))))(
    'overlapping authorization failure preserves the successful change: %j', async ({ newerFirst, olderFails }) => {
        const s = setup();
        const target = s.captureRegexTarget(1);
        const saves = [];
        s.context.saveSettingsStrict.mockImplementation(() => new Promise((resolve, reject) => saves.push({ resolve, reject })));
        const pending = [s.authorizeRegexTarget(target, true), s.authorizeRegexTarget(target, false)]
            .map(save => save.catch(error => error.message));
        for (const index of newerFirst ? [1, 0] : [0, 1]) {
            if ((index === 0) === olderFails) saves[index].reject(new Error('offline'));
            else saves[index].resolve();
            await pending[index];
        }
        expect(s.context.feature_settings.character_allowed_regex.includes('alice.png')).toBe(!olderFails);
    });

test.each([true, false])('preset authorization %s rolls back only the captured name after selection changes', async allowed => {
    const s = setup();
    s.context.feature_settings.preset_allowed_regex = { api: allowed ? ['other'] : ['one', 'other'] };
    const target = s.captureRegexTarget(2);
    let reject;
    s.context.saveSettingsStrict.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const pending = s.authorizeRegexTarget(target, allowed);
    s.select('two');
    s.context.feature_settings.preset_allowed_regex.api.push('two');
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(s.context.feature_settings.preset_allowed_regex.api.includes('one')).toBe(!allowed);
    expect(s.context.feature_settings.preset_allowed_regex.api).toEqual(expect.arrayContaining(['other', 'two']));
});

test('toolbar propagates strict authorization errors and does not undo a committed authorization on refresh failure', async () => {
    const s = setup();
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/regex/index.ts', import.meta.url), 'utf8'));
    const start = source.indexOf('const regexToolbar = {') + 'const regexToolbar = '.length;
    const end = source.indexOf('\n};', start) + 2;
    const reloadCurrentChat = vi.fn(async () => { throw new Error('refresh failed'); });
    const context = { ...s.context, captureRegexTarget: s.captureRegexTarget, authorizeRegexTarget: s.authorizeRegexTarget,
        reloadCurrentChat, t: text => text[0] };
    const toolbar = runInNewContext(`(${source.slice(start, end)})`, context);
    s.context.saveSettingsStrict.mockRejectedValueOnce(new Error('offline'));
    await expect(toolbar.setScopedAllowed(true)).rejects.toThrow('offline');
    expect(s.context.feature_settings.character_allowed_regex).toEqual([]);
    expect(context.reloadCurrentChat).not.toHaveBeenCalled();
    await expect(toolbar.setScopedAllowed(true)).rejects.toThrow('refresh failed');
    expect(s.context.feature_settings.character_allowed_regex).toEqual(['alice.png']);
});

function presetControllerSetup() {
    const s = setup();
    s.context.feature_settings.regex = [{ id: 'a', disabled: false }, { id: 'b', disabled: true }];
    s.context.feature_settings.regex_presets = [{ id: 'p', name: 'P', isSelected: true, global: [{ id: 'b' }, { id: 'a' }], scoped: [], preset: [] }];
    const source = stripTypeScriptTypes(readFileSync(new URL('../app/lib/regex/regex-preset-controller.ts', import.meta.url), 'utf8'));
    const create = runInNewContext(`(${source.slice(source.indexOf('export function')).replace('export ', '')})`, { t: x => x[0] });
    const controller = create({ getScriptsByType: type => type === 0 ? s.context.feature_settings.regex : [],
        getScriptsForTarget: s.getScriptsForTarget, captureTarget: type => type === 0 ? s.captureRegexTarget(type) : null,
        saveScriptsByType: s.saveScriptsByType, featureSettings: s.context.feature_settings,
        saveSettings: vi.fn(), afterChange: vi.fn(), confirmUnsaved: vi.fn(), confirmDelete: vi.fn(),
        promptName: vi.fn(), notify: { error: vi.fn(), success: vi.fn() }, uuid: vi.fn(), SCRIPT_TYPES: { GLOBAL: 0, SCOPED: 1, PRESET: 2 } });
    return { ...s, controller };
}

test('preset apply failure preserves rule enablement and order', async () => {
    const s = presetControllerSetup();
    s.context.saveSettingsStrict.mockRejectedValueOnce(new Error('offline'));
    await expect(s.controller.apply()).rejects.toThrow('offline');
    expect(s.context.feature_settings.regex).toEqual([{ id: 'a', disabled: false }, { id: 'b', disabled: true }]);
});

test('preset apply late failure leaves newer rule edits intact', async () => {
    const s = presetControllerSetup();
    let reject;
    s.context.saveSettingsStrict.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const pending = s.controller.apply();
    s.context.feature_settings.regex = [{ id: 'later', disabled: false }];
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(s.context.feature_settings.regex).toEqual([{ id: 'later', disabled: false }]);
});

function debugOrderSetup() {
    const s = setup();
    s.context.feature_settings.regex = [{ id: 'a' }, { id: 'b' }];
    const context = { ...s.context, DEBUG_GROUP_ORDER: [{ key: 'global', type: 0 }, { key: 'scoped', type: 1 }, { key: 'preset', type: 2 }],
        captureRegexTarget: s.captureRegexTarget, getScriptsForTarget: s.getScriptsForTarget,
        getScriptsByType: type => type === 0 ? s.context.feature_settings.regex : [], translate: text => text,
        saveScriptsByType: s.saveScriptsByType, regexListBridge: { refresh: vi.fn() } };
    const save = extract('app/lib/regex/index.ts', 'async function saveDebugOrder(', '\n/**', context);
    const getGroups = extract('app/lib/regex/index.ts', 'function getDebugGroups()', '\n/**', context);
    return { ...s, save, getGroups };
}

test('debugger order failure restores the old global order', async () => {
    const s = debugOrderSetup();
    s.context.saveSettingsStrict.mockRejectedValueOnce(new Error('offline'));
    await expect(s.save('global', ['b', 'a'])).rejects.toThrow('offline');
    expect(s.context.feature_settings.regex.map(rule => rule.id)).toEqual(['a', 'b']);
});

test('debugger late failure preserves a newer global edit', async () => {
    const s = debugOrderSetup();
    let reject;
    s.context.saveSettingsStrict.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const pending = s.save('global', ['b', 'a']);
    s.context.feature_settings.regex = [{ id: 'later' }];
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(s.context.feature_settings.regex.map(rule => rule.id)).toEqual(['later']);
});

test('debugger snapshot saves the captured character after selection changes, even with matching rule ids', async () => {
    const s = debugOrderSetup();
    s.alice.data.extensions.regex_scripts = [{ id: 'a' }, { id: 'b' }];
    s.bob.data.extensions.regex_scripts = [{ id: 'a' }, { id: 'b' }];
    const snapshot = s.getGroups().find(group => group.key === 'scoped').snapshot;
    s.context.this_chid = 1;
    await expect(s.save('scoped', ['b', 'a'], snapshot)).resolves.toBe('saved');
    expect(s.context.writeExtensionField).toHaveBeenCalledWith(0, 'regex_scripts', [{ id: 'b' }, { id: 'a' }], { strict: true });
    expect(s.bob.data.extensions.regex_scripts.map(rule => rule.id)).toEqual(['a', 'b']);
});

// Unit/integration: real preset service, regex manager/engine and list bridge with
// in-memory persistence ports. No shared data or temp files; budget 10 seconds.
async function integratedPresetSetup() {
    const source = readFileSync(new URL('../app/lib/preset-service.ts', import.meta.url), 'utf8');
    const { createPresetService } = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString('base64')}`);
    const settings = { preset_settings_openai: 'A', extensions: { regex_scripts: [] } };
    const presets = [{ extensions: { regex_scripts: [] } }, { extensions: { regex_scripts: [] } }];
    const names = { A: 0, B: 1 };
    const port = { read: () => ({ settings, presets, names }), fields: { extensions: 'extensions' },
        persist: vi.fn(async name => name), remove: vi.fn(async () => {}), emit: vi.fn(async () => {}),
        changed: () => {}, normalize: x => x, afterApply: () => {} };
    const service = createPresetService(port);
    const context = { ensurePlainObject: x => x, setPath: (o, k, v) => { o[k] = v; }, getPath: (o, k) => o[k],
        saveSettings: vi.fn(async () => {}), getOpenAIPresetService: () => service, structuredClone };
    const sourceManager = readFileSync(new URL('../app/lib/generation/presets/preset-manager.js', import.meta.url), 'utf8');
    const start = sourceManager.indexOf('    async writePresetExtensionField(');
    const end = sourceManager.indexOf('\n    }\n}', start) + 6;
    const write = runInNewContext(`({${sourceManager.slice(start, end)}}).writePresetExtensionField`, context);
    const manager = { apiId: 'openai', getPresetList: () => ({ settings }), getSelectedPresetName: service.getSelectedPresetName,
        getCompletionPresetByName: name => presets[names[name]],
        readPresetExtensionField: ({ name, path }) => (settings.preset_settings_openai === name ? settings : presets[names[name]])?.extensions?.[path],
        savePreset: (name, body, options) => service.save(name, body, options), writePresetExtensionField: options => write.call(manager, options) };
    const engineContext = { SCRIPT_TYPES: { GLOBAL: 0, SCOPED: 1, PRESET: 2 }, SCRIPT_TYPE_UNKNOWN: -1,
        DEFAULT_GET_REGEX_SCRIPTS_OPTIONS: { allowedOnly: false }, feature_settings: { regex: [{ id: 'r' }] },
        characters: [], this_chid: undefined, requestSettingsSave: vi.fn(),
        getPresetManager: () => manager, saveSettingsStrict: vi.fn(async () => {}), withStrictSettingsSaveFailureHandler, console };
    const engine = functions('app/lib/regex/engine.ts', 'export function getRegexScripts(', '\n/**\n * Check if character', engineContext);
    return { service, port, settings, presets, names, manager, context, engine, engineContext };
}

test('captured list target remains usable after ordinary service save', async () => {
    const s = await integratedPresetSetup();
    const target = s.engine.captureRegexTarget(2);
    await s.service.save('A', undefined, { select: false });
    await expect(s.engine.saveScriptsByType([{ id: 'new' }], 2, target)).resolves.toBeUndefined();
    expect(s.settings.extensions.regex_scripts).toEqual([{ id: 'new' }]);
});

test('A to B to A during strict settings write is rejected and does not overwrite A', async () => {
    const s = await integratedPresetSetup();
    const target = s.engine.captureRegexTarget(2);
    let finish;
    s.context.saveSettings.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = s.engine.saveScriptsByType([{ id: 'new' }], 2, target);
    await s.service.select('B');
    await s.service.select('A');
    finish();
    await expect(pending).rejects.toThrow('selection changed');
    expect(s.port.persist).not.toHaveBeenCalled();
    expect(s.settings.extensions.regex_scripts).toEqual([]);
    expect(s.presets[0].extensions.regex_scripts).toEqual([]);
});

test('failed destination preset save leaves no phantom copy and moving can retry', async () => {
    const s = await integratedPresetSetup();
    const bridge = createRegexListBridge({ capture: type => type === 1 ? null : s.engine.captureRegexTarget(type),
        read: s.engine.getScriptsForTarget, save: s.engine.saveScriptsByType, authorize: async () => {},
        confirm: async () => true, edit: async () => {}, exportScripts: () => {}, afterChange: async () => {} });
    bridge.refresh();
    const action = { kind: 'move', refs: [{ groupKey: 'global', id: 'r' }], toType: 2 };
    s.port.persist.mockRejectedValueOnce(new Error('offline'));
    await expect(bridge.execute(action)).rejects.toThrow('offline');
    expect(s.settings.extensions.regex_scripts).toEqual([]);
    expect(s.presets[0].extensions.regex_scripts).toEqual([]);
    expect(s.engineContext.feature_settings.regex.map(rule => rule.id)).toEqual(['r']);
    await expect(bridge.execute(action)).resolves.toBe('saved');
    expect(s.settings.extensions.regex_scripts.map(rule => rule.id)).toEqual(['r']);
    expect(s.engineContext.feature_settings.regex).toEqual([]);
});

test('unselected target becoming selected while its preset write is pending reports partial save', async () => {
    const s = await integratedPresetSetup();
    const target = s.engine.captureRegexTarget(2);
    await s.service.select('B');
    let finish;
    s.port.persist.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = s.engine.saveScriptsByType([{ id: 'new' }], 2, target);
    await s.service.select('A');
    finish('A');
    await expect(pending).rejects.toThrow('selection changed');
    expect(s.presets[0].extensions.regex_scripts).toEqual([{ id: 'new' }]);
    expect(s.settings.extensions.regex_scripts).toEqual([]);
});

test('failed preset write preserves newer settings edits rather than rolling them back', async () => {
    const s = await integratedPresetSetup();
    const target = s.engine.captureRegexTarget(2);
    let reject;
    s.port.persist.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
    const pending = s.engine.saveScriptsByType([{ id: 'new' }], 2, target);
    await tick();
    s.settings.extensions.regex_scripts = [{ id: 'later' }];
    reject(new Error('offline'));
    await expect(pending).rejects.toThrow('offline');
    expect(s.settings.extensions.regex_scripts).toEqual([{ id: 'later' }]);
    expect(s.presets[0].extensions.regex_scripts).toEqual([]);
});

// Integration proof: production list bridge, engine, settings save and character
// extension writer; only HTTP and browser boundaries are controlled. Each test
// owns its in-memory state, no shared directory or temp files; budget 10 seconds.
function integratedMoveSetup(sourceType, { noJQuery = false, missingField = false } = {}) {
    const featureSettings = { regex: sourceType === 0 ? [{ id: 'r' }] : [] };
    const settings = settingsSetup(featureSettings);
    const character = { avatar: 'alice.png', data: { extensions: { regex_scripts: sourceType === 1 ? [{ id: 'r' }] : [] } } };
    character.json_data = JSON.stringify({ data: character.data });
    let domValue = character.json_data;

    const requests = [];
    let failUrl;
    const fetch = vi.fn(async (url, request) => {
        requests.push({ url, body: JSON.parse(request.body) });
        if (url === failUrl) { failUrl = undefined; return { ok: false, status: 500, statusText: 'offline' }; }
        if (url === '/api/characters/merge-attributes') return { ok: true, json: async () => ({ canonical_card_version: 'saved-card-version' }) };
        return success(2);
    });
    settings.context.fetchWithCsrfRecovery = fetch;
    const characterContext = {
        readFeatureSettingsContext: () => ({ characters: [character], characterId: 0 }), UNSET_VALUE: '__@@UNSET@@__',
        extensionFieldWrites: new WeakMap(),
        getCharacterPatchVersion: async () => 'card-version',
        acknowledgeLegacyCharacterWrite: vi.fn(),
        setValueByPath, deleteValueByPath,
        getRequestHeaders: () => ({}), fetch, console: { error: vi.fn(), warn: vi.fn() },
        $: () => ({ val: value => value === undefined ? domValue : (domValue = value) }),
        document: { getElementById: id => !missingField && id === 'character_json_data' ? {
            get value() { return domValue; }, set value(value) { domValue = value; },
        } : null },
    };
    if (noJQuery) delete characterContext.$;
    const writeExtensionField = extract('app/lib/settings/feature-settings.ts', 'export async function writeExtensionField(', '\n/**', characterContext);
    const engineContext = { SCRIPT_TYPES: { GLOBAL: 0, SCOPED: 1, PRESET: 2 }, SCRIPT_TYPE_UNKNOWN: -1,
        DEFAULT_GET_REGEX_SCRIPTS_OPTIONS: { allowedOnly: false }, characters: [character], this_chid: 0,
        requestSettingsSave: vi.fn(),
        feature_settings: featureSettings, getPresetManager: () => null,
        saveSettingsStrict: () => settings.save(0, { strict: true }), withStrictSettingsSaveFailureHandler, writeExtensionField, console };
    const engine = functions('app/lib/regex/engine.ts', 'export function getRegexScripts(', '\n/**\n * Check if character', engineContext);
    const bridge = createRegexListBridge({ capture: engine.captureRegexTarget, read: engine.getScriptsForTarget,
        save: engine.saveScriptsByType, authorize: async () => {}, confirm: async () => true,
        edit: async () => {}, exportScripts: () => {}, afterChange: async () => {} });
    bridge.refresh();
    return { bridge, engine, character, featureSettings, requests, fetch, acknowledgeLegacyCharacterWrite: characterContext.acknowledgeLegacyCharacterWrite, getDom: () => domValue, setDom: value => { domValue = value; },
        failNext: url => { failUrl = url; } };
}

test('actual scoped regex save updates the character mirror without jQuery', async () => {
    const s = integratedMoveSetup(0, { noJQuery: true });
    await s.engine.saveScriptsByType([{ id: 'saved' }], 1, s.engine.captureRegexTarget(1));
    expect(s.requests.at(-1).url).toBe('/api/characters/merge-attributes');
    expect(JSON.parse(s.getDom()).data.extensions.regex_scripts).toEqual([{ id: 'saved' }]);
    expect(s.acknowledgeLegacyCharacterWrite).toHaveBeenCalledWith('alice.png', 'card-version', 'saved-card-version');
});

test('scoped save without jQuery tolerates a missing character JSON field', async () => {
    const s = integratedMoveSetup(0, { noJQuery: true, missingField: true });
    await s.engine.saveScriptsByType([{ id: 'saved' }], 1, s.engine.captureRegexTarget(1));
    expect(s.requests.at(-1).url).toBe('/api/characters/merge-attributes');
    expect(JSON.parse(s.character.json_data).data.extensions.regex_scripts).toEqual([{ id: 'saved' }]);
});

test('failed actual scoped regex save rolls back its current mirror without jQuery', async () => {
    const s = integratedMoveSetup(0, { noJQuery: true });
    const before = s.getDom();
    s.failNext('/api/characters/merge-attributes');
    await expect(s.engine.saveScriptsByType([{ id: 'saved' }], 1, s.engine.captureRegexTarget(1))).rejects.toThrow('offline');
    expect(s.getDom()).toBe(before);
    expect(s.character.json_data).toBe(before);
    expect(s.character.data.extensions.regex_scripts).toEqual([]);
});

test('failed scoped save without jQuery leaves a newer form draft untouched', async () => {
    const s = integratedMoveSetup(0, { noJQuery: true });
    let finish;
    s.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = s.engine.saveScriptsByType([{ id: 'saved' }], 1, s.engine.captureRegexTarget(1));
    await tick();
    s.setDom('newer draft');
    finish({ ok: false, status: 500, statusText: 'offline' });
    await expect(pending).rejects.toThrow('offline');
    expect(s.getDom()).toBe('newer draft');
});

test.each([false, true])('global destination HTTP failure then recovery allows the real move to retry (no jQuery: %s)', async noJQuery => {
    const s = integratedMoveSetup(1, { noJQuery });
    const action = { kind: 'move', refs: [{ groupKey: 'character:alice.png', id: 'r' }], toType: 0 };
    s.failNext('/api/settings/save');
    await expect(s.bridge.execute(action)).rejects.toThrow('offline');
    expect(s.character.data.extensions.regex_scripts.map(rule => rule.id)).toEqual(['r']);
    expect(s.featureSettings.regex).toEqual([]);
    await expect(s.bridge.execute(action)).resolves.toBe('saved');
    expect(s.featureSettings.regex.map(rule => rule.id)).toEqual(['r']);
    expect(s.character.data.extensions.regex_scripts).toEqual([]);
    expect(s.requests.filter(request => request.url === '/api/settings/save')).toHaveLength(2);
    expect(s.requests.at(-1).url).toBe('/api/characters/merge-attributes');
});

test.each([false, true])('character destination HTTP failure then recovery allows the real move to retry (no jQuery: %s)', async noJQuery => {
    const s = integratedMoveSetup(0, { noJQuery });
    const action = { kind: 'move', refs: [{ groupKey: 'global', id: 'r' }], toType: 1 };
    s.failNext('/api/characters/merge-attributes');
    await expect(s.bridge.execute(action)).rejects.toThrow('offline');
    expect(s.featureSettings.regex.map(rule => rule.id)).toEqual(['r']);
    expect(s.character.data.extensions.regex_scripts).toEqual([]);
    expect(JSON.parse(s.character.json_data).data.extensions.regex_scripts).toEqual([]);
    expect(JSON.parse(s.getDom()).data.extensions.regex_scripts).toEqual([]);
    await expect(s.bridge.execute(action)).resolves.toBe('saved');
    expect(s.character.data.extensions.regex_scripts.map(rule => rule.id)).toEqual(['r']);
    expect(JSON.parse(s.character.json_data).data.extensions.regex_scripts.map(rule => rule.id)).toEqual(['r']);
    expect(JSON.parse(s.getDom()).data.extensions.regex_scripts.map(rule => rule.id)).toEqual(['r']);
    expect(s.featureSettings.regex).toEqual([]);
    expect(s.requests.filter(request => request.url === '/api/characters/merge-attributes')).toHaveLength(2);
    expect(s.requests.at(-1).url).toBe('/api/settings/save');
});

test.each([0, 1])('failed destination type %i leaves concurrent in-place edits intact', async destination => {
    const source = destination === 0 ? 1 : 0;
    const s = integratedMoveSetup(source);
    const action = { kind: 'move', refs: [{ groupKey: source === 0 ? 'global' : 'character:alice.png', id: 'r' }], toType: destination };
    let finish;
    s.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const pending = s.bridge.execute(action);
    await tick();
    const live = destination === 0 ? s.featureSettings.regex : s.character.data.extensions.regex_scripts;
    live.push({ id: 'concurrent' });
    if (destination === 1) {
        const newer = JSON.parse(s.character.json_data);
        newer.data.extensions.regex_scripts.push({ id: 'concurrent' });
        s.character.json_data = JSON.stringify(newer);
    }
    finish({ ok: false, status: 500, statusText: 'offline' });
    await expect(pending).rejects.toThrow('offline');
    expect(live.map(rule => rule.id)).toEqual(['r', 'concurrent']);
    expect(destination === 0 ? s.featureSettings.regex : s.character.data.extensions.regex_scripts).toBe(live);
    if (destination === 1) expect(JSON.parse(s.character.json_data).data.extensions.regex_scripts.map(rule => rule.id)).toEqual(['r', 'concurrent']);
});

test.each([0, 1])('older failed strict write cannot undo a newer successful write of the same type %i array', async type => {
    const s = integratedMoveSetup(type === 0 ? 1 : 0);
    const target = s.engine.captureRegexTarget(type);
    const scripts = [{ id: 'newer' }];
    let finish;
    s.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const first = s.engine.saveScriptsByType(scripts, type, target);
    await tick();
    const second = s.engine.saveScriptsByType(scripts, type, target);
    if (type === 1) await second; // Character writes have a separate persistence owner.
    finish({ ok: false, status: 500, statusText: 'offline' });
    await expect(first).rejects.toThrow('offline');
    if (type === 0) await second;
    expect(type === 0 ? s.featureSettings.regex : s.character.data.extensions.regex_scripts).toBe(scripts);
    if (type === 1) expect(JSON.parse(s.character.json_data).data.extensions.regex_scripts).toEqual([{ id: 'newer' }]);
});

test('character rollback preserves unrelated concurrent JSON and form changes', async () => {
    const s = integratedMoveSetup(0);
    let finish;
    s.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const action = { kind: 'move', refs: [{ groupKey: 'global', id: 'r' }], toType: 1 };
    const pending = s.bridge.execute(action);
    await tick();
    const newer = JSON.parse(s.character.json_data);
    newer.data.extensions.world = 'new book';
    s.character.json_data = JSON.stringify(newer);
    s.setDom(s.character.json_data);
    finish({ ok: false, status: 500, statusText: 'offline' });
    await expect(pending).rejects.toThrow('offline');
    const json = JSON.parse(s.character.json_data);
    expect(json.data.extensions).toEqual({ regex_scripts: [], world: 'new book' });
    expect(JSON.parse(s.getDom())).toEqual(json);
});
