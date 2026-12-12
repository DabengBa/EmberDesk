import { download, debounce, parseJsonFile, extractDataFromPng, getFileBuffer, getCharaFilename, getSanitizedFilename, checkOverwriteExistingData, equalsIgnoreCaseAndAccents, normalizeArray, addLongPressEvent, escapeHtml } from './utils.js';
import { FILTER_TYPES, FilterHelper } from './filters.js';
import { debounce_timeout } from './constants.js';
import { callGenericPopup, Popup, POPUP_TYPE } from './popup.js';

import { renderTemplateFragment } from './templates.js';
import { t, translate } from './i18n.js';
import { accountStorage } from './util/AccountStorage.js';
import { ensurePanel } from './deferred-panels.js';
import { publishWorldInfoPanelProps } from '/react/login/workspace/world-info-panel.js';
import { createWorldInfoOwner } from '/react/login/workspace/characters.js';
import { createWorkspaceShellPanelResult, getInstalledWorkspaceDrawerService, workspaceChildSlotHostIds } from '/react/login/workspace/drawer-domain.js';
import { createWorkspacePanelCommandPort } from './workspace-panel-host-controller.js';
import { showLocalDialog, beginLocalDialogOperation } from './local-dialogs.js';
import { convertCharacterBook } from './world-info-converters.js';
import { DragAndDropHandler } from './dragdrop.js';

import { worldInfoRepository } from './world-info-repository.js';
import { createWorldInfoImportUi } from './world-info-import-ui.js';
import { createWorldInfoBookCommands } from './world-info-book-commands.js';
import { createWorldInfoBookUi } from './world-info-book-ui.js';
import { createWorldInfoPanelUi } from './world-info-panel-ui.js';
import { createWorldInfoBookSync } from './world-info-book-sync.js';
import { createWorldInfoEditorUi } from './world-info-editor-ui.js';
import { createWorldInfoReferenceUi } from './world-info-reference-ui.js';
import { createWorldInfoEntryCommands } from './world-info-entry-commands.js';
import { createWorldInfoEditorComposition } from './world-info-editor-composition.js';
import { createWorldInfoRuntimeInitializer } from './world-info-runtime.js';
import {
    getWorldInfoWorkbenchPositionLabel as domainGetWorldInfoWorkbenchPositionLabel,
    buildWorldInfoWorkbenchEntrySummary as domainBuildWorldInfoWorkbenchEntrySummary,
    buildWorldInfoWorkbenchEntryDetail as domainBuildWorldInfoWorkbenchEntryDetail,
    sortWorldInfoEntries as domainSortWorldInfoEntries,
    wi_anchor_position,
    originalWIDataKeyMap,
    setWIOriginalDataValue,
    deleteWIOriginalDataValue,
    splitKeywordsAndRegexes,
    parseRegexFromString,
} from './world-info-domain.js';

export {
    wi_anchor_position,
    originalWIDataKeyMap,
    setWIOriginalDataValue,
    deleteWIOriginalDataValue,
    splitKeywordsAndRegexes,
    parseRegexFromString,
};
import { createWorldInfoMountScheduler, createWorldInfoWorkbenchCommands, createWorldInfoWorkbenchSession, resolveWorldInfoSortOption } from './world-info-workbench-service.js';
export { createWorldInfoWorkbenchSession };
export {
    buildWorldInfoReactPanelState,
    WORLD_INFO_DEFAULT_SORT_OPTIONS,
    resolveWorldInfoSortOption,
} from './world-info-workbench-service.js';

import {
    METADATA_KEY,

    MAX_SCAN_DEPTH,

    world_info,
    selected_world_info,
    world_names,
    world_info_depth,
    setWorldInfoSetting,
    setSelectedWorldInfo,

    applyWorldInfoSettings,
    updateWorldInfoRuntimeSettings,
} from './world-info-state.js';
import {
    WorldInfoBuffer,
    getSortedEntries,
    loadWorldInfo,
} from './world-info-service.js';

export {
    METADATA_KEY,
    DEFAULT_DEPTH,
    DEFAULT_WEIGHT,
    MAX_SCAN_DEPTH,
    world_info_insertion_strategy,
    world_info_logic,
    scan_state,
    world_info_position,
    worldInfoCache,
    world_info,
    selected_world_info,
    world_names,
    world_info_depth,
    getWorldInfoSettings,
} from './world-info-state.js';
export {
    checkWorldInfo,
    getSortedEntries,
    getWorldInfoPrompt,
    loadWorldInfo,
} from './world-info-service.js';

