import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';



function loadNamedFunctions(relPath, names, extraContext = {}) {
    const source = readFileSync(new URL(relPath, import.meta.url), 'utf8');
    const context = { console, setTimeout, clearTimeout, URL, Blob, File, FormData, HTMLInputElement: class {}, Event, document: extraContext.document ?? { getElementById: () => null }, ...extraContext };
    return runInNewContext(`${source.replace(/^import .*$/gm, '').replace(/^export /gm, '')}; ({ ${names.join(', ')} })`, context);
}

function loadModule(relPath, factoryName, extraContext = {}) {
    const source = readFileSync(new URL(relPath, import.meta.url), 'utf8');
    const context = { console, setTimeout, clearTimeout, URL, Blob, File, FormData, HTMLInputElement: class {}, Event, document: extraContext.document ?? { getElementById: () => null, createElement: () => ({ style: {} }), appendChild: () => {}, body: {}, querySelectorAll: () => [], activeElement: null }, ...extraContext };
    if (factoryName === 'createCharacterImportExportOperations') {
        const base = '../app/lib/characters/';
        for (const [file, name] of [['character-import-request.js', 'createCharacterImportRequestOperations'], ['character-import-tags.js', 'createCharacterImportTagOperations'], ['character-import-core.js', 'createCharacterImportOperation'], ['character-import-flows.js', 'createCharacterImportFlowOperations']]) {
            Object.assign(context, loadNamedFunctions(base + file, [name], context));
        }
    }
    context.ports = context;
    return runInNewContext(`${source.replace(/^import .*$/gm, '').replace(/^export /gm, '')}; ${factoryName}(ports)`, context);
}

function makeToastr() {
    return { success: jest.fn(), warning: jest.fn(), error: jest.fn(), info: jest.fn() };
}

function read(relPath) {
    return readFileSync(new URL(relPath, import.meta.url), 'utf8');
}

function makeImportExportPorts(extra = {}) {
    const ports = {
        toastr: makeToastr(),
        t: (parts, ...values) => String.raw({ raw: parts }, ...values),
        scanImportedCharacter: jest.fn(() => ({ hasAnyContent: false })),
        showUnifiedImportConfirm: jest.fn(),
        applyImportChoices: jest.fn(),
        buildSkipAllChoices: jest.fn(() => ({})),
        importTags: jest.fn(),
        tag_import_setting: { ASK: 'ask', NONE: 'none' },
        getRequestHeaders: () => ({}),
        fetch: jest.fn(),
        getCharacters: jest.fn(async () => {}),
        getThumbnailUrl: jest.fn(() => '/thumbnail'),
        select_rm_info: jest.fn(),
        getThisChid: () => undefined,
        getCharactersList: () => [],
        getName1: () => 'User',
        getIsSendPress: () => false,
        document: { getElementById: () => null, createElement: () => ({ style: {} }), appendChild: () => {}, body: {}, querySelectorAll: () => [], activeElement: null },
        ...extra,
    };
    return ports;
}

test('import-export operations import files, unify follow-up, and select the last import', async () => {
    const toastr = makeToastr();
    const ops = loadModule('../app/lib/characters/import-export.js', 'createCharacterImportExportOperations', makeImportExportPorts({
        toastr,
        fetch: jest.fn(async () => ({ ok: true, json: async () => ({ file_name: 'Seraphina' }) })),
    }));

    const avatars = await ops.processDroppedFiles([{ name: 'CARD.JSON', type: 'application/json' }, { name: 'bad.exe', type: 'application/octet-stream' }]);
    expect(avatars).toEqual(['Seraphina.png']);
    expect(toastr.warning).toHaveBeenCalledWith('Unsupported file type: bad.exe');
    await expect(ops.importCharacter({ name: 'x.yaml', type: 'text/yaml' })).resolves.toBe('Seraphina.png');
});

test('external character import dispatches through the installed character owner', async () => {
    const utilsSource = read('../public/scripts/utils.js');
    const install = loadNamedFunctions('../public/scripts/external-character-import.js', [
        'installExternalCharacterImportProcessor',
        'resetExternalCharacterImportProcessor',
        'requestExternalCharacterImport',
    ]);
    const ops = loadModule('../app/lib/characters/import-export.js', 'createCharacterImportExportOperations', makeImportExportPorts({
        fetch: jest.fn(async () => ({ ok: true, json: async () => ({ file_name: 'Seraphina' }) })),
    }));
    const processDroppedFiles = jest.fn(async () => ['Seraphina.png']);
    install.resetExternalCharacterImportProcessor();
    await expect(install.requestExternalCharacterImport({ name: 'seraphina.png' }, new Map())).resolves.toBe('failed');
    expect(processDroppedFiles).not.toHaveBeenCalled();

    const restore = install.installExternalCharacterImportProcessor((file, data) => ops.importExternalCharacterFile(file, data, processDroppedFiles));
    const file = { name: 'seraphina.png', type: 'image/png' };
    const extraData = new Map();
    extraData.set(file, 'kept.png');
    await expect(install.requestExternalCharacterImport(file, extraData)).resolves.toBe('character');
    expect(processDroppedFiles).toHaveBeenCalledTimes(1);
    expect(processDroppedFiles.mock.calls[0][0]).toEqual([file]);
    expect(typeof processDroppedFiles.mock.calls[0][1].get).toBe('function');
    expect(processDroppedFiles.mock.calls[0][1].get(processDroppedFiles.mock.calls[0][0][0])).toBe('kept.png');

    restore();
    await expect(install.requestExternalCharacterImport(file, extraData)).resolves.toBe('failed');

    expect(utilsSource).not.toContain('from \'/react/login/workspace/runtime.js\'');
    expect(utilsSource).toContain('return await requestExternalCharacterImport(file, extraData);');
    expect(utilsSource).toContain('const { status } = await importWorldInfo(file);');
    expect(utilsSource).toContain('if (showDownloadErrors) toastr.error(request.statusText || `HTTP ${request.status}`, \'Custom content import failed\');');
});

