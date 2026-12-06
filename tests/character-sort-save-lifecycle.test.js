import { test, expect, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createSortSaveGuard } from '../public/scripts/character-sort-save-guard.js';
import { createRuntimeSettingsConflictGuard } from '../public/scripts/react-runtime-provider.js';
import { createRuntimeSettingsPersistence } from '../app/lib/settings/runtime-settings-persistence.js';
import { createBackgroundSettingsController, createWorkspaceSettingsOwner } from '/react/login/workspace/settings.js';

function setup() {
    const source = readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');
    const start = source.indexOf('export async function saveSettings(loopCounter = 0)');
    const end = source.indexOf('\n}', start) + 2;
    const listeners = new Set();
    const guard = createSortSaveGuard({ addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) });
    const requests = [];
    const power_user = { sort_field: 'name', sort_order: 'asc', sort_rule: 'string' };
    const context = {
        createBackgroundSettingsController,
        settingsOwner: createWorkspaceSettingsOwner(),
        settingsReady: true, generationCaller: { TempResponseLength: { isCustomized: () => false } }, currentVersion: '1',
        deferredStartup: { version: () => '1', ensureVersion: async () => {} }, settings: {},
        resolvePersistedCurrentVersion: () => '1', accountStorage: { getState: () => ({}) },
        active_character: null, amount_gen: 1, max_context: 1, main_api: 'x', getWorldInfoSettings: () => ({}),
        power_user, feature_settings: {}, tags: [], tag_map: {}, oai_settings: {}, background_settings: {}, settingsDocumentRevision: 1,
        beginSettingsSaveSnapshot: revision => guard.begin(revision), finishSettingsSaveSnapshot: jest.fn((s, r) => guard.finish(s, r)),
        compressRequest: async request => request, getRequestHeaders: () => ({}),
        withWorkspaceTabHeader: headers => headers,
        fetchWithCsrfRecovery: (_, request) => new Promise(resolve => requests.push({ request, resolve })),
        requestSettings: async () => ({ ok: true, json: async () => ({ settings_revision: 4, settings: { power_user: { ...power_user, sort_order: 'custom' } } }) }),
        resolveStartupSettingsPlan: ({ data }) => data,
        eventSource: { emit: async () => {} }, event_types: { SETTINGS_UPDATED: 'updated' },
        toastr: { error: jest.fn(), warning: jest.fn() }, t: strings => strings[0], console: { error: jest.fn(), warn: jest.fn() },
        runtimeSettingsConflict: createRuntimeSettingsConflictGuard(), window: { dispatchEvent: jest.fn() }, Event: class Event {},
    };
    const helperStart = source.indexOf('const runtimeSettingsPersistence = createRuntimeSettingsPersistence({');
    const controllerStart = source.indexOf('const backgroundSettingsController = createBackgroundSettingsController(document);');
    expect(controllerStart).toBeGreaterThan(-1);
    context.createRuntimeSettingsPersistence = createRuntimeSettingsPersistence;
    context.document = { getElementById: () => null };
    const { saveSettings, buildRuntimeSettingsPayload } = runInNewContext(
        `(() => { ${source.slice(controllerStart, source.indexOf('\n', controllerStart) + 1)}${source.slice(helperStart, end).replace('export async function', 'async function')};
            const { settings_revision, ...initial } = buildRuntimeSettingsPayload();
            runtimeSettingsPersistence.initialize(initial, settings_revision);
            return { saveSettings, buildRuntimeSettingsPayload }; })()`, context,
    );
    context.buildRuntimeSettingsPayload = buildRuntimeSettingsPayload;
    const changeSort = (order = 'desc') => { power_user.sort_order = order; guard.changed(); };
    return { saveSettings, guard, listeners, requests, power_user, context, changeSort };
}

test('real saveSettings serializes sort snapshots and retains the guard through failure', async () => {
    const { saveSettings, listeners, requests, context, changeSort } = setup();
    changeSort('desc');
    const old = saveSettings();
    await new Promise(setImmediate);
    changeSort('asc');
    const current = saveSettings();
    await new Promise(setImmediate);
    expect(JSON.parse(requests[0].request.body).power_user.sort_order).toBe('desc');
    expect(requests).toHaveLength(1);
    requests[0].resolve({ ok: true, json: async () => ({ result: 'ok', settings_revision: 2 }) });
    await old;
    await new Promise(setImmediate);
    expect(listeners.size).toBe(1);
    expect(JSON.parse(requests[1].request.body).power_user.sort_order).toBe('asc');
    expect(JSON.parse(requests[1].request.body).settings_revision).toBe(2);
    requests[1].resolve({ ok: true, json: async () => ({ result: 'ok', settings_revision: 3 }) });
    await current;
    expect(listeners.size).toBe(0);
    changeSort();
    const failed = saveSettings();
    await new Promise(setImmediate);
    requests[2].resolve({ ok: false, status: 500, statusText: 'error' });
    await failed;
    expect(listeners.size).toBe(1);
    expect(context.toastr.error).toHaveBeenCalled();
    const retry = saveSettings();
    await new Promise(setImmediate);
    requests[3].resolve({ ok: false, status: 409, json: async () => ({ settings_revision: 4 }) });
    await retry;
    expect(requests).toHaveLength(4);
    expect(listeners.size).toBe(1);
    expect(context.toastr.warning).toHaveBeenCalled();
});

test.each([{}, { result: 'ok' }, { result: 'ok', settings_revision: null }, { settings_revision: 2 }])('unconfirmed HTTP 200 %j retains the sort warning', async response => {
    const { saveSettings, changeSort, listeners, requests } = setup();
    changeSort();
    const save = saveSettings();
    await new Promise(setImmediate);
    requests[0].resolve({ ok: true, json: async () => response });
    await save;
    expect(listeners.size).toBe(1);
});

test('confirmed save releases the warning while SETTINGS_UPDATED is still pending', async () => {
    const { saveSettings, guard, changeSort, listeners, requests, context } = setup();
    let finishEvent;
    context.eventSource.emit = jest.fn(() => new Promise(resolve => { finishEvent = resolve; }));
    const finishSnapshot = context.finishSettingsSaveSnapshot;
    changeSort();
    const save = saveSettings();
    await new Promise(setImmediate);
    requests[0].resolve({ ok: true, json: async () => ({ result: 'ok', settings_revision: 2 }) });
    await new Promise(setImmediate);
    expect(context.eventSource.emit).toHaveBeenCalled();
    expect(listeners.size).toBe(0);
    expect(finishSnapshot).toHaveBeenCalledTimes(1);
    guard.changed();
    finishEvent();
    await save;
    expect(finishSnapshot).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(1);
});

test('a rejected SETTINGS_UPDATED callback does not undo a confirmed save or finish twice', async () => {
    const { saveSettings, changeSort, listeners, requests, context } = setup();
    context.eventSource.emit = jest.fn(async () => { throw new Error('listener failed'); });
    const finishSnapshot = context.finishSettingsSaveSnapshot;
    changeSort();
    const save = saveSettings();
    await new Promise(setImmediate);
    requests[0].resolve({ ok: true, json: async () => ({ result: 'ok', settings_revision: 2 }) });
    await save;
    expect(listeners.size).toBe(0);
    expect(finishSnapshot).toHaveBeenCalledTimes(1);
});