export { convertCharacterBook };

import { getWorldInfoShell, saveSettings, getRequestHeaders, getCurrentShellCharacterId, getCurrentShellMenuType, saveCharacterDebounced, saveMetadata, getCurrentChatId, createOrEditCharacter, getOneCharacter, select_selected_character, eventSource, event_types, chat_metadata, characters, create_save } from './world-info-shell-adapter.js';

const saveSettingsDebounced = debounce(() => {
    Object.assign(world_info, { globalSelect: selected_world_info });
    saveSettings();
}, debounce_timeout.relaxed);
// FilterHelper must not be constructed at module evaluation time: world-info.js
// participates in an import cycle with filters.js, so the binding can still be
// uninitialized when this module body runs.
/** @type {FilterHelper} */
export let worldInfoFilter = null;

/**
 * Returns the World Info list filter helper, creating it on first use.
 * @returns {FilterHelper}
 */
function getWorldInfoFilter() {
    worldInfoFilter ??= new FilterHelper(() => {});
    return worldInfoFilter;
}
export const SORT_ORDER_KEY = 'world_info_sort_order';

// Typedef area
/**
 * @typedef {object} WIGlobalScanData The chat-independent data to be scanned. Each of
 *     these fields can be enabled for scanning per entry.
 * @property {string} characterDescription Character description
 * @property {string} characterDepthPrompt Character depth prompt (sometimes referred to as character notes)
 * @property {string} scenario Character defined scenario
 * @property {string} creatorNotes Character creator notes
 * @property {string} trigger The type that triggered the scan, e.g. 'normal', 'quiet', etc.
 */


/**
 * @typedef {object} WIEntryFieldDefinition
 * @property {any} default - Default value for the field
 * @property {string} type - Type of the field, can be 'string', 'number', 'boolean', 'array', 'enum'
 * @property {boolean} [excludeFromTemplate=false] - Whether to exclude this field from the template
 * @property {(value: any) => boolean} [arrayFilter] - Optional filter function for array fields to filter out unwanted values
 */
// End typedef area

/**
 * Updates the world info settings.
 * @param {WorldInfoSettings} settings - Settings object
 * @param {string[]} [activeWorldInfo] - Optional array of active world info names
 */
export function updateWorldInfoSettings(settings, activeWorldInfo) {
    console.debug('[WI] Updating world info settings', settings, activeWorldInfo);

    updateWorldInfoRuntimeSettings(settings);

    if (Array.isArray(activeWorldInfo)) {
        delete settings.world_info;
        setSelectedWorldInfo(activeWorldInfo);
    }

    syncWorldInfoSettingsUi();
    saveSettingsDebounced();
}

export function setWorldInfoSettings(settings, data) {
    applyWorldInfoSettings(settings, data);

    syncWorldInfoSettingsUi();
    ensureWorldInfoRuntimeInitialized();
}

function syncWorldInfoSettingsUi() {
    // The composition synchronizes live settings into the sole session.
    getWorldInfoWorkbenchSession();
}

const ensureWorldInfoRuntimeInitialized = createWorldInfoRuntimeInitializer({
    eventSource, eventTypes: event_types,
    getChatWorld: () => chat_metadata[METADATA_KEY],
    getWorldNames: () => world_names,
    setChatWorldActive: active => document.querySelectorAll('.chat_lorebook_button').forEach(button => button.classList.toggle('world_set', active)),
    getSortedEntries,
    getExternalActivations: () => WorldInfoBuffer.externalActivations,
});

export function rehydrateWorldInfoPanel({ resetEmptyEditor = true } = {}) {
    syncWorldInfoSettingsUi();

    const selectedName = getSelectedWorldInfoEditorName();
    if (selectedName && Array.isArray(world_names) && world_names.includes(selectedName)) {
        void showWorldEditor(selectedName);
    } else if (resetEmptyEditor) {
        void hideWorldEditor();
    }
}

/**
 * Reloads the editor with the specified world info file
 * @param {string} file - The file to load in the editor
 * @param {boolean} [loadIfNotSelected=false] - Indicates whether to load the file even if it's not currently selected
 */
export async function reloadEditor(file, loadIfNotSelected = false) {
    const currentName = getSelectedWorldInfoEditorName();
    if (world_names.includes(file) && (loadIfNotSelected || currentName === file)) {
        await selectWorldInfoEditorName(file);
    }
}

