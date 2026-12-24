import toastr from '../notifications.ts';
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
} from './workspace-characters.ts';
import { charactersOwner, selectCharacterById, setMenuType, setCharacterId } from './lifecycle-ports.ts';
import DOMPurify from 'dompurify';
import { humanizedDateTime, favsToHotswap } from '../dom/RossAscends-mods.ts';
import { power_user, sortEntitiesList, applyCharacterSortSelection, fuzzySearchWorldInfo } from '../settings/power-user.ts';
import { debounce, delay, flashHighlight, cancelDebounce } from '../utils/index.ts';
import { importFromExternalUrl, findChar } from '../utils/utils.ts';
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
} from '../tags/index.ts';
import { FILTER_STATES, FILTER_TYPES, entitiesFilter, initializeEntitiesFilter, isFilterState } from './filters.ts';
import { t, translate } from '../i18n/runtime.ts';
import { characterGroupOverlay, initializeCharacterGroupOverlay } from './bulk-edit/BulkEditOverlay.ts';
import { preserveNeutralChat, restoreNeutralChat } from '../chat/neutral-state.ts';
import { Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup } from '../dialogs/popup.ts';
import { chat_metadata } from '../../stores/chat-store.ts';
import { accountStorage } from '../account-storage.ts';
import { event_types, eventSource } from '../events.ts';
import {
    duplicateCharacter as duplicateCharacterInLifecycle,
    installCharacterReadPorts,
    runCharacterNavigation,
    selectRightMenuWithAnimation,
} from './character-lifecycle-service.ts';
import { registerCharacterTagsShellContext } from '../tags/shell-context.ts';
import { clearChat, shouldPreserveCharacterChatTarget, prepareChatTransition, printMessages } from '../chat/chat-ops-service.ts';
import { createCharacterListLifecycle } from './list-state.ts';
import {
    CHARACTER_LIST_PAGE_SIZE_OPTIONS,
    createCharacterBulkDeletePagePlan,
    createCharacterDeleteReconcilePlan,
    createCharacterListEntitySnapshot,
    createCharacterListPageRenderPlan,
    getCharacterListPageEntities,
    shouldSuppressCharacterDeleteListReprintState,
} from './list-render-state.ts';
import { parseCharacterLibraryFetchResponse } from './query-helpers.ts';
import { getRequestHeaders } from '../request-context.ts';
import { markPerfInteractionMetric } from '../workspace-perf-hooks.ts';
import { saveSettingsDebounced } from '../settings/runtime.ts';
import { resetChatStateWithOptions } from '../chat/session-runtime.ts';
import { authoringCharacterOperations, openCharacterFilePicker } from './authoring-runtime.ts';
import { createCharacterLibraryPanelBridge, createCharacterLibraryToolbarState } from './library-toolbar-state.ts';
import { createCharacterLibraryRuntimeDom } from './library-runtime-dom.ts';
import { createCharacterLibraryPublicationState } from './library-publication-state.ts';
import { createCharacterListShell } from './library-list-shell.ts';
import { getCurrentUserHandle } from '../user.ts';
import { createCharacterLibrarySearchPerf } from './library-search-perf.ts';
import { toSafeString } from '../utils/string.ts';

type AnyRecord = Record<string, any>;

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
        fuzzySearchWorldInfo: (...args: Parameters<typeof fuzzySearchWorldInfo>) => fuzzySearchWorldInfo(...args),
        findChar: (...args: Parameters<typeof findChar>) => findChar(...args),
        Popup,
        POPUP_TYPE,
        POPUP_RESULT,
        callGenericPopup: (...args: Parameters<typeof callGenericPopup>) => callGenericPopup(...args),
        saveSettingsDebounced: (...args: any[]) => (saveSettingsDebounced as (...a: any[]) => any)(...args),
        printCharactersDebounced: (...args: any[]) => (printCharactersDebounced as (...a: any[]) => any)(...args),
        buildAvatarList: (...args: any[]) => buildAvatarList(args[0], args[1], args[2]),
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

let characterLibraryExternalImport: AnyRecord | null = null;

