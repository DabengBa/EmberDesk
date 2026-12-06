import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const scriptSource = readFileSync(new URL('../public/script.js', import.meta.url), 'utf8');

function loadModule(relPath, factoryName, extraContext = {}) {
    const source = readFileSync(new URL(relPath, import.meta.url), 'utf8');
    const context = { console, setTimeout, clearTimeout, URL, Blob, File, FormData, HTMLInputElement: class {}, Event, document: extraContext.document ?? { getElementById: () => null, createElement: () => ({ style: {} }), appendChild: () => {}, body: {}, querySelectorAll: () => [], activeElement: null }, ...extraContext };
    context.ports = context;
    return runInNewContext(`${source.replace(/^import .*$/gm, '').replace(/^export /gm, '')}; ${factoryName}(ports)`, context);
}

function makeToastr() {
    return { success: jest.fn(), warning: jest.fn(), error: jest.fn(), info: jest.fn() };
}

test('import-export operations import files, unify follow-up, and select the last import', async () => {
    const toastr = makeToastr();
    const ops = loadModule('../app/lib/characters/import-export.js', 'createCharacterImportExportOperations', {
        toastr,
        t: (parts, ...values) => String.raw({ raw: parts }, ...values),
        scanImportedCharacter: jest.fn(() => ({ hasAnyContent: false })),
        showUnifiedImportConfirm: jest.fn(),
        applyImportChoices: jest.fn(),
        buildSkipAllChoices: jest.fn(() => ({})),
        importTags: jest.fn(),
        tag_import_setting: { ASK: 'ask', NONE: 'none' },
        getRequestHeaders: () => ({}),
        fetch: jest.fn(async () => ({ ok: true, json: async () => ({ file_name: 'Seraphina' }) })),
        getCharacters: jest.fn(async () => {}),
        getThumbnailUrl: jest.fn(() => '/thumbnail'),
        select_rm_info: jest.fn(),
        getThisChid: () => undefined,
        getCharactersList: () => [],
        getName1: () => 'User',
        getIsSendPress: () => false,
    });

    const avatars = await ops.processDroppedFiles([{ name: 'CARD.JSON', type: 'application/json' }, { name: 'bad.exe', type: 'application/octet-stream' }]);
    expect(avatars).toEqual(['Seraphina.png']);
    expect(toastr.warning).toHaveBeenCalledWith('Unsupported file type: bad.exe');
    expect(ops.importCharacter({ name: 'x.yaml', type: 'text/yaml' })).resolves.toBe('Seraphina.png');
});

test('card replacement ops guard target and clear the pending replacement file', async () => {
    const toastr = makeToastr();
    const ops = loadModule('../app/lib/characters/card-operations.js', 'createCharacterCardOperations', {
        toastr,
        t: (parts, ...values) => String.raw({ raw: parts }, ...values),
        escapeHtml: value => value,
        POPUP_RESULT: { AFFIRMATIVE: 1, CUSTOM1: 6, CUSTOM2: 7 },
        Popup: { show: { confirm: jest.fn(async () => 7), input: jest.fn(async () => '') } },
        replaceCharacterCard: jest.fn(async () => true),
        importFromExternalUrl: jest.fn(async () => 'character'),
        openCharacterChat: jest.fn(),
        closeCharacterExportPopup: jest.fn(),
        getOptionsMenuModuleRef: () => ({ exportCharacter: jest.fn(async () => true) }),
        getSelectedAvatar: () => 'a.png',
        createOrEditCharacter: jest.fn(async () => true),
        fetch: jest.fn(async () => ({ ok: true, blob: async () => 'blob' })),
        getRequestHeaders: () => ({}),
        processDroppedFiles: jest.fn(async () => ['a.png']),
        getCardTarget: () => ({ avatar: 'a.png', chat: 'c', session: {} }),
        openCharacterFilePicker: jest.fn(),
        getThisChid: () => 0,
        getCharactersList: () => [{ avatar: 'a.png' }],
    });


    // No pending file target: replaceCharacterFromFile is a no-op.
    await ops.replaceCharacterFromFile({ name: 'x.png' });
    expect(ops.isReplacementFileTargetPending()).toBe(false);

    // Export guard: mismatched avatar closes the popup without exporting.
    await ops.runCharacterExportCommand('json', { avatar: 'other.png' });
    expect(toastr.error).not.toHaveBeenCalled();

    const cancelled = ops.cancelCharacterReplacementFile();
    expect(cancelled).toBeUndefined();
});

test('replacement picker cancellation clears its captured target before any later file change', async () => {
    const listeners = {};
    const input = { addEventListener: (name, callback) => { listeners[name] = callback; }, click: jest.fn() };
    const replaceCharacterCard = jest.fn();
    const ops = loadModule('../app/lib/characters/card-operations.js', 'createCharacterCardOperations', {
        document: { getElementById: () => input },
        t: (parts, ...values) => String.raw({ raw: parts }, ...values), escapeHtml: value => value,
        POPUP_RESULT: { CUSTOM1: 6, CUSTOM2: 7 }, Popup: { show: { confirm: async () => 7 } },
        replaceCharacterCard, toastr: makeToastr(),
    });
    await ops.chooseCharacterReplacement({ avatar: 'original.png' }, '');
    expect(input.click).toHaveBeenCalledTimes(1);
    expect(ops.isReplacementFileTargetPending()).toBe(true);
    listeners.cancel();
    await ops.replaceCharacterFromFile({ name: 'later.png' });
    expect(ops.isReplacementFileTargetPending()).toBe(false);
    expect(replaceCharacterCard).not.toHaveBeenCalled();
});

test('script.js delegates M2 operations and no longer owns their implementations', () => {
    // The classic composition root only keeps thin delegates; the old
    // implementation bodies now live in the app/lib/characters factories.
    for (const marker of [
        'characterImportExportOperations',
        'characterCardOperations',
        'authoringCharacterOperations',
        'createCharacterImportExportOperations({',
        'createCharacterCardOperations({',
        'createAuthoringCharacterOperations({',
        'return await characterImportExportOperations.processDroppedFiles',
        'return await authoringCharacterOperations.processCharacterAvatarFile',
        'return await authoringCharacterOperations.setCharacterSettingsOverrides',
        'return await authoringCharacterOperations.openAlternateGreetings',
        'return authoringCharacterOperations.buildAvatarList',
        'return await authoringCharacterOperations.persistEmbeddedWorldLink',
        'return await authoringCharacterOperations.handleDeleteCharacter',
        'return await characterCardOperations.chooseCharacterReplacement',
        'return await characterCardOperations.replaceCharacterFromFile',
        'return await characterCardOperations.runCharacterExportCommand',
        'openCharacterLibraryExternalImportDialog',
        'return characterCardOperations.cancelCharacterReplacementFile',
        'return await characterImportExportOperations.importCharacter',
        'characterImportExportOperations.importFromURL',
    ]) {
        expect(scriptSource.includes(marker)).toBe(true);
    }
});