function getSelectedWorldInfoEditorName() {
    // Session state is the source of truth; the hidden legacy select is only a mirror.
    return getWorldInfoWorkbenchSession().getSelectedWorldName();
}

/**
 * Selects a world book in the editor by file name. The workbench session holds
 * the canonical selection; React subscribes to its read-only snapshot.
 * @param {string} worldName empty string clears the selection
 */
export async function selectWorldInfoEditorName(worldName) {
    const name = String(worldName ?? '');
    const session = getWorldInfoWorkbenchSession();
    const selection = session.selectWorldName(name);
    const selected = await selection;
    if ((selected || name === '') && session.getSelectedWorldName() === name) {
        applyWorldInfoSearchQuery('');
        return true;
    }
    return false;
}

/**
 * Legacy entry point: accepts the old positional index or a world file name.
 * Names win over indexes so integer-named books ('1', '2') keep working.
 * @param {string|number} worldIndex index into world_names, or a world name
 */
export async function selectWorldInfoEditorIndex(worldIndex) {
    const selectedValue = String(worldIndex ?? '');
    const asIndex = Number(selectedValue);
    const indexedName = Number.isInteger(asIndex) && asIndex >= 0 ? world_names?.[asIndex] : undefined;
    const name = selectedValue === ''
        ? ''
        : (world_names?.includes(selectedValue) ? selectedValue : indexedName ?? selectedValue);
    return await selectWorldInfoEditorName(name);
}

export function applyWorldInfoSearchQuery(searchQuery) {
    return worldInfoWorkbenchCommands.applySearchQuery(searchQuery);
}

export function applyWorldInfoSortOption(sortValue) {
    return worldInfoWorkbenchCommands.applySortOption(sortValue);
}

/**
 * Updates globally activated World Info books without replaying the legacy selector.
 * @param {string[]} names
 * @returns {string[]}
 */
export function setWorldInfoGlobalActiveNames(names) {
    return worldInfoWorkbenchCommands.setGlobalActiveNames(names);
}

/**
 * Updates the global World Info scan depth (the only remaining editable
 * global WI setting) from the React workbench.
 * @param {number|string} value New scan depth
 * @returns {number} The applied depth
 */
export function updateWorldInfoScanDepth(value) {
    return worldInfoWorkbenchCommands.updateScanDepth(value);
}

export function requestWorldInfoImportSelection() {
    if (isWorldInfoImportBusy()) {
        return false;
    }

    const input = document.getElementById('world_import_file');
    if (input) {
        input.click();
        return true;
    }

    // The toolbar body is deferred; retry the click once it has loaded.
    void ensurePanel('world-info-body').then(() => document.getElementById('world_import_file')?.click());
    return true;
}

export function refreshCurrentWorldInfoEditor() {
    return getWorldInfoWorkbenchSession().getFacadeSnapshot();
}

export async function openWorldInfoEntryByUid(uid) {
    const normalizedUid = String(uid ?? '');
    const numericUid = Number(normalizedUid);

    if (!normalizedUid || !Number.isInteger(numericUid) || numericUid < 0) {
        return false;
    }

    return selectWorldInfoWorkbenchEntry(normalizedUid);
}

const getWorldInfoWorkbenchSession = createWorldInfoEditorComposition({
    getWorldNames: () => world_names,
    getSelectedWorldInfo: () => selected_world_info,
    createSession: createWorldInfoWorkbenchSession,
    getSessionOptions: () => ({
        initialSortValue: String(accountStorage.getItem(SORT_ORDER_KEY) || '0'),
        loadWorldInfo,
        saveWorldInfo,
        runWorldInfoMutation: worldInfoRepository.mutate,
        applyFilters: entries => getWorldInfoFilter().applyFilters(entries),
        getSearchScore: uid => getWorldInfoFilter().getScore(FILTER_TYPES.WORLD_INFO_SEARCH, uid),
        setOriginalDataValue: setWIOriginalDataValue,
        deleteOriginalDataValue: deleteWIOriginalDataValue,
    }),
});
const worldInfoWorkbenchCommands = createWorldInfoWorkbenchCommands({
    getSession: getWorldInfoWorkbenchSession,
    readSort: () => accountStorage.getItem(SORT_ORDER_KEY),
    writeSort: value => accountStorage.setItem(SORT_ORDER_KEY, value),
    setSearchFilter: value => getWorldInfoFilter().setFilterData(FILTER_TYPES.WORLD_INFO_SEARCH, value),
    getWorldNames: () => world_names,
    getSelectedNames: () => selected_world_info,
    setSelectedNames: setSelectedWorldInfo,
    getDepth: () => world_info_depth,
    setDepth: value => setWorldInfoSetting('world_info_depth', value),
    maxDepth: MAX_SCAN_DEPTH,
    save: saveSettingsDebounced,
    emitUpdated: () => { void eventSource.emit(event_types.WORLDINFO_SETTINGS_UPDATED); },
});
/**
 * Human-readable injection position for workbench list/editor display.
 * @param {object} entry
 * @returns {string}
 */
