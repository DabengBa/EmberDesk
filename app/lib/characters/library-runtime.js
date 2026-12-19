import toastr from '../../compat/workspace-notifications.js';
import { publishCharacterLibraryPanelProps, clearCharacterLibraryPanelProps } from './library-panel-store.ts';
import {
    characters,
    this_chid,
    menu_type,
    getThumbnailUrl,
    characterToEntity,
    tagToEntity,
    createCharacterListEntities,
    createCharacterListPublication,
    getCurrentChatId,
    updateCharacterSearchSort,
    createCharacterQueries,
    createCharacterDeleteReconciliation,
} from '/react/login/workspace/characters.js';
import { charactersOwner, selectCharacterById, setMenuType, setCharacterId } from './lifecycle-ports.js';
import DOMPurify from 'dompurify';
import { humanizedDateTime, favsToHotswap } from '../dom/RossAscends-mods.js';
import { power_user, sortEntitiesList, applyCharacterSortSelection, fuzzySearchWorldInfo } from '../settings/power-user.js';
import { debounce, delay, flashHighlight, cancelDebounce } from '../utils/index.ts';
import { importFromExternalUrl, findChar } from '../utils/utils.js';
import { debounce_timeout, default_avatar } from '../constants.ts';
import {
    tag_map,
    tags,
    filterByTagState,
    isBogusFolder,
    isBogusFolderOpen,
    chooseBogusFolder,
    printTagFilters,
    createCharacterTagFilterViewState,
    cycleCharacterTagFilterState,
    setCharacterTagFilterState,
    onClearAllFiltersClick,
    openCharacterTagManager,
    runCharacterTagFilterAction,
    getTagKeyForEntity,
    tag_filter_type,
    compareTagsForSort,
    applyTagsOnCharacterSelect,
} from '../tags/index.js';
import { FILTER_STATES, FILTER_TYPES, entitiesFilter, initializeEntitiesFilter, isFilterState } from './filters.js';
import { t, translate } from '../i18n/runtime.ts';
import { getCharacterCardTagId } from '/scripts/deferred-panel-replays.js';
import { characterGroupOverlay, initializeCharacterGroupOverlay } from './bulk-edit/BulkEditOverlay.js';
import { preserveNeutralChat, restoreNeutralChat } from '../chat/neutral-state.ts';
import { Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup } from '../dialogs/popup.js';
import { chat_metadata } from '/react/login/workspace/chat-state.js';
import { accountStorage } from '../account-storage.ts';
import { event_types, eventSource } from '../events.ts';
import {
    duplicateCharacter as duplicateCharacterInLifecycle,
    installCharacterReadPorts,
    runCharacterNavigation,
    selectRightMenuWithAnimation,
} from './character-lifecycle-service.js';
import { registerCharacterTagsShellContext } from '../tags/shell-context.js';
import { clearChat, shouldPreserveCharacterChatTarget, prepareChatTransition, printMessages } from '../chat/chat-ops-service.js';
import { createCharacterListLifecycle } from './list-state.ts';
import {
    CHARACTER_LIST_PAGE_SIZE_OPTIONS,
    createCharacterBulkDeletePagePlan,
    createCharacterDeleteReconcilePlan,
    createCharacterListEntitySnapshot,
    createCharacterListPageRenderPlan,
    getCharacterListPageEntities,

    shouldSuppressCharacterDeleteListReprintState,
} from './list-render-state.js';
import { parseCharacterLibraryFetchResponse } from './query-helpers.ts';
import { getRequestHeaders } from '../request-context.ts';
import { markPerfInteractionMetric } from '../workspace-perf-hooks.js';
import { saveSettingsDebounced } from '../settings/runtime.js';
import { resetChatStateWithOptions } from '../chat/session-runtime.js';
import { authoringCharacterOperations, openCharacterFilePicker } from './authoring-runtime.js';
import { createCharacterLibraryPanelBridge } from './library-toolbar-state.js';
import { createCharacterLibraryRuntimeDom } from './library-runtime-dom.js';
import { createCharacterLibraryToolbarState } from './library-toolbar-state.js';
import { createCharacterLibraryPublicationState } from './library-publication-state.js';
import { createCharacterListShell } from './library-list-shell.js';
import { getCurrentUserHandle } from '../user.ts';
import { createCharacterLibrarySearchPerf } from './library-search-perf.js';

