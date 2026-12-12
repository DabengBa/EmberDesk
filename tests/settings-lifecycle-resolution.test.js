import { expect, jest, test } from '@jest/globals';
import { createWorkspaceSettingsLifecycle } from '../app/lib/settings/lifecycle.ts';

function lifecycleFixture() {
    const calls = [];
    const record = name => (...values) => { calls.push([name, ...values]); return values[0]; };
    const document = {
        oai_settings: { openai_model: 'old-model' },
        power_user: { tokenizer: 'old-tokenizer' },
        feature_settings: {},
        accountStorage: { getState: () => ({ account: 'old' }), replaceState: record('accountStorage.replaceState') },
        world_info_settings: { entries: [] },
        background: { name: 'bg', url: 'old.png', fitting: 'cover' },
        tags: ['old'],
        tag_map: { old: ['old'] },
        amount_gen: 80,
        max_context: 2048,
    };
    const ports = {
        owner: { getMainApi: () => undefined, setMainApi: record('setMainApi'), getOnlineStatus: () => 'no_connection', setOnlineStatus: record('setOnlineStatus'), replaceStatusCheck: record('replaceStatusCheck'), setSettings: () => {}, setSettingsReady: () => {} },
        conflict: { observeRevision: () => {}, getRevision: () => 1, hasConflict: () => false, runWrite: async write => write() },
        getPersistence: () => ({ initialize: () => {}, buildRuntimeSettingsPayload: () => ({}), saveSettings: async () => {}, syncRemoteCanonical: () => {} }),
        fetchSettings: async () => ({ ok: true, json: async () => ({}) }),
        resolveStartupSettingsPlan: ({ data }) => data,
        document: { getElementById: () => null },
        debounce: fn => fn,
        saveEditTimeout: 0,

        afterStartupSettings: async () => {},
        emitSettingsLoaded: () => {},
        setOnlineStatus: record('setOnlineStatus'),
        validateDisabledSamplers: record('validateDisabledSamplers'),
        setupChatCompletionPromptManager: record('setupChatCompletionPromptManager'),
        forceCharacterEditorTokenize: record('forceCharacterEditorTokenize'),
        resolution: {
            getOaiSettings: () => document.oai_settings,
            getPowerUser: () => document.power_user,
            getFeatureSettings: () => document.feature_settings,
            getAccountStorageState: () => ({ account: 'old' }),
            getWorldInfoSettings: () => document.world_info_settings,
            getBackgroundSettings: () => structuredClone(document.background),
            getTags: () => document.tags,
            getTagMap: () => structuredClone(document.tag_map),
            getAmountGen: () => document.amount_gen,
            getMaxContext: () => document.max_context,
            replaceAccountStorage: record('accountStorage.replaceState'),
            loadTagsSettings: record('loadTagsSettings'),
            loadBackgroundSettings: record('loadBackgroundSettings'),
            setSelectedWorldInfo: record('setSelectedWorldInfo'),
            setWorldInfoSettings: record('setWorldInfoSettings'),
            applyPowerUserSettings: record('applyPowerUserSettings'),
            refreshOpenAIPresetService: record('refreshOpenAIPresetService'),
            forceCharacterEditorTokenize: record('forceCharacterEditorTokenize'),
            emit: record('emit'),
            setGenerationParamsFromPreset: record('setGenerationParamsFromPreset'),
            chatCompletionModelChangedEvent: 'chatcompletion_model_changed',
            worldNames: ['world'],
        },
    };
    return { calls, document, ports };
}

test('generation flush cancels the actual pending lifecycle debounce and strictly saves once', async () => {
    const { ports } = lifecycleFixture();
    const pending = jest.fn();
    const cancel = jest.fn();
    const save = jest.fn(async () => 'saved');
    ports.debounce = () => pending;
    ports.cancelDebounce = cancel;
    ports.getPersistence = () => ({ saveSettings: save });
    const lifecycle = createWorkspaceSettingsLifecycle(ports);
    await expect(lifecycle.flushSettings()).resolves.toBe('saved');
    expect(cancel).toHaveBeenCalledWith(pending);
    expect(pending).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(0, { strict: true });
});