export function getWorldInfoWorkbenchPositionLabel(entry) {
    return domainGetWorldInfoWorkbenchPositionLabel(entry);
}

/**
 * @param {object} entry
 * @returns {object}
 */
export function buildWorldInfoWorkbenchEntrySummary(entry) {
    return domainBuildWorldInfoWorkbenchEntrySummary(entry);
}

/**
 * Clone entry fields for React editor state without advertising retired capabilities.
 * `vectorized` remains in the payload for lossless save round-trips only.
 * @param {object} entry
 * @returns {object|null}
 */
export function buildWorldInfoWorkbenchEntryDetail(entry) {
    return domainBuildWorldInfoWorkbenchEntryDetail(entry);
}

/**
 * @returns {string}
 */
export function getWorldInfoWorkbenchSelectedEntryUid() {
    return getWorldInfoWorkbenchSession().getSelectedEntryUid();
}

/**
 * Select an entry for the React workbench without requiring legacy card expansion.
 * @param {string|number} uid
 * @returns {Promise<boolean>}
 */
export async function selectWorldInfoWorkbenchEntry(uid) {
    const session = getWorldInfoWorkbenchSession();
    return session.selectEntry(uid);
}

export function setWorldInfoSelectionBlocked(guard) {
    getWorldInfoWorkbenchSession().setSelectionBlocked(guard);
}

export function setWorldInfoOperationListener(listener) {
    getWorldInfoWorkbenchSession().setOperationListener(listener);
}

/**
 * Update editable entry fields through the World Info facade and preserve compatibility fields.
 * @param {string|number} uid
 * @param {Record<string, unknown>} fields
 * @returns {Promise<boolean>}
 */
export async function updateWorldInfoWorkbenchEntryFields(uid, fields = {}, sourceWorldName) {
    const session = getWorldInfoWorkbenchSession();
    return session.updateEntryFields(uid, fields, sourceWorldName);
}

/**
 * Build data-backed entry summaries for the current editor book.
 * Falls back to empty when no book is selected.
 * @returns {Promise<object[]>}
 */
export async function getWorldInfoWorkbenchEntrySummaries() {
    const session = getWorldInfoWorkbenchSession();
    return session.getEntrySummaries();
}

/**
 * Full entry detail for the selected workbench entry.
 * @param {string|number} [uid]
 * @returns {Promise<object|null>}
 */
export async function getWorldInfoWorkbenchEntryDetail(uid = getWorldInfoWorkbenchSession().getSelectedEntryUid()) {
    const session = getWorldInfoWorkbenchSession();
    return session.getSelectedEntryDetail(uid);
}

/**
 * Snapshot pieces owned by the World Info facade for the React workbench.
 * @returns {Promise<object>}
 */
export async function getWorldInfoWorkbenchFacadeSnapshot() {
    const session = getWorldInfoWorkbenchSession();
    return session.getFacadeSnapshot();
}

/**
 * React panel state built from workbench service (no workbench DOM required).
 * @returns {Promise<object>}
 */
export async function getWorldInfoReactPanelState(meta = {}) {
    const session = getWorldInfoWorkbenchSession();
    const state = await session.getReactPanelState({
        worldNames: Array.isArray(world_names) ? world_names : [],
        importBusy: isWorldInfoImportBusy(),
        scanDepth: world_info_depth,
        ...meta,
    });
    return { ...state, selectorRuntime: worldInfoSelectorRuntime };
}


/**
 * Loads the given world into the World Editor.
 *
 * @param {string} name - The name of the world
 * @return {Promise<void>} A promise that resolves when the world editor is loaded
 */