export function installCharacterTags() {
    registerCharacterTagsShellContext({
        state: {
            get characters() { return characters; },
            get this_chid() { return this_chid; },
            get menu_type() { return menu_type; },
            get entitiesFilter() { return entitiesFilter; },
            get DEFAULT_PRINT_TIMEOUT() { return DEFAULT_PRINT_TIMEOUT; },
            get power_user() { return power_user; },
        },
        fuzzySearchWorldInfo: (...args) => fuzzySearchWorldInfo(...args),
        findChar: (...args) => findChar(...args),
        Popup,
        POPUP_TYPE,
        POPUP_RESULT,
        callGenericPopup: (...args) => callGenericPopup(...args),
        saveSettingsDebounced: (...args) => saveSettingsDebounced(...args),
        printCharactersDebounced: (...args) => printCharactersDebounced(...args),
        buildAvatarList: (...args) => buildAvatarList(...args),
        resetCharacterSearch: () => applyCharacterLibrarySearch(''),
    });
}

const {
    updateOwner: updateCharacterLibraryToolbarStateOwner,
    getSearchQuery: getCharacterLibraryToolbarSearchQuery,
    getSortValue: getCharacterLibraryToolbarSortValue,
    getSortOptionValue: getCharacterLibrarySortOptionValue,
    getSortDefinitions: getCanonicalCharacterLibrarySortDefinitions,
    getSortOptions: getCharacterLibrarySortOptions,
    getSelectedSortValue: getSelectedCharacterLibrarySortValue,
} = createCharacterLibraryToolbarState({
    get powerUser() { return power_user; },
    get entitiesFilter() { return entitiesFilter; },
    filterTypes: FILTER_TYPES,
    translate,
    documentObject: document,
});

let characterLibraryExternalImport = null;

const runtimeDom = createCharacterLibraryRuntimeDom({
    documentObject: document,
    globalObject: globalThis,
    updateToolbarStateOwner: (...args) => updateCharacterLibraryToolbarStateOwner(...args),
    syncToolbarState: () => syncReactCharacterLibraryToolbarState(),
    externalImportPort: {
        get: () => characterLibraryExternalImport,
        set: value => { characterLibraryExternalImport = value; },
    },
    toastr,
    t,
    importFromExternalUrl,
    openCharacterFilePicker,
    getTagMap: () => tag_map,
    getTags: () => tags,
    getTagKeyForEntity,
    isBogusFolder,
    isFilterState,
    filterStates: FILTER_STATES,
    filterTypes: FILTER_TYPES,
    compareTagsForSort,
    getCharacterCardTagId,
    defaultAvatar: default_avatar,
    getThumbnailUrl,
    get overlay() { return characterGroupOverlay; },
    currentSnapshot: () => shellState.currentCharacterListEntitySnapshot,
    getActiveCharacterId: () => this_chid,
    getToolbarSearchQuery: () => getCharacterLibraryToolbarSearchQuery(),
    getToolbarSortValue: () => getCharacterLibraryToolbarSortValue(),
    getSortOptions: () => getCharacterLibrarySortOptions(),
    createCharacterTagFilterViewState,
    publishPanelProps: publishCharacterLibraryPanelProps,
    getPanelBridge: () => getReactCharacterLibraryPanelBridge(),
    get entitiesFilter() { return entitiesFilter; },
});

const {
    applyCharacterLibrarySearch,
    openCharacterLibraryExternalImportDialog,
    createPanelStateSnapshot: createCharacterLibraryPanelStateSnapshot,
    publishCharacterLibraryState,
} = runtimeDom;

