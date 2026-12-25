import { download, debounce, parseJsonFile, getFileBuffer, getCharaFilename, getSanitizedFilename, equalsIgnoreCaseAndAccents, normalizeArray, addLongPressEvent, escapeHtml } from '../utils/index.ts';
import { extractDataFromPng, checkOverwriteExistingData, callGenericPopup, Popup, POPUP_TYPE, showLocalDialog, beginLocalDialogOperation, DragAndDropHandler, createWorkspacePanelCommandPort } from './ui-ports.ts';
import { FILTER_TYPES, FilterHelper } from '../characters/filters.ts';
import { debounce_timeout } from '../constants.ts';

import { renderTemplateFragment } from '../templates.ts';
import { t, translate } from '../i18n/runtime.ts';
import { accountStorage } from '../account-storage.ts';
import { convertCharacterBook } from './world-info-converters.ts';

import { worldInfoRepository } from './world-info-repository.ts';
import { createWorldInfoImportUi } from './world-info-import-ui.ts';
import { createWorldInfoBookCommands } from './world-info-book-commands.ts';
import { createWorldInfoBookUi } from './world-info-book-ui.ts';
import { createWorldInfoPanelUi } from './world-info-panel-ui.ts';
import { createWorldInfoBookSync } from './world-info-book-sync.ts';
import { createWorldInfoEditorUi } from './world-info-editor-ui.ts';
import { createWorldInfoReferenceUi } from './world-info-reference-ui.ts';
import { createWorldInfoEntryCommands } from './world-info-entry-commands.ts';
import { createWorldInfoEditorComposition } from './world-info-editor-composition.ts';
import { createWorldInfoRuntimeInitializer } from './world-info-runtime.ts';
import {
    sortWorldInfoEntries as domainSortWorldInfoEntries,
    setWIOriginalDataValue,
    deleteWIOriginalDataValue,
} from './world-info-domain.ts';
import {
    getWorldInfoWorkbenchPositionLabel as domainGetWorldInfoWorkbenchPositionLabel,
    buildWorldInfoWorkbenchEntrySummary as domainBuildWorldInfoWorkbenchEntrySummary,
    buildWorldInfoWorkbenchEntryDetail as domainBuildWorldInfoWorkbenchEntryDetail,
} from './world-info-domain-entry-projection.ts';
export * from './world-info-public-exports.ts';
import { createWorldInfoWorkbenchCommands, createWorldInfoWorkbenchSession, resolveWorldInfoSortOption, createWorldInfoMountScheduler } from './world-info-workbench-service.ts';
import { createWorldInfoWorkbenchFacade } from './world-info-workbench-facade.ts';
import { createWorldInfoSelectorRuntime } from './world-info-selector-runtime.ts';
import { shouldRemountWorldInfoCommand } from './world-info-react-commands.ts';
import { publishWorldInfoPanelProps } from './panel-store.ts';
import { createWorldInfoOwner } from '../characters/world-info-owner.ts';
import { createWorkspaceShellPanelResult, getInstalledWorkspaceDrawerService, workspaceChildSlotHostIds } from '../workspace-drawer-domain.ts';

import { METADATA_KEY, MAX_SCAN_DEPTH, world_info, selected_world_info, world_names, world_info_depth, setWorldInfoSetting, setSelectedWorldInfo, applyWorldInfoSettings, updateWorldInfoRuntimeSettings } from './world-info-state.ts';
import { WorldInfoBuffer, getSortedEntries, loadWorldInfo } from './world-info-service.ts';

import { getWorldInfoShell, saveSettings, getRequestHeaders, getCurrentShellCharacterId, getCurrentShellMenuType, saveCharacterDebounced, saveMetadata, getCurrentChatId, createOrEditCharacter, getOneCharacter, select_selected_character, eventSource, event_types, chat_metadata, characters, create_save } from './world-info-shell-adapter.ts';

const saveSettingsDebounced = debounce(() => {
    Object.assign(world_info, { globalSelect: selected_world_info });
    saveSettings();
}, debounce_timeout.relaxed);
// FilterHelper must not be constructed at module evaluation time: world-info.js
// participates in an import cycle with filters.js, so the binding can still be
// uninitialized when this module body runs.
/** @type {FilterHelper} */
export let worldInfoFilter: FilterHelper | null = null;