export async function showWorldEditor(name) {
    if (!name) {
        await hideWorldEditor();
        return;
    }

    await selectWorldInfoEditorName(name);
}

const { setWorldInfoButtonClass, checkEmbeddedWorld, importEmbeddedWorldInfo, onWorldInfoChange } = createWorldInfoReferenceUi({ characters, accountStorage, callGenericPopup, POPUP_TYPE, Popup, t, convertCharacterBook, getSanitizedFilename, saveWorldInfo, updateWorldInfoList: (...args) => updateWorldInfoList(...args), persistEmbeddedWorldLink: (...args) => getWorldInfoShell().persistEmbeddedWorldLink(...args), getWorldInfoShell, selectWorldInfoEditorName, setWorldInfoGlobalActiveNames });
export { setWorldInfoButtonClass, checkEmbeddedWorld, importEmbeddedWorldInfo, onWorldInfoChange };
const { updateWorldInfoList, flushDeletedWorldsFromUI } = createWorldInfoBookSync({ getRequestHeaders, getSelectedWorldInfoEditorName, getWorldInfoWorkbenchSession, hideWorldEditor, setWorldInfoButtonClass, getCurrentShellMenuType, saveCharacterDebounced, saveSettingsDebounced });
export { updateWorldInfoList, flushDeletedWorldsFromUI };

async function hideWorldEditor() {
    await getWorldInfoWorkbenchSession().selectWorldName('');
}

/**
 * Sorts the given data based on the selected sort option
 *
 * @param {any[]} data WI entries
 * @param {object} [options={}] - Optional arguments
 * @param {{sortField?: string, sortOrder?: string, sortRule?: string}} [options.customSort={}] - Custom sort options, instead of the chosen UI sort
 * @returns {any[]} Sorted data
 */
export function sortWorldInfoEntries(data, { customSort = null } = {}) {
    const resolvedCustomSort = customSort ?? resolveWorldInfoSortOption(getWorldInfoWorkbenchSession().getSortValue());

    return domainSortWorldInfoEntries(data, {
        customSort: resolvedCustomSort,
        getSearchScore: (uid) => getWorldInfoFilter().getScore(FILTER_TYPES.WORLD_INFO_SEARCH, uid),
    });
}

const { duplicateWorldInfoEntry, deleteWorldInfoEntry, newWorldInfoEntryDefinition, newWorldInfoEntryTemplate, createWorldInfoEntry } = createWorldInfoEntryCommands({ getFreeWorldEntryUid: (...args) => getFreeWorldEntryUid(...args), Popup, t, escapeHtml });
export { duplicateWorldInfoEntry, deleteWorldInfoEntry, newWorldInfoEntryDefinition, newWorldInfoEntryTemplate, createWorldInfoEntry };

/**
 * Saves the world info
 *
 * This refreshes the cache only after the backend confirms the write.
 *
 * @param {string} name - The name of the world info
 * @param {any} data - The data to be saved
 * @param {boolean} [_immediately=false] - Retained for compatibility; repository writes are queued.
 * @return {Promise<void>} A promise that resolves when the world info is saved
 */
export async function saveWorldInfo(name, data, _immediately = false) {
    return worldInfoRepository.save(name, data);
}