test('lifecycle owns runtime resolution side effects in the exact legacy order', () => {
    const { calls, document, ports } = lifecycleFixture();
    const lifecycle = createWorkspaceSettingsLifecycle(ports);
    expect(typeof lifecycle.applyResolvedRuntimeSettings).toBe('function');
    lifecycle.applyResolvedRuntimeSettings([
        { path: ['accountStorage'], value: { account: 'new' } },
        { path: ['tags'], value: ['new'] },
        { path: ['background'], value: { name: 'bg', url: 'new.png', fitting: 'contain' } },
        { path: ['world_info_settings'], value: { entries: ['new'] } },
        { path: ['amount_gen'], value: 120 },
        { path: ['power_user', 'tokenizer'], value: 'new-tokenizer' },
        { path: ['oai_settings', 'openai_model'], value: 'new-model' },
    ]);
    expect(calls).toEqual([
        ['accountStorage.replaceState', { account: 'new' }],
        ['loadTagsSettings', expect.objectContaining({ tags: ['new'] })],
        ['loadBackgroundSettings', expect.objectContaining({ background: expect.objectContaining({ url: 'new.png' }) })],
        ['setSelectedWorldInfo', []],
        ['setWorldInfoSettings', { entries: ['new'] }, { world_names: ['world'] }],
        ['setGenerationParamsFromPreset', { genamt: 120, max_length: 2048 }],
        ['applyPowerUserSettings'],
        ['emit', 'chatcompletion_model_changed', 'new-model'],
        ['forceCharacterEditorTokenize'],
        ['refreshOpenAIPresetService'],
    ]);
    expect(document.power_user.tokenizer).toBe('new-tokenizer');
});

test('lifecycle sequences startup effects with live values and legacy fallbacks', async () => {
    const { calls, ports } = lifecycleFixture();
    const record = name => (...args) => { calls.push([name, ...args]); };
    const names = ['initAccountStorage', 'setUserControls', 'dispatchRecoveryDraftsChanged', 'setRequestCompressionConfig', 'emitBefore', 'setAmountGen', 'setMaxContext', 'loadOpenAISettings', 'loadPowerUserSettings', 'applyPowerUserSettings', 'loadTagsSettings', 'loadBackgroundSettings', 'emitAfter', 'setGenerationParamsFromPreset', 'setMainApi', 'changeMainAPI', 'setActiveCharacter', 'setWorldInfoSettings', 'setSelectedButton', 'initMacros', 'assignFeatureSettings'];
    ports.startup = Object.fromEntries(names.map(name => [name, record(name)]));
    Object.assign(ports.startup, { getAmountGen: () => 123, getMaxContext: () => 456, readTabActiveCharacter: () => '', getTagKeyForEntity: value => value });
    const settings = { accountStorage: { x: 1 }, amount_gen: 12, max_context: '345', main_api: 'poe', active_character: 'saved', selected_button: 7, extension_settings: { a: true } };
    const data = { enable_accounts: true, request_compression: true };
    await createWorkspaceSettingsLifecycle(ports).applyStartupSettingsSideEffects(settings, data);
    expect(calls).toEqual([
        ['initAccountStorage', settings.accountStorage], ['setUserControls', true], ['dispatchRecoveryDraftsChanged'], ['setRequestCompressionConfig', true],
        ['emitBefore', settings], ['setAmountGen', 12], ['setMaxContext', 345], ['loadOpenAISettings', data, settings],
        ['loadPowerUserSettings', settings], ['applyPowerUserSettings'], ['loadTagsSettings', settings], ['loadBackgroundSettings', settings], ['emitAfter', settings],
        ['setGenerationParamsFromPreset', { max_length: 456, genamt: 123 }], ['setMainApi', 'openai'], ['changeMainAPI', 'openai'],
        ['setActiveCharacter', null], ['setWorldInfoSettings', settings, data], ['setSelectedButton', 7], ['initMacros'], ['assignFeatureSettings', { a: true }],
    ]);
});

test('startup failure stops later effects and readiness', async () => {
    const { calls, ports } = lifecycleFixture();
    const error = new Error('controls failed');
    ports.owner.setSettings = () => calls.push('settings');
    ports.owner.setSettingsReady = () => calls.push('ready');
    ports.startup = { initAccountStorage: () => calls.push('init'), setUserControls: async () => { throw error; } };
    ports.afterStartupSettings = () => calls.push('after');
    await expect(createWorkspaceSettingsLifecycle(ports).applyStartupSettingsCore({ hasSettings: true, settings: {} })).rejects.toBe(error);
    expect(calls).toEqual(['settings', 'init']);
});

test('getSettings owns fetch, apply, and stage measurement with live ports', async () => {
    const { ports } = lifecycleFixture();
    const stages = [];
    const loaded = { settings: { active_character: 'saved' } };
    const applied = loaded;
    const measure = async (name, action) => {
        stages.push(`start:${name}`);
        const result = await action();
        stages.push(`end:${name}`);
        return result;
    };
    const fetch = jest.fn(async () => ({ ok: true, json: async () => loaded }));
    const applyCore = jest.fn(async () => applied);
    ports.fetchSettings = fetch;
    ports.measureStartupStage = measure;
    const lifecycle = createWorkspaceSettingsLifecycle(ports);

    await expect(lifecycle.getSettings()).resolves.toBe(applied);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(stages).toEqual([
        'start:getSettings.fetch', 'end:getSettings.fetch',
        'start:getSettings.applyCore', 'end:getSettings.applyCore',
    ]);
});