const runtimeDom = createCharacterLibraryRuntimeDom({
    documentObject: document,
    globalObject: globalThis,
    updateToolbarStateOwner: (...args: any[]) => updateCharacterLibraryToolbarStateOwner(...args),
    syncToolbarState: () => syncReactCharacterLibraryToolbarState(),
    externalImportPort: {
        get: () => characterLibraryExternalImport,
        set: (value: AnyRecord | null) => { characterLibraryExternalImport = value; },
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
    getCharacterCardTagId: String,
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
        totalCount: (shellState.currentCharacterListEntitySnapshot as AnyRecord | null)?.total,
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
    if (characterGroupOverlay && !characterGroupOverlay.stateChangeCallbacks.includes(syncReactCharacterLibraryToolbarState)) {
        characterGroupOverlay.stateChangeCallbacks.push(syncReactCharacterLibraryToolbarState);
    }
}

let importFlashTimeout: ReturnType<typeof setTimeout> | undefined;

/** The debounce timeout used for printing. debounce_timeout.quick: 100 ms */
export const DEFAULT_PRINT_TIMEOUT = debounce_timeout.quick;

/**
 * Prints the character list in a debounced fashion without blocking, with a delay of 100 milliseconds.
 */
export const printCharactersDebounced = debounce(() => { printCharacters(false); }, DEFAULT_PRINT_TIMEOUT);

export function installCharacterLibraryFilter() {
    initializeEntitiesFilter(printCharactersDebounced);
}

/** Checks the state of the current search, and adds/removes the search sorting option accordingly */
function verifyCharactersSearchSortRule() {
    const searchTerm = entitiesFilter.getFilterData(FILTER_TYPES.SEARCH);
    const selector = document.getElementById('emberdesk-react-character-sort') as HTMLSelectElement | null;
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
    sanitizeName: (name: unknown) => DOMPurify.sanitize(toSafeString(name ?? '')),
    fallbackChat: (name: string) => `${name} - ${humanizedDateTime()}`,
    parseList: parseCharacterLibraryFetchResponse,
});

export const { fetchAllCharactersDataOnly } = characterQueries;

function preserveLoadedCharacterChat(character: AnyRecord) {
    const activeCharacter = this_chid !== undefined ? characters[Number(this_chid)] : undefined;
    // Preserve the requested target until its metadata has loaded successfully.
    if (activeCharacter && activeCharacter.avatar === character.avatar
        && (chat_metadata.integrity || shouldPreserveCharacterChatTarget(activeCharacter.avatar, activeCharacter.chat))) {
        character.chat = activeCharacter.chat;
    }
}

const characterListLifecycle = createCharacterListLifecycle({
    getAccount: getCurrentUserHandle,
    getCharacters: () => characters,
    getActiveAvatar: () => this_chid !== undefined ? characters[Number(this_chid)]?.avatar : null,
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
    replaceCharacters: (nextCharacters: AnyRecord[]) => charactersOwner.replaceCharacters(nextCharacters),
    removeCharacters: (deletedAvatars: string[]) => charactersOwner.removeCharactersByAvatar(deletedAvatars),
    clearState: () => charactersOwner.clearCharacters(),
    isRealtimeRefreshBlocked: () => Boolean(characterGroupOverlay?.isRealtimeRefreshBlocked),
    warnOverflow: () => Popup.show.text(t`Character data length limit reached`, t`To resolve this, set "performance.lazyLoadCharacters" to "true" in config.jsonc and restart the server.`),
});

export function publishCharacterLibrarySnapshot(snapshot: any) {
    return characterListLifecycle.publish(snapshot);
}

export function installCharacterReadRuntime() {
    installCharacterReadPorts({
        readCharacter: (avatar: string) => characterQueries.readCharacter(avatar),
        refreshCharacters: (...args: any[]) => characterListLifecycle.refresh(...args),
        startRealtime: characterListLifecycle.startRealtime,
        preserveLoadedCharacterChat,
        replaceCharacterAt: (index: number, character: AnyRecord) => charactersOwner.replaceCharacterAt(index, character),
        getCharacters: () => characters,
        warnCharacterMissingFromList: (avatar: string) => toastr.error(t`Character ${avatar} not found in the list`, t`Error`, { timeOut: 5000, preventDuplicates: true }),
    });
}

export { duplicateCharacterInLifecycle as duplicateCharacter };

export function buildAvatarList(
    block: Element | null,
    entities: Parameters<typeof authoringCharacterOperations.buildAvatarList>[1],
    { templateId = 'inline_avatar_template', empty = true, interactable = false, highlightFavs = true } = {},
) {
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
    saveSettings: (...args: any[]) => saveSettingsDebounced(...args),
    notifyChatChanged: () => eventSource.emit(event_types.CHAT_CHANGED, getCurrentChatId()),
    recordDuration: (duration: number) => markPerfInteractionMetric('removeCharacterFromUIMs', duration),
});

const measureCharacterSearchForPerf = createCharacterLibrarySearchPerf({
    documentObject: document,
    eventSource,
    pageLoadedEvent: event_types.CHARACTER_PAGE_LOADED,
    get entitiesFilter() { return entitiesFilter as { setFilterData: (type: unknown, value: string, immediate: boolean) => void }; },
    searchFilterType: FILTER_TYPES.SEARCH,
    printCharacters,
    performanceObject: performance,
    timerFunctions: globalThis,
});

export function writeImportFlashTimeout(value: ReturnType<typeof setTimeout> | undefined) {
    importFlashTimeout = value;
}

export function writeCurrentCharacterListEntitySnapshot(value: AnyRecord | null) {
    (shellState as AnyRecord).currentCharacterListEntitySnapshot = value;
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