const runWorldInfoDestructiveOperation = (names, operation, blockedResult) => getWorldInfoWorkbenchSession().runDestructiveOperation(names, operation, blockedResult);
const { renameWorldInfo, deleteWorldInfo, deleteWorldInfoUnlocked, getFreeWorldEntryUid, getFreeWorldName, createNewWorldInfo, assignLorebookToChat, moveWorldInfoEntry, charUpdatePrimaryWorld, charUpdateAddAuxWorld, charSetAuxWorlds } = createWorldInfoBookCommands({
    runDestructiveOperation: runWorldInfoDestructiveOperation,
    isWorldInfoDeletionBlocked: name => {
        const session = getWorldInfoWorkbenchSession();
        return session.getSelectedWorldName() === name && session.isSelectionBlocked();
    },
    getCharacterWorldDraftIdentity: () => getWorldInfoShell().getCharacterWorldDraftIdentity(),
    POPUP_TYPE, showLocalDialog, t, equalsIgnoreCaseAndAccents, saveWorldInfo, setWorldInfoGlobalActiveNames, selectWorldInfoEditorName, saveSettingsDebounced, characters, getRequestHeaders, getOneCharacter, getCurrentShellCharacterId, select_selected_character, setWorldInfoButtonClass, flushDeletedWorldsFromUI, getSanitizedFilename, checkOverwriteExistingData, updateWorldInfoList, hideWorldEditor, chat_metadata, METADATA_KEY, openWorldInfoEditor, renderTemplateFragment, getCurrentChatId, saveMetadata, callGenericPopup, loadWorldInfo, deleteWIOriginalDataValue, getSelectedWorldInfoEditorName, reloadEditor, getCurrentShellMenuType, create_save, createOrEditCharacter, getCharaFilename, normalizeArray,
});
export { deleteWorldInfo, getFreeWorldEntryUid, getFreeWorldName, createNewWorldInfo, assignLorebookToChat, moveWorldInfoEntry, charUpdatePrimaryWorld, charUpdateAddAuxWorld, charSetAuxWorlds };
const { promptToCreateWorldInfo, exportCurrentWorldInfo, renameCurrentWorldInfo, duplicateCurrentWorldInfo, deleteCurrentWorldInfo } = createWorldInfoBookUi({ getFreeWorldName, showLocalDialog, t, createNewWorldInfo, getSelectedWorldInfoEditorName, loadWorldInfo, download, renameWorldInfo, saveWorldInfo, updateWorldInfoList, selectWorldInfoEditorName, hideWorldEditor, getRequestHeaders, flushDeletedWorldsFromUI, saveSettingsDebounced, deleteWorldInfo, runDestructiveOperation: runWorldInfoDestructiveOperation });
export { promptToCreateWorldInfo, exportCurrentWorldInfo, renameCurrentWorldInfo, duplicateCurrentWorldInfo, deleteCurrentWorldInfo };
const { createWorldInfoEntryFromEditor, backfillWorldInfoMemosFromWorkbench, promptApplyWorldInfoCurrentSorting, bulkDeleteWorldInfoEntries, bulkSetWorldInfoEntriesEnabled, promptMoveOrCopyWorldInfoEntry } = createWorldInfoEditorUi({ getWorldInfoWorkbenchSession, worldInfoRepository, loadWorldInfo, createWorldInfoEntry, showLocalDialog, t, moveWorldInfoEntry });
export { createWorldInfoEntryFromEditor, backfillWorldInfoMemosFromWorkbench, promptApplyWorldInfoCurrentSorting, bulkDeleteWorldInfoEntries, bulkSetWorldInfoEntriesEnabled, promptMoveOrCopyWorldInfoEntry };
const { importWorldInfo, importWorldInfoFiles, isWorldInfoImportBusy } = createWorldInfoImportUi({
    getWorldNames: () => world_names, deleteWorldInfo: deleteWorldInfoUnlocked, updateWorldInfoList, selectWorldInfoEditorName, runDestructiveOperation: runWorldInfoDestructiveOperation,
    eventSource, event_types, getSanitizedFilename, equalsIgnoreCaseAndAccents, checkOverwriteExistingData,
    escapeHtml, parseJsonFile, getFileBuffer, extractDataFromPng, getRequestHeaders, t, translate, showLocalDialog, beginLocalDialogOperation,
});
export { importWorldInfo, importWorldInfoFiles };
/**
 * Forces the world info editor to open on a specific world.
 * @param {string} worldName The name of the world to open
 */
export async function openWorldInfoEditor(worldName) {
    console.log(`Opening lorebook for ${worldName}`);
    if (!world_names?.includes(worldName)) {
        console.warn(`Lorebook '${worldName}' is not available in the world list.`);
        return false;
    }
    if (!await selectWorldInfoEditorName(worldName)) return false;
    if (!document.querySelector('#WorldInfo')?.classList.contains('openDrawer')) {
        await getWorldInfoShell().openWorldInfoPanel();
    }
    return true;
}

export const initWorldInfo = createWorldInfoPanelUi({
    characters, checkEmbeddedWorld, openWorldInfoEditor, importEmbeddedWorldInfo, saveCharacterDebounced, addLongPressEvent, assignLorebookToChat, t, isWorldInfoImportBusy, importWorldInfoFiles, DragAndDropHandler, getFreeWorldName, Popup, createNewWorldInfo,
});