function getReactCharacterLibraryPanelBridge() {
    return createCharacterLibraryPanelBridge({
        globalObject: globalThis,
        documentObject: document,
        cssObject: CSS,
        get overlay() { return characterGroupOverlay; },
        entitiesFilterBridge: entitiesFilter,
        filterStates: FILTER_STATES,
        sortDefinitionsForApply: getCanonicalCharacterLibrarySortDefinitions,
        sortOptionValue: getCharacterLibrarySortOptionValue,
        updateToolbarStateOwner: updateCharacterLibraryToolbarStateOwner,
        syncToolbarState: syncReactCharacterLibraryToolbarState,
        applyCharacterSortSelectionFn: applyCharacterSortSelection,
        selectCharacterByIdFn: selectCharacterById,
        chooseBogusFolderFn: chooseBogusFolder,
        clearAllFiltersFn: onClearAllFiltersClick,
        openFilePicker: openCharacterFilePicker,
        openExternalDialog: openCharacterLibraryExternalImportDialog,
        runCharacterNavigation: runCharacterNavigation,
        requestPage: requestCharacterListPage,
        pageSizeOptions: CHARACTER_LIST_PAGE_SIZE_OPTIONS,
        accountStorageBridge: accountStorage,
        currentEntities: () => shellState.currentCharacterListPageEntities,
        currentSnapshot: () => shellState.currentCharacterListEntitySnapshot,
        setTagFilterStateFn: setCharacterTagFilterState,
        cycleTagFilterStateFn: cycleCharacterTagFilterState,
        openCharacterTagManagerFn: openCharacterTagManager,
        runTagFilterActionFn: runCharacterTagFilterAction,
        perPageDefault: per_page_default,
    });
}

export async function syncReactCharacterLibraryToolbarState() {
    const listElement = document.getElementById('rm_print_characters_block');
    const pageEntities = Array.isArray(shellState.currentCharacterListPageEntities)
        ? shellState.currentCharacterListPageEntities
        : [];
    const panelState = listElement ? createCharacterLibraryPanelStateSnapshot({
        listElement,
        pageEntities,
        renderPlan: createCharacterListPageRenderPlan({
            pageEntities,
            includeBackBlock: Boolean(typeof isBogusFolderOpen === 'function' && isBogusFolderOpen()),
            totalCharacters: Array.isArray(characters) ? characters.length : 0,
            hasActiveFilter: Boolean(entitiesFilter?.hasAnyFilter?.()),
        }),
        currentPage: getCharacterListCurrentPage(),
        pageSize: getCharacterListCurrentPageSize(),
        totalCount: shellState.currentCharacterListEntitySnapshot?.total,
    }) : null;
    return publishCharacterLibraryState(panelState);
}

const shellState = createCharacterListShell();
const per_page_default = 50;

const {
    getEntitiesList,
    characterShellState,
    printCharacters,
    requestCharacterListPage,
    getCharacterListCurrentPage,
    getCharacterListCurrentPageSize,
    reconcileCharacterListAfterDelete,
} = createCharacterLibraryPublicationState({
    getCharacters: () => characters,
    getTags: () => tags,
    isBogusFolder,
    compareTagsForSort,
    filterByTagState,
    sortEntitiesList,
    get entitiesFilter() { return entitiesFilter; },
    characterToEntity,
    tagToEntity,
    shellState,
    createCharacterListEntities,
    createCharacterListPublication,
    accountStorage,
    pageSizeOptions: CHARACTER_LIST_PAGE_SIZE_OPTIONS,
    defaultPageSize: per_page_default,
    delay,
    verifySearchSort: verifyCharactersSearchSortRule,
    printTagFilters: () => printTagFilters(tag_filter_type.character),
    applyTagsOnCharacterSelect,
    createEntitySnapshot: createCharacterListEntitySnapshot,
    getPageEntities: getCharacterListPageEntities,
    createPageRenderPlan: createCharacterListPageRenderPlan,
    createBulkDeletePagePlan: createCharacterBulkDeletePagePlan,
    createDeleteReconcilePlan: createCharacterDeleteReconcilePlan,
    shouldSuppressReprint: shouldSuppressCharacterDeleteListReprintState,
    getPanelState: createCharacterLibraryPanelStateSnapshot,
    renderPanel: publishCharacterLibraryState,
    emit: () => eventSource.emit(event_types.CHARACTER_PAGE_LOADED),
    afterRender: () => favsToHotswap(),
    afterPrint: () => { void syncReactCharacterLibraryToolbarState(); },
    getListElement: () => document.getElementById('rm_print_characters_block'),
    isBogusFolderOpen,
});