function getWorldInfoFilter(): FilterHelper {
    worldInfoFilter ??= new FilterHelper(() => {});
    return worldInfoFilter;
}
export const SORT_ORDER_KEY = 'world_info_sort_order';


export function updateWorldInfoSettings(settings: any, activeWorldInfo: any) {
    console.debug('[WI] Updating world info settings', settings, activeWorldInfo);

    updateWorldInfoRuntimeSettings(settings);

    if (Array.isArray(activeWorldInfo)) {
        delete settings.world_info;
        setSelectedWorldInfo(activeWorldInfo);
    }

    syncWorldInfoSettingsUi();
    saveSettingsDebounced();
}

export function setWorldInfoSettings(settings: any, data: any) {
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
    setChatWorldActive: (active: any) => document.querySelectorAll('.chat_lorebook_button').forEach(button => button.classList.toggle('world_set', active)),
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

export async function reloadEditor(file: any, loadIfNotSelected = false) {
    const currentName = getSelectedWorldInfoEditorName();
    if (world_names.includes(file) && (loadIfNotSelected || currentName === file)) {
        await selectWorldInfoEditorName(file);
    }
}

function getSelectedWorldInfoEditorName() {
    // Session state is the source of truth; the hidden legacy select is only a mirror.
    return getWorldInfoWorkbenchSession().getSelectedWorldName();
}

export async function selectWorldInfoEditorName(worldName: any) {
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

export async function selectWorldInfoEditorIndex(worldIndex: any) {
    const selectedValue = String(worldIndex ?? '');
    const asIndex = Number(selectedValue);
    const indexedName = Number.isInteger(asIndex) && asIndex >= 0 ? world_names?.[asIndex] : undefined;
    const name = selectedValue === ''
        ? ''
        : (world_names?.includes(selectedValue) ? selectedValue : indexedName ?? selectedValue);
    return await selectWorldInfoEditorName(name);
}

export function applyWorldInfoSearchQuery(searchQuery: any) {
    return worldInfoWorkbenchCommands.applySearchQuery(searchQuery);
}

export function applyWorldInfoSortOption(sortValue: any) {
    return worldInfoWorkbenchCommands.applySortOption(sortValue);
}

export function setWorldInfoGlobalActiveNames(names: any) {
    return worldInfoWorkbenchCommands.setGlobalActiveNames(names);
}

export function updateWorldInfoScanDepth(value: any) {
    return worldInfoWorkbenchCommands.updateScanDepth(value);
}

export function requestWorldInfoImportSelection() {
    if (isWorldInfoImportBusy()) {
        return false;
    }

    const input = document.getElementById('world_import_file');
    if (!input) {
        return false;
    }

    input.click();
    return true;
}

export function refreshCurrentWorldInfoEditor() {
    return getWorldInfoWorkbenchFacadeSnapshot();
}

export async function openWorldInfoEntryByUid(uid: any) {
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
        applyFilters: (entries: any) => getWorldInfoFilter().applyFilters(entries),
        getSearchScore: (uid: any) => getWorldInfoFilter().getScore(FILTER_TYPES.WORLD_INFO_SEARCH, uid),
        setOriginalDataValue: setWIOriginalDataValue,
        deleteOriginalDataValue: deleteWIOriginalDataValue,
    }),
});
const worldInfoWorkbenchCommands = createWorldInfoWorkbenchCommands({
    getSession: getWorldInfoWorkbenchSession,
    readSort: () => accountStorage.getItem(SORT_ORDER_KEY),
    writeSort: (value: any) => accountStorage.setItem(SORT_ORDER_KEY, value),
    setSearchFilter: (value: any) => getWorldInfoFilter().setFilterData(FILTER_TYPES.WORLD_INFO_SEARCH, value),
    getWorldNames: () => world_names,
    getSelectedNames: () => selected_world_info,
    setSelectedNames: setSelectedWorldInfo,
    getDepth: () => world_info_depth,
    setDepth: (value: any) => setWorldInfoSetting('world_info_depth', value),
    maxDepth: MAX_SCAN_DEPTH,
    save: saveSettingsDebounced,
    emitUpdated: () => { void eventSource.emit(event_types.WORLDINFO_SETTINGS_UPDATED); },
});
export { domainGetWorldInfoWorkbenchPositionLabel as getWorldInfoWorkbenchPositionLabel };
export { domainBuildWorldInfoWorkbenchEntrySummary as buildWorldInfoWorkbenchEntrySummary };
export { domainBuildWorldInfoWorkbenchEntryDetail as buildWorldInfoWorkbenchEntryDetail };
export async function getWorldInfoWorkbenchFacadeSnapshot() {
    return getWorldInfoWorkbenchSession().getFacadeSnapshot();
}
export async function updateWorldInfoWorkbenchEntryFields(uid: any, fields = {}, sourceWorldName: any) {
    return getWorldInfoWorkbenchSession().updateEntryFields(uid, fields, sourceWorldName);
}
export async function selectWorldInfoWorkbenchEntry(uid: any) {
    return getWorldInfoWorkbenchSession().selectEntry(uid);
}
const {
    getWorldInfoWorkbenchSelectedEntryUid,
    setWorldInfoSelectionBlocked,
    setWorldInfoOperationListener,
    getWorldInfoWorkbenchEntrySummaries,
    getWorldInfoWorkbenchEntryDetail,
    getWorldInfoReactPanelState,
} = createWorldInfoWorkbenchFacade({
    getSession: getWorldInfoWorkbenchSession,
    getWorldNames: () => world_names,
    getDepth: () => world_info_depth,
    isWorldInfoImportBusy: () => isWorldInfoImportBusy(),
    getSelectorRuntime: () => worldInfoSelectorRuntime,
});
export {
    getWorldInfoWorkbenchSelectedEntryUid,
    setWorldInfoSelectionBlocked,
    setWorldInfoOperationListener,
    getWorldInfoWorkbenchEntrySummaries,
    getWorldInfoWorkbenchEntryDetail,
    getWorldInfoReactPanelState,
};