// Created without touching the shell during circular module evaluation.
// Both React surfaces subscribe to the same lazily resolved session.
export const worldInfoSelectorRuntime = {
    getSnapshot: () => getWorldInfoWorkbenchSession().getSelectorSnapshot(),
    subscribe: listener => getWorldInfoWorkbenchSession().subscribeSelectors(listener),
    setGlobalActiveNames: names => { setWorldInfoGlobalActiveNames(names); },
    async selectEditorName(name) {
        await selectWorldInfoEditorName(name);
        if (getSelectedWorldInfoEditorName() === name) {
            await getWorldInfoShell().openWorldInfoPanel();
        }
    },
};

function getWorldInfoReactCommands() {
    return createWorkspacePanelCommandPort({
        commands: {
            selectWorld: worldIndex => selectWorldInfoEditorIndex(worldIndex),
            applySearchQuery: searchQuery => applyWorldInfoSearchQuery(searchQuery),
            applySortOption: sortValue => applyWorldInfoSortOption(sortValue),
            setGlobalWorlds: names => setWorldInfoGlobalActiveNames(names),
            createEntry: () => createWorldInfoEntryFromEditor(),
            createWorld: () => promptToCreateWorldInfo(),
            importWorld: () => requestWorldInfoImportSelection(),
            exportWorld: () => exportCurrentWorldInfo(),
            renameWorld: () => renameCurrentWorldInfo(),
            duplicateWorld: () => duplicateCurrentWorldInfo(),
            deleteWorld: () => deleteCurrentWorldInfo(),
            refreshWorld: () => refreshCurrentWorldInfoEditor(),
            openEntry: uid => selectWorldInfoWorkbenchEntry(uid),
            setSelectionBlocked: guard => setWorldInfoSelectionBlocked(guard),
            setOperationListener: listener => setWorldInfoOperationListener(listener),
            updateEntryFields: (uid, fields, worldName) => updateWorldInfoWorkbenchEntryFields(uid, fields, worldName),
            clearSelectedEntry: () => selectWorldInfoWorkbenchEntry(''),
            setScanDepth: depth => updateWorldInfoScanDepth(depth),
            backfillMemos: () => backfillWorldInfoMemosFromWorkbench(),
            applyCurrentSorting: () => promptApplyWorldInfoCurrentSorting(),
            bulkDeleteEntries: uids => bulkDeleteWorldInfoEntries(uids),
            bulkSetEntriesEnabled: (uids, enabled) => bulkSetWorldInfoEntriesEnabled(uids, enabled),
            moveOrCopyEntry: uid => promptMoveOrCopyWorldInfoEntry(uid),
        },
        shouldRemount(result, commandName, args) {
            if (commandName === 'setSelectionBlocked' || commandName === 'setOperationListener') return false;
            if (commandName === 'updateEntryFields') {
                // The entry-row switch is the sole disable-only writer: remount so
                // its state repaints from a fresh snapshot. Other field edits keep
                // local draft focus.
                const fields = args?.[1];
                const keys = fields && typeof fields === 'object' ? Object.keys(fields) : [];
                return result !== false && keys.length > 0 && keys.every(key => key === 'disable');
            }
            // Field edits keep local draft focus; the scan depth input commits on blur.
            return commandName !== 'setScanDepth';
        },
        remount: () => {
            void publishReactWorldInfoPanelSnapshot();
        },
    });
}

export const publishReactWorldInfoPanelSnapshot = createWorldInfoMountScheduler(async () => {
    const state = await getWorldInfoReactPanelState();
    publishWorldInfoPanelProps({
        state,
        commands: getWorldInfoReactCommands(),
    });

    // Sole-owner: React host owns the workbench; legacy editor stays hidden/inert.
    createWorldInfoOwner({ document, HTMLElement, hostId: 'emberdesk-react-world-info-panel-host' }).hideLegacyWorkbench(true);
    return {
        kind: 'worldInfo',
        mounted: true,
        status: 'mounted',
    };
});

export async function openWorkspaceShellWorldInfo({ preserveOpenDrawers = false } = {}) {
    const drawer = getInstalledWorkspaceDrawerService();
    if (!drawer) throw new Error('Workspace drawer service is not installed');
    await drawer.waitForOpen();
    await drawer.open(workspaceChildSlotHostIds.worldInfo, { preserveOpenDrawers });
    await drawer.waitForOpen();
    const worldInfoMount = await publishReactWorldInfoPanelSnapshot();
    void ensurePanel('world-info-body').catch(error => {
        console.warn('World Info could not preload its deferred panel.', error);
    });
    return createWorkspaceShellPanelResult('worldInfo', worldInfoMount);
}