function resetCharacterLibraryPanelForPerf() {
    const listElement = document.getElementById('rm_print_characters_block');
    if (!listElement) {
        throw new Error('Character list element is unavailable.');
    }

    clearCharacterLibraryPanelProps();
}

export function installCharacterGroupOverlay() {
    initializeCharacterGroupOverlay();
    if (!characterGroupOverlay.stateChangeCallbacks.includes(syncReactCharacterLibraryToolbarState)) {
        characterGroupOverlay.stateChangeCallbacks.push(syncReactCharacterLibraryToolbarState);
    }
}

let importFlashTimeout;

/** @type {debounce_timeout} The debounce timeout used for printing. debounce_timeout.quick: 100 ms */
export const DEFAULT_PRINT_TIMEOUT = debounce_timeout.quick;

/**
 * Prints the character list in a debounced fashion without blocking, with a delay of 100 milliseconds.
 * Use this function instead of a direct `printCharacters()` whenever the reprinting of the character list is not the primary focus.
 *
 * The printing will also always reprint all filter options of the global list, to keep them up to date.
 */
export const printCharactersDebounced = debounce(() => { printCharacters(false); }, DEFAULT_PRINT_TIMEOUT);

export function installCharacterLibraryFilter() {
    initializeEntitiesFilter(printCharactersDebounced);
}

/** Checks the state of the current search, and adds/removes the search sorting option accordingly */
function verifyCharactersSearchSortRule() {
    const searchTerm = entitiesFilter.getFilterData(FILTER_TYPES.SEARCH);
    const selector = /** @type {HTMLSelectElement|null} */ (document.getElementById('emberdesk-react-character-sort'));
    if (updateCharacterSearchSort(selector, searchTerm, { field: power_user.sort_field, order: power_user.sort_order })) {
        if (selector) flashHighlight(selector);
    }

    // Keep the late-mount legacy update call, but the React owner value now
    // comes from canonical settings rather than from the select's options.
    updateCharacterLibraryToolbarStateOwner({ sortValue: getSelectedCharacterLibrarySortValue() });
    void syncReactCharacterLibraryToolbarState();
}

const characterQueries = createCharacterQueries({
    getHeaders: getRequestHeaders,
    sanitizeName: name => DOMPurify.sanitize(name),
    fallbackChat: name => `${name} - ${humanizedDateTime()}`,
    parseList: parseCharacterLibraryFetchResponse,
});

export const { fetchAllCharactersDataOnly } = characterQueries;

function preserveLoadedCharacterChat(character) {
    const activeCharacter = characters[this_chid];
    // Preserve the requested target until its metadata has loaded successfully.
    if (activeCharacter?.avatar === character.avatar
        && (chat_metadata.integrity || shouldPreserveCharacterChatTarget(activeCharacter.avatar, activeCharacter.chat))) {
        character.chat = activeCharacter.chat;
    }
}

const characterListLifecycle = createCharacterListLifecycle({
    getAccount: getCurrentUserHandle,
    getCharacters: () => characters,
    getActiveAvatar: () => this_chid !== undefined ? characters[this_chid]?.avatar : null,
    preserveLoadedCharacterChat,
    prepareChatTransition: () => prepareChatTransition(),
    warnMissingActive: () => Popup.show.text(t`ERROR: The active character is no longer available.`, t`The page will be refreshed to prevent data loss. Press "OK" to continue.`),
    reload: () => location.reload(),
    setCharacterId,
    publishSnapshotEvent: () => document.dispatchEvent(new Event('emberdesk:character-library-snapshot')),
    selectCharacterById,
    printCharacters,
    reconcileAfterDelete: reconcileCharacterListAfterDelete,
    markMetric: markPerfInteractionMetric,
    fetchSnapshot: fetchAllCharactersDataOnly,
    replaceCharacters: nextCharacters => charactersOwner.replaceCharacters(nextCharacters),
    removeCharacters: deletedAvatars => charactersOwner.removeCharactersByAvatar(deletedAvatars),
    clearState: () => charactersOwner.clearCharacters(),
    isRealtimeRefreshBlocked: () => characterGroupOverlay.isRealtimeRefreshBlocked,
    warnOverflow: () => Popup.show.text(t`Character data length limit reached`, t`To resolve this, set "performance.lazyLoadCharacters" to "true" in config.jsonc and restart the server.`),
});