export async function showWorldEditor(name: any) {
    if (!name) {
        await hideWorldEditor();
        return;
    }

    await selectWorldInfoEditorName(name);
}

const { setWorldInfoButtonClass, checkEmbeddedWorld, importEmbeddedWorldInfo, onWorldInfoChange } = (createWorldInfoReferenceUi as (...args: any[]) => any)({ characters, accountStorage, callGenericPopup, POPUP_TYPE, Popup, t, convertCharacterBook, getSanitizedFilename, saveWorldInfo, updateWorldInfoList: (...args: any[]) => (updateWorldInfoList as (...a: any[]) => any)(...args), persistEmbeddedWorldLink: (...args: any[]) => getWorldInfoShell().persistEmbeddedWorldLink(...args), getWorldInfoShell, selectWorldInfoEditorName, setWorldInfoGlobalActiveNames });
export { setWorldInfoButtonClass, checkEmbeddedWorld, importEmbeddedWorldInfo, onWorldInfoChange };
const { updateWorldInfoList, flushDeletedWorldsFromUI } = createWorldInfoBookSync({ getRequestHeaders, getSelectedWorldInfoEditorName, getWorldInfoWorkbenchSession, hideWorldEditor, setWorldInfoButtonClass, getCurrentShellMenuType, saveCharacterDebounced, saveSettingsDebounced });
export { updateWorldInfoList, flushDeletedWorldsFromUI };

async function hideWorldEditor() {
    await getWorldInfoWorkbenchSession().selectWorldName('');
    await publishReactWorldInfoPanelSnapshot();
}

export function sortWorldInfoEntries(data: any, { customSort = null } = {}) {
    const resolvedCustomSort = customSort ?? resolveWorldInfoSortOption(getWorldInfoWorkbenchSession().getSortValue());

    return (domainSortWorldInfoEntries as (...args: any[]) => any)(data, {
        customSort: resolvedCustomSort,
        getSearchScore: (uid: any) => getWorldInfoFilter().getScore(FILTER_TYPES.WORLD_INFO_SEARCH, uid),
    });
}

const { duplicateWorldInfoEntry, deleteWorldInfoEntry, newWorldInfoEntryDefinition, newWorldInfoEntryTemplate, createWorldInfoEntry } = createWorldInfoEntryCommands({ getFreeWorldEntryUid: (...args: any[]) => getFreeWorldEntryUid(...args), Popup, t, escapeHtml });
export { duplicateWorldInfoEntry, deleteWorldInfoEntry, newWorldInfoEntryDefinition, newWorldInfoEntryTemplate, createWorldInfoEntry };

export async function saveWorldInfo(name: any, data: any, _immediately = false) {
    return worldInfoRepository.save(name, data);
}