test('character export uses the currently selected avatar and preserves the presave contract', async () => {
    const toastr = makeToastr();
    const exportCharacter = jest.fn(async () => true);
    const closeCharacterExportPopup = jest.fn();
    const createOrEditCharacter = jest.fn(async () => true);
    const runExport = loadModule('../app/lib/characters/card-operations.js', 'createCharacterExportCommand', {
        toastr,
        t: (parts, ...values) => String.raw({ raw: parts }, ...values),
        closeCharacterExportPopup,
        exportCharacter,
        getSelectedAvatar: () => 'a.png',
        createOrEditCharacter,
        fetch: jest.fn(async () => ({ ok: true, blob: async () => 'blob' })),
        getRequestHeaders: () => ({}),
    });

    await runExport('json', { avatar: 'other.png' });
    expect(closeCharacterExportPopup).toHaveBeenCalledWith({ restoreFocus: false });
    expect(exportCharacter).not.toHaveBeenCalled();
    expect(toastr.error).not.toHaveBeenCalled();
    await runExport('json', { avatar: 'a.png' });
    expect(exportCharacter).toHaveBeenCalledWith('json', expect.objectContaining({ close: closeCharacterExportPopup, save: createOrEditCharacter }));
    await runExport('json', { avatar: 'a.png', presaved: true });
    await exportCharacter.mock.lastCall[1].save();
    expect(createOrEditCharacter).not.toHaveBeenCalled();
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
    await ops.replaceCharacterFromFile({ name: 'unrequested.png' });
    expect(ops.isReplacementFileTargetPending()).toBe(false);
    expect(replaceCharacterCard).not.toHaveBeenCalled();
    await ops.chooseCharacterReplacement({ avatar: 'original.png' }, '');
    expect(input.click).toHaveBeenCalledTimes(1);
    expect(ops.isReplacementFileTargetPending()).toBe(true);
    listeners.cancel();
    await ops.replaceCharacterFromFile({ name: 'later.png' });
    expect(ops.isReplacementFileTargetPending()).toBe(false);
    expect(replaceCharacterCard).not.toHaveBeenCalled();
});

test('React and native character controls share the character file owner', () => {
    const lifecycle = read('../app/lib/characters/character-lifecycle-files.js');
    const startup = read('../app/compat/workspace-startup-native.ts');
    const entry = read('../app/components/workspace/workspace-entry.ts');
    expect(lifecycle).toContain('const imports = createCharacterImportExportOperations({');
    expect(lifecycle).toContain('const replacement = createCharacterCardOperations({');
    expect(lifecycle).toContain('processDroppedFiles: imports.processDroppedFiles');
    expect(lifecycle).toContain('installExternalCharacterImportProcessor(imports.importExternalCharacterFile)');
    expect(startup).toContain('const characterFiles = installCharacterFileOperations(');
    expect(startup).toContain('...getCharacterPreparationCommands()');
    expect(entry).toContain('const { importSelectedCharacterFiles, replaceCharacterFromFile } = characterFiles;');
    const authoringSource = read('../app/lib/characters/authoring-runtime.js');
    const authoringBridge = read('../app/lib/characters/authoring-bridge.js');
    const fileSource = read('../app/lib/characters/card-operations.js');
    const librarySource = read('../app/lib/characters/library-runtime.js');
    const lifecyclePorts = read('../app/lib/characters/lifecycle-ports.js');
    const worldInfoSource = read('../app/lib/characters/world-info-runtime.js');
    expect(authoringSource).toContain('createAuthoringCharacterOperations({');
    expect(fileSource).toContain('export function createCharacterCardOperations(');
    for (const marker of [
        'authoringCharacterOperations',
        'createAuthoringCharacterOperations({',
        'return await getCharacterFileOperations().processDroppedFiles',
        'return await authoringCharacterOperations.processCharacterAvatarFile',
        'return await authoringCharacterOperations.setCharacterSettingsOverrides',

        'return authoringCharacterOperations.buildAvatarList',
        'return await authoringCharacterOperations.persistEmbeddedWorldLink',
        'return await authoringCharacterOperations.handleDeleteCharacter',
        'return await getCharacterFileOperations().chooseCharacterReplacement',
        'openCharacterLibraryExternalImportDialog',
    ]) {
        expect(authoringSource.includes(marker) || authoringBridge.includes(marker) || fileSource.includes(marker) || librarySource.includes(marker) || lifecyclePorts.includes(marker) || worldInfoSource.includes(marker)).toBe(true);
    }
});

test('workspace startup supplies the export command from the character owner', () => {
    expect(read('../app/components/workspace/workspace-entry.ts')).toContain('exportCharacter: characterExport');
    expect(read('../app/compat/workspace-startup-native.ts')).toContain('createCharacterExportCommand({');
    expect(read('../app/lib/characters/card-operations.js')).toContain('runCharacterExportCommand');
});