export function publishCharacterLibrarySnapshot(snapshot) {
    return characterListLifecycle.publish(snapshot);
}

export function installCharacterReadRuntime() {
    installCharacterReadPorts({
        readCharacter: avatar => characterQueries.readCharacter(avatar),
        refreshCharacters: (...args) => characterListLifecycle.refresh(...args),
        startRealtime: characterListLifecycle.startRealtime,
        preserveLoadedCharacterChat,
        replaceCharacterAt: (index, character) => charactersOwner.replaceCharacterAt(index, character),
        getCharacters: () => characters,
        getCharacterId: () => this_chid,
        warnCharacterMissingFromList: avatar => toastr.error(t`Character ${avatar} not found in the list`, t`Error`, { timeOut: 5000, preventDuplicates: true }),
    });
}

/**
 * Duplicates a character.
 * @param {object} [options={}] - Options
 * @param {string} [options.avatar] - Avatar key of the character to duplicate. Uses current character if not provided.
 * @param {boolean} [options.silent=false] - Whether to skip the confirmation popup
 * @returns {Promise<string>} The avatar key of the duplicated character, or empty string if cancelled/failed
 */
export { duplicateCharacterInLifecycle as duplicateCharacter };

export function buildAvatarList(block, entities, { templateId = 'inline_avatar_template', empty = true, interactable = false, highlightFavs = true } = {}) {
    return authoringCharacterOperations.buildAvatarList(block, entities, { templateId, empty, interactable, highlightFavs });
}

function select_rm_characters() {
    const doFullRefresh = menu_type === 'characters';
    setMenuType('characters');
    selectRightMenuWithAnimation('rm_characters_block');
    printCharacters(doFullRefresh);
}

/**
 * Function to delete a character from UI after character deletion API success.
 * It manages necessary UI changes such as closing advanced editing popup, unsetting
 * panel, removing deleted characters from the in-memory list, and reprinting the list.
 * It also ensures to save the settings after all the operations.
 */
const removeCharacterFromUI = createCharacterDeleteReconciliation({
    captureList: () => createCharacterListEntitySnapshot(getEntitiesList({ doFilter: true })),
    markPendingDeletion: characterListLifecycle.markPendingDeletion,
    cancelListRender: () => cancelDebounce(printCharactersDebounced),
    preserveNeutralChat,
    clearChat,
    closeEditorAndResetChat: () => {
        document.getElementById('character_cross')?.click();
        resetChatStateWithOptions({ clearCharacters: false });
        document.querySelectorAll('#rm_button_selected_ch > h2').forEach(heading => { heading.textContent = ''; });
    },
    restoreNeutralChat,
    reconcile: characterListLifecycle.reconcileAfterDelete,
    printMessages,
    saveSettings: (...args) => saveSettingsDebounced(...args),
    notifyChatChanged: () => eventSource.emit(event_types.CHAT_CHANGED, getCurrentChatId()),
    recordDuration: duration => markPerfInteractionMetric('removeCharacterFromUIMs', duration),
});

const measureCharacterSearchForPerf = createCharacterLibrarySearchPerf({
    documentObject: document,
    eventSource,
    pageLoadedEvent: event_types.CHARACTER_PAGE_LOADED,
    get entitiesFilter() { return entitiesFilter; },
    searchFilterType: FILTER_TYPES.SEARCH,
    printCharacters,
    performanceObject: performance,
    timerFunctions: globalThis,
});

export function writeImportFlashTimeout(value) {
    importFlashTimeout = value;
}

export function writeCurrentCharacterListEntitySnapshot(value) {
    shellState.currentCharacterListEntitySnapshot = value;
}

export {
    applyCharacterLibrarySearch,
    getEntitiesList,
    characterShellState,
    per_page_default,
    printCharacters,
    requestCharacterListPage,
    resetCharacterLibraryPanelForPerf,
    importFlashTimeout,
    select_rm_characters,
    removeCharacterFromUI,
    measureCharacterSearchForPerf,
};