const runWorldInfoDestructiveOperation = (names: any, operation: any, blockedResult: any) => getWorldInfoWorkbenchSession().runDestructiveOperation(names, operation, blockedResult);
const { renameWorldInfo, deleteWorldInfo, deleteWorldInfoUnlocked, getFreeWorldEntryUid, getFreeWorldName, createNewWorldInfo, assignLorebookToChat, moveWorldInfoEntry, charUpdatePrimaryWorld, charUpdateAddAuxWorld, charSetAuxWorlds } = createWorldInfoBookCommands({
    runDestructiveOperation: runWorldInfoDestructiveOperation,
    isWorldInfoDeletionBlocked: (name: any) => {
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
export async function openWorldInfoEditor(worldName: any) {
    console.log(`Opening lorebook for ${worldName}`);
    if (!world_names?.includes(worldName)) {
        console.warn(`Lorebook '${worldName}' is not available in the world list.`);
        return false;
    }
    if (!await selectWorldInfoEditorName(worldName)) return false;
    const worldInfoEl = document.querySelector<HTMLElement>('#WorldInfo');
    if (!(worldInfoEl?.dataset.drawerOpen === 'true' || worldInfoEl?.classList.contains('openDrawer'))) {
        await getWorldInfoShell().openWorldInfoPanel();
    }
    return true;
}

export const initWorldInfo = createWorldInfoPanelUi({
    characters, checkEmbeddedWorld, openWorldInfoEditor, importEmbeddedWorldInfo, saveCharacterDebounced, addLongPressEvent, assignLorebookToChat, t, isWorldInfoImportBusy, importWorldInfoFiles, DragAndDropHandler, getFreeWorldName, Popup, createNewWorldInfo,
});

// Created without touching the shell during circular module evaluation.
// Both React surfaces subscribe to the same lazily resolved session.
export const worldInfoSelectorRuntime = createWorldInfoSelectorRuntime({
    getSession: getWorldInfoWorkbenchSession,
    selectWorldInfoEditorName,
    getSelectedWorldInfoEditorName,
    setWorldInfoGlobalActiveNames,
    getWorldInfoShell,
});

function getWorldInfoReactCommands() {
    return createWorkspacePanelCommandPort({
        commands: {
            selectWorld: (worldIndex: any) => selectWorldInfoEditorIndex(worldIndex),
            applySearchQuery: (searchQuery: any) => applyWorldInfoSearchQuery(searchQuery),
            applySortOption: (sortValue: any) => applyWorldInfoSortOption(sortValue),
            setGlobalWorlds: (names: any) => setWorldInfoGlobalActiveNames(names),
            createEntry: () => createWorldInfoEntryFromEditor(),
            createWorld: () => promptToCreateWorldInfo(),
            importWorld: () => requestWorldInfoImportSelection(),
            exportWorld: () => exportCurrentWorldInfo(),
            renameWorld: () => renameCurrentWorldInfo(),
            duplicateWorld: () => duplicateCurrentWorldInfo(),
            deleteWorld: () => deleteCurrentWorldInfo(),
            refreshWorld: () => refreshCurrentWorldInfoEditor(),
            openEntry: (uid: any) => selectWorldInfoWorkbenchEntry(uid),
            setSelectionBlocked: (guard: any) => setWorldInfoSelectionBlocked(guard),
            setOperationListener: (listener: any) => setWorldInfoOperationListener(listener),
            updateEntryFields: (uid: any, fields: any, worldName: any) => updateWorldInfoWorkbenchEntryFields(uid, fields, worldName),
            clearSelectedEntry: () => selectWorldInfoWorkbenchEntry(''),
            setScanDepth: (depth: any) => updateWorldInfoScanDepth(depth),
            backfillMemos: () => backfillWorldInfoMemosFromWorkbench(),
            applyCurrentSorting: () => promptApplyWorldInfoCurrentSorting(),
            bulkDeleteEntries: (uids: any) => bulkDeleteWorldInfoEntries(uids),
            bulkSetEntriesEnabled: (uids: any, enabled: any) => bulkSetWorldInfoEntriesEnabled(uids, enabled),
            moveOrCopyEntry: (uid: any) => promptMoveOrCopyWorldInfoEntry(uid),
        },
        shouldRemount: shouldRemountWorldInfoCommand,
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
    return createWorkspaceShellPanelResult('worldInfo', worldInfoMount);
}
