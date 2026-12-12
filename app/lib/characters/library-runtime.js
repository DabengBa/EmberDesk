import toastr from '/scripts/notifications.js';
import { publishCharacterLibraryPanelProps, clearCharacterLibraryPanelProps } from '/react/login/workspace/character-library-panel.js';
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
import { DOMPurify } from '/lib.js';
import { humanizedDateTime, favsToHotswap } from '/scripts/RossAscends-mods.js';
import { power_user, sortEntitiesList, applyCharacterSortSelection } from '/scripts/power-user.js';
import { debounce, delay, flashHighlight, importFromExternalUrl, cancelDebounce } from '/scripts/utils.js';
import { debounce_timeout, default_avatar } from '/scripts/constants.js';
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
} from '/scripts/tags.js';
import { FILTER_STATES, FILTER_TYPES, entitiesFilter, initializeEntitiesFilter, isFilterState } from '/scripts/filters.js';
import { t, translate } from '/scripts/i18n.js';
import { getCharacterCardTagId } from '/scripts/deferred-panel-replays.js';
import { characterGroupOverlay, initializeCharacterGroupOverlay } from '/scripts/BulkEditOverlay.js';
import { preserveNeutralChat, restoreNeutralChat } from '/scripts/chats.js';
import { Popup } from '/scripts/popup.js';
import { chat_metadata } from '/react/login/workspace/chat-state.js';
import { accountStorage } from '/scripts/util/AccountStorage.js';
import { event_types, eventSource } from '/scripts/events.js';
import {
    duplicateCharacter as duplicateCharacterInLifecycle,
    installCharacterReadPorts,
    runCharacterNavigation,
    selectRightMenuWithAnimation,
} from '/scripts/character-lifecycle-service.js';
import { registerCharacterTagsShellContext } from '/scripts/character-tags-shell-context.js';
import { clearChat, shouldPreserveCharacterChatTarget, prepareChatTransition, printMessages } from '/scripts/chat-ops-service.js';
import { createCharacterListLifecycle } from '/scripts/character-list-state.js';
import {
    CHARACTER_LIST_PAGE_SIZE_OPTIONS,
    createCharacterBulkDeletePagePlan,
    createCharacterDeleteReconcilePlan,
    createCharacterListEntitySnapshot,
    createCharacterListPageRenderPlan,
    getCharacterListPageEntities,

    shouldSuppressCharacterDeleteListReprintState,
} from '/scripts/character-list-render-state.js';
import { parseCharacterLibraryFetchResponse } from '/scripts/character-library-query-helpers.js';
import { getRequestHeaders } from '/scripts/request-context.js';
import { markPerfInteractionMetric } from '../workspace-perf-hooks.js';
import { saveSettingsDebounced } from '../settings/runtime.js';
import { resetChatStateWithOptions } from '../chat/session-runtime.js';
import { authoringCharacterOperations, openCharacterFilePicker } from './authoring-runtime.js';

export function installCharacterTags() {
    registerCharacterTagsShellContext({
        state: {
            get characters() { return characters; },
            get this_chid() { return this_chid; },
            get menu_type() { return menu_type; },
            get entitiesFilter() { return entitiesFilter; },
            get DEFAULT_PRINT_TIMEOUT() { return DEFAULT_PRINT_TIMEOUT; },
        },
        saveSettingsDebounced: (...args) => saveSettingsDebounced(...args),
        printCharactersDebounced: (...args) => printCharactersDebounced(...args),
        buildAvatarList: (...args) => buildAvatarList(...args),
        resetCharacterSearch: () => applyCharacterLibrarySearch(''),
    });
}

const characterLibraryToolbarState = {
    searchQuery: '',
    sortValue: '0:::',
    hasSearchQuery: false,
    hasSortValue: false,
};

function getCharacterLibrarySortOptionValue(option, index) {
    const source = option?.dataset ?? option ?? {};
    const field = source.field ?? '';
    const order = source.order ?? '';
    const rule = source.rule ?? '';
    return `${index}:${field}:${order}:${rule}`;
}

/**
 * Canonical character-library ordering choices, in the legacy display order.
 * The React toolbar receives these from the snapshot; they never come from the
 * select element itself, which would make the snapshot depend on its own output.
 */
function getCanonicalCharacterLibrarySortDefinitions() {
    return [
        { field: 'search', order: 'desc', rule: '', label: 'Search', temporary: true },
        { field: 'name', order: 'asc', rule: '', label: 'A-Z' },
        { field: 'name', order: 'desc', rule: '', label: 'Z-A' },
        { field: 'create_date', order: 'desc', rule: '', label: 'Newest' },
        { field: 'create_date', order: 'asc', rule: '', label: 'Oldest' },
        { field: 'fav', order: 'desc', rule: 'boolean', label: 'Favorites' },
        { field: 'date_last_chat', order: 'desc', rule: '', label: 'Recent' },
        { field: 'chat_size', order: 'desc', rule: '', label: 'Most chats' },
        { field: 'chat_size', order: 'asc', rule: '', label: 'Least chats' },
        { field: 'data_size', order: 'desc', rule: '', label: 'Most tokens' },
        { field: 'data_size', order: 'asc', rule: '', label: 'Least tokens' },
        { field: 'name', order: 'random', rule: '', label: 'Random' },
    ];
}

function getCharacterLibrarySortOptions() {
    // Compatibility contexts only provide a DOM owner; the live runtime always
    // has canonical settings and derives options from them instead.
    if (typeof power_user === 'undefined' || typeof entitiesFilter === 'undefined') {
        return Array.from(document.querySelectorAll('#emberdesk-react-character-sort option')).map((option, index) => ({
            value: getCharacterLibrarySortOptionValue(option, index),
            label: option.textContent ?? '',
            hidden: option.hidden,
        }));
    }

    const hasSearchTerm = Boolean(entitiesFilter.getFilterData(FILTER_TYPES.SEARCH));
    return getCanonicalCharacterLibrarySortDefinitions().map((definition, index) => ({
        value: getCharacterLibrarySortOptionValue(definition, index),
        label: translate(definition.label),
        hidden: Boolean(definition.temporary) && !hasSearchTerm,
    }));
}

function getSelectedCharacterLibrarySortValue() {
    if (typeof power_user === 'undefined' || typeof entitiesFilter === 'undefined') {
        const selector = /** @type {HTMLSelectElement|null} */ (document.getElementById('emberdesk-react-character-sort'));
        if (!selector) {
            return '0:::';
        }

        const selectedOption = selector.selectedOptions?.[0] ?? selector.options?.[selector.selectedIndex] ?? selector.options?.[0];
        const selectedIndex = Array.from(selector.options).indexOf(selectedOption);
        return getCharacterLibrarySortOptionValue(selectedOption, Math.max(selectedIndex, 0));
    }

    const definitions = getCanonicalCharacterLibrarySortDefinitions();
    if (entitiesFilter.getFilterData(FILTER_TYPES.SEARCH)) {
        return getCharacterLibrarySortOptionValue(definitions[0], 0);
    }

    const expectedField = String(power_user.sort_field ?? 'name');
    const expectedOrder = String(power_user.sort_order ?? 'asc');
    const expectedRule = String(power_user.sort_rule ?? '');
    const index = definitions.findIndex(definition => !definition.temporary
        && definition.field === expectedField
        && definition.order === expectedOrder
        && String(definition.rule ?? '') === expectedRule);
    const resolvedIndex = index >= 0 ? index : 1;
    return getCharacterLibrarySortOptionValue(definitions[resolvedIndex], resolvedIndex);
}

function updateCharacterLibraryToolbarStateOwner({ searchQuery, sortValue } = {}) {
    if (searchQuery !== undefined) {
        characterLibraryToolbarState.searchQuery = String(searchQuery ?? '');
        characterLibraryToolbarState.hasSearchQuery = true;
    }

    if (sortValue !== undefined) {
        characterLibraryToolbarState.sortValue = String(sortValue ?? '0:::');
        characterLibraryToolbarState.hasSortValue = true;
    }
}

function getCharacterLibraryToolbarSearchQuery() {
    if (!characterLibraryToolbarState.hasSearchQuery) {
        updateCharacterLibraryToolbarStateOwner({
            searchQuery: entitiesFilter.getFilterData(FILTER_TYPES.SEARCH),
        });
    }

    return characterLibraryToolbarState.searchQuery;
}

function getCharacterLibraryToolbarSortValue() {
    if (!characterLibraryToolbarState.hasSortValue) {
        updateCharacterLibraryToolbarStateOwner({
            sortValue: getSelectedCharacterLibrarySortValue(),
        });
    }

    return characterLibraryToolbarState.sortValue;
}

function applyCharacterLibrarySearch(searchQuery) {
    updateCharacterLibraryToolbarStateOwner({ searchQuery });
    const normalizedQuery = String(searchQuery ?? '');
    const input = document.getElementById('emberdesk-react-character-search');
    if (input instanceof HTMLInputElement && input.value !== normalizedQuery) {
        input.value = normalizedQuery;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    globalThis.__emberDeskCharacterLibrarySearchCommand?.(normalizedQuery);
    void syncReactCharacterLibraryToolbarState();
}

let characterLibraryExternalImport = null;

function openCharacterLibraryExternalImportDialog() {
    if (characterLibraryExternalImport?.open) return;
    const previousFocus = document.activeElement;
    const close = () => {
        if (!characterLibraryExternalImport?.open) return;
        characterLibraryExternalImport = null;
        void syncReactCharacterLibraryToolbarState();
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
    const fail = error => {
        close();
        console.error('Could not open external import:', error);
        toastr.error(t`Import failed`);
    };
    const importLink = async url => {
        try {
            return await importFromExternalUrl(url, { showDownloadErrors: false });
        } catch (error) {
            fail(error);
            return 'failed';
        }
    };
    characterLibraryExternalImport = {
        open: true,
        importLink,
        close,
        openFilePicker: () => {
            close();
            openCharacterFilePicker();
        },
    };
    try {
        void syncReactCharacterLibraryToolbarState();
    } catch (error) {
        fail(error);
    }
}

function getReactCharacterLibraryPanelBridge() {
    return globalThis.__emberDeskCharacterLibraryPanelBridge ??= {
        onSelectCharacter(id) {
            void selectCharacterById(Number(id));
        },
        onOpenFolder(id) {
            chooseBogusFolder(null, String(id));
        },
        onBackFolder() {
            chooseBogusFolder(null, 'back');
        },
        onClearFilters() {
            onClearAllFiltersClick(entitiesFilter);
        },
        onBulkToggleCharacter(id, checked) {
            const row = document.getElementById(`CharID${id}`) || document.querySelector(`.character_select[data-chid="${CSS.escape(String(id))}"]`);
            if (!(row instanceof HTMLElement) || !characterGroupOverlay) {
                return;
            }
            const isSelected = characterGroupOverlay.selectedCharacters?.some?.(value => String(value) === String(id));
            if (Boolean(checked) !== Boolean(isSelected)) {
                characterGroupOverlay.toggleSingleCharacter(row);
            }
        },
        onCreateCharacter: () => runCharacterNavigation('create'),
        openCharacterFilePicker,
        openExternalCharacterImport: openCharacterLibraryExternalImportDialog,
        applySearchQuery(searchQuery) {
            const normalizedQuery = String(searchQuery ?? '');
            const searchState = globalThis.__emberDeskCharacterLibrarySearchState;
            if (searchState?.query === normalizedQuery && !searchState.force) {
                return;
            }
            updateCharacterLibraryToolbarStateOwner({ searchQuery: normalizedQuery });
            globalThis.__emberDeskCharacterLibrarySearchState = { query: normalizedQuery, force: true };
            const input = document.getElementById('emberdesk-react-character-search');
            const status = document.querySelector('[data-character-library-command="search-status"]');
            globalThis.__emberDeskCharacterLibrarySearchCommand?.(normalizedQuery);
            input?.setAttribute('aria-busy', 'true');
            if (status) status.hidden = false;
            void syncReactCharacterLibraryToolbarState();
        },
        applySortOption(sortValue) {
            const [indexToken] = String(sortValue).split(':');
            const optionIndex = Number(indexToken);
            const definitions = getCanonicalCharacterLibrarySortDefinitions();
            if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= definitions.length) {
                return;
            }

            const selected = definitions[optionIndex];
            updateCharacterLibraryToolbarStateOwner({
                sortValue: getCharacterLibrarySortOptionValue(selected, optionIndex),
            });
            applyCharacterSortSelection({ field: selected.field, order: selected.order, rule: selected.rule });
        },
        toggleBulkEdit() {
            if (!characterGroupOverlay) {
                return;
            }
            if (document.getElementById('rm_print_characters_block')?.classList.contains('bulk_select')) {
                characterGroupOverlay.browseState();
            } else {
                characterGroupOverlay.selectState();
            }
        },
        selectAllInBulkMode() {
            if (!characterGroupOverlay) {
                return;
            }
            const selectedCharacterIds = Array.isArray(characterGroupOverlay.selectedCharacters)
                ? characterGroupOverlay.selectedCharacters
                : [];
            const pageCharacterIds = (currentCharacterListEntitySnapshot?.entities ?? currentCharacterListPageEntities)
                .filter(entity => entity?.type === 'character')
                .map(entity => Number(entity.id))
                .filter(Number.isFinite);
            if (pageCharacterIds.length === 0) {
                return;
            }

            const isSelected = (id) => selectedCharacterIds.some(selectedId => String(selectedId) === String(id));
            const hasUnselectedCharacter = pageCharacterIds.some(id => !isSelected(id));
            if (hasUnselectedCharacter) {
                for (const id of pageCharacterIds) {
                    if (!isSelected(id)) {
                        selectedCharacterIds.push(id);
                    }
                }
            } else {
                const pageCharacterIdSet = new Set(pageCharacterIds);
                const retainedCharacterIds = selectedCharacterIds.filter(id => !pageCharacterIdSet.has(Number(id)));
                selectedCharacterIds.splice(0, selectedCharacterIds.length, ...retainedCharacterIds);
            }
            characterGroupOverlay.updateSelectedCount();
            void syncReactCharacterLibraryToolbarState();
        },
        deleteSelectedInBulkMode() {
            if (characterGroupOverlay?.selectedCharacters?.length) {
                void characterGroupOverlay.handleContextMenuDelete();
            }
        },
        editTagsInBulkMode() {
            if (characterGroupOverlay?.selectedCharacters?.length) {
                void characterGroupOverlay.handleContextMenuTag();
            }
        },
        setCharacterListPage(page) {
            void requestCharacterListPage(page);
        },
        setCharacterListPageSize(pageSize) {
            const nextSize = Math.max(Number(pageSize) || per_page_default, 1);
            if (!CHARACTER_LIST_PAGE_SIZE_OPTIONS.includes(nextSize)) {
                return;
            }
            accountStorage.setItem('Characters_PerPage', String(nextSize));
            void requestCharacterListPage(1);
        },
        cycleTagFilter(tagId) {
            cycleCharacterTagFilterState(String(tagId), entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        setTagFilter(tagId, nextState) {
            setCharacterTagFilterState(String(tagId), String(nextState ?? ''), entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        clearTagFilter(tagId) {
            setCharacterTagFilterState(String(tagId), FILTER_STATES.UNDEFINED.key, entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        clearAllTagFilters() {
            onClearAllFiltersClick(entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
        openTagManager() {
            void openCharacterTagManager();
        },
        runTagFilterAction(tagId) {
            runCharacterTagFilterAction(String(tagId), entitiesFilter);
            void syncReactCharacterLibraryToolbarState();
        },
    };
}

function getCharacterLibraryEntityTags(entityId) {
    const tagKey = getTagKeyForEntity(entityId);
    if (tagKey == null || !Array.isArray(tag_map[tagKey])) {
        return [];
    }

    return tag_map[tagKey]
        .map(id => tags.find(tag => tag.id === id))
        .filter(Boolean)
        .sort(compareTagsForSort)
        .map(tag => ({
            id: getCharacterCardTagId(tag.id),
            name: String(tag.name ?? ''),
            hiddenOnCard: Boolean(tag.is_hidden_on_character_card),
            forceVisible: isBogusFolder(tag) || Boolean(tag.filter_state && !isFilterState(tag.filter_state, FILTER_STATES.UNDEFINED)),
        }));
}

function enrichCharacterLibraryPageEntities(pageEntities) {
    return (Array.isArray(pageEntities) ? pageEntities : []).map(entity => {
        if (entity?.type === 'tag' && entity.item) {
            const folderType = entity.item.folder_type;
            return {
                ...entity,
                folderIconClass: folderType ? undefined : 'fa-folder',
                folderColor: entity.item.color,
                folderColor2: entity.item.color2,
            };
        }
        if (entity?.type === 'character' && entity.item) {
            const item = entity.item;
            let avatarUrl = default_avatar;
            if (item.avatar && item.avatar !== 'none') {
                try {
                    avatarUrl = getThumbnailUrl('avatar', item.avatar);
                } catch {
                    avatarUrl = item.avatar;
                }
            }
            return {
                ...entity,
                item: {
                    ...item,
                    avatarUrl,
                },
                tags: getCharacterLibraryEntityTags(entity.id),
                auxFieldName: 'character_version',
                showAvatarUrl: false,
            };
        }
        return entity;
    });
}

function createCharacterLibraryPanelStateSnapshot({ listElement, pageEntities, renderPlan, currentPage, pageSize }) {
    const bulkMode = document.getElementById('rm_print_characters_block')?.classList.contains('bulk_select') ?? false;
    const selectedCharacterIds = Array.isArray(characterGroupOverlay?.selectedCharacters)
        ? characterGroupOverlay.selectedCharacters.slice()
        : [];

    return {
        currentPage,
        pageSize,
        pageEntities: enrichCharacterLibraryPageEntities(currentCharacterListEntitySnapshot?.entities ?? pageEntities),
        paginationElement: document.getElementById('rm_print_characters_pagination'),
        renderPlan: {
            ...renderPlan,
            emptyText: renderPlan.showEmptyBlock ? ((entitiesFilter?.hasAnyFilter?.() ? 'No matching characters' : 'Here be dragons')) : undefined,
            emptyMessage: renderPlan.showEmptyBlock
                ? (entitiesFilter?.hasAnyFilter?.()
                    ? (entitiesFilter.getFilterData?.(FILTER_TYPES.SEARCH)
                        ? 'Clear search or filters to show the full list.'
                        : 'Clear filters to show the full list.')
                    : 'There are no items to display.')
                : undefined,
            showClearFilters: Boolean(renderPlan.showEmptyBlock && entitiesFilter?.hasAnyFilter?.()),
        },
        estimatedRowHeight: 72,
        scrollElement: listElement,
        bulkMode,
        selectedCharacterIds,
        activeCharacterId: this_chid,
    };
}

function createCharacterLibraryToolbarStateSnapshot() {
    return {
        searchQuery: getCharacterLibraryToolbarSearchQuery(),
        resultCount: currentCharacterListEntitySnapshot?.total ?? 0,
        sortValue: getCharacterLibraryToolbarSortValue(),
        sortOptions: getCharacterLibrarySortOptions(),
        isBulkEdit: document.getElementById('rm_print_characters_block')?.classList.contains('bulk_select') ?? false,
        bulkSelectedCount: characterGroupOverlay?.selectedCharacters?.length ?? 0,
        tagControlsElement: document.querySelector('#charListFixedTop .rm_tag_controls'),
        tagFilters: createCharacterTagFilterViewState(entitiesFilter),
        extensionButtonsElement: document.getElementById('rm_buttons_container'),
    };
}

function publishCharacterLibraryState(state) {
    const listElement = document.getElementById('rm_print_characters_block');
    const panelBridge = getReactCharacterLibraryPanelBridge();
    if (state) {
        state.scrollElement ??= listElement;
        state.paginationElement ??= document.getElementById('rm_print_characters_pagination');
        if (listElement) {
            listElement.dataset.reactCharacterLibraryOwner = 'react';
        }
    }

    publishCharacterLibraryPanelProps({
        panel: state ?? null,
        toolbar: createCharacterLibraryToolbarStateSnapshot(),
        panelBridge,
        toolbarBridge: panelBridge,
        externalImport: characterLibraryExternalImport,
    });
    if (state) {
        return true;
    }
    return false;
}

export async function syncReactCharacterLibraryToolbarState() {
    const listElement = document.getElementById('rm_print_characters_block');
    const pageEntities = Array.isArray(currentCharacterListPageEntities)
        ? currentCharacterListPageEntities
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
        totalCount: currentCharacterListEntitySnapshot?.total,
    }) : null;
    return publishCharacterLibraryState(panelState);
}

function renderCharacterListPageReact(state) {
    return publishCharacterLibraryState(state);
}

const characterListEntities = createCharacterListEntities({
    get characters() { return characters; },
    get tags() { return tags; },
    isBogusFolder,
    compareTagsForSort,
    filterByTagState,
    sortEntitiesList,
    get entitiesFilter() { return entitiesFilter; },
    characterToEntity,
    tagToEntity,
});

const getEntitiesList = characterListEntities.getEntitiesList;

const characterShellState = {
    get saveCharactersPage() { return saveCharactersPage; },
    set saveCharactersPage(value) { saveCharactersPage = value; },
    get isCharacterDeleteReconcileInProgress() { return isCharacterDeleteReconcileInProgress; },
    set isCharacterDeleteReconcileInProgress(value) { isCharacterDeleteReconcileInProgress = value; },
    get characterDeleteReconcileGeneration() { return characterDeleteReconcileGeneration; },
    set characterDeleteReconcileGeneration(value) { characterDeleteReconcileGeneration = value; },
    get currentCharacterListPageEntities() { return currentCharacterListPageEntities; },
    set currentCharacterListPageEntities(value) { currentCharacterListPageEntities = value; },
    get currentCharacterListEntitySnapshot() { return currentCharacterListEntitySnapshot; },
    set currentCharacterListEntitySnapshot(value) { currentCharacterListEntitySnapshot = value; },
};

const per_page_default = 50;

const characterListPublication = createCharacterListPublication({
    get characters() { return characters; },
    get entitiesFilter() { return entitiesFilter; },
    getState: () => characterShellState,
    getDeleteState: () => ({
        isDeleteInProgress: isCharacterDeleteReconcileInProgress,
        currentGeneration: characterDeleteReconcileGeneration,
    }),
    accountStorage,
    pageSizeOptions: CHARACTER_LIST_PAGE_SIZE_OPTIONS,
    defaultPageSize: per_page_default,
    delay,
    verifySearchSort: verifyCharactersSearchSortRule,
    printTagFilters: () => printTagFilters(tag_filter_type.character),
    applyTagsOnCharacterSelect,
    createEntitySnapshot: createCharacterListEntitySnapshot,
    getEntitiesList,
    getPageEntities: getCharacterListPageEntities,
    createPageRenderPlan: createCharacterListPageRenderPlan,
    createBulkDeletePagePlan: createCharacterBulkDeletePagePlan,
    createDeleteReconcilePlan: createCharacterDeleteReconcilePlan,
    shouldSuppressReprint: shouldSuppressCharacterDeleteListReprintState,
    getPanelState: createCharacterLibraryPanelStateSnapshot,
    renderPanel: renderCharacterListPageReact,
    emit: () => eventSource.emit(event_types.CHARACTER_PAGE_LOADED),
    afterRender: () => favsToHotswap(),
    afterPrint: () => { void syncReactCharacterLibraryToolbarState(); },
    getListElement: () => document.getElementById('rm_print_characters_block'),
    isBogusFolderOpen,
});

const {
    printCharacters,
    requestCharacterListPage,
    renderCharacterListPage,
    getCharacterListCurrentPage,
    getCharacterListCurrentPageSize,
    reconcileCharacterListAfterDelete,
} = characterListPublication;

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

let saveCharactersPage = 0;

let isCharacterDeleteReconcileInProgress = false;

let characterDeleteReconcileGeneration = 0;

let currentCharacterListPageEntities = [];

let currentCharacterListEntitySnapshot = null;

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
export async function duplicateCharacter(options) {
    return duplicateCharacterInLifecycle(options);
}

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

async function measureCharacterSearchForPerf(query) {
    const listElement = document.querySelector('#rm_print_characters_block');
    if (!listElement) {
        throw new Error('Character list element is unavailable.');
    }

    const searchInput = document.getElementById('emberdesk-react-character-search');
    const searchStatus = document.querySelector('[data-character-library-command="search-status"]');
    const normalizedQuery = String(query ?? '');
    const startedAt = performance.now();
    const pageLoadedPromise = new Promise(resolve => {
        let settled = false;
        const listener = () => {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            eventSource.removeListener(event_types.CHARACTER_PAGE_LOADED, listener);
            resolve(performance.now());
        };
        const timer = setTimeout(() => {
            if (settled) {
                return;
            }
            settled = true;
            eventSource.removeListener(event_types.CHARACTER_PAGE_LOADED, listener);
            resolve(null);
        }, 5000);
        eventSource.on(event_types.CHARACTER_PAGE_LOADED, listener);
    });

    if (searchInput) {
        searchInput.value = normalizedQuery;
        searchInput.setAttribute('aria-busy', 'true');
    }
    if (searchStatus) searchStatus.hidden = false;

    entitiesFilter.setFilterData(FILTER_TYPES.SEARCH, normalizedQuery, true);
    await printCharacters(false);
    const pageLoadedAt = await pageLoadedPromise;

    searchInput?.setAttribute('aria-busy', 'false');
    if (searchStatus) searchStatus.hidden = true;
    const busyClearedAt = performance.now();

    return {
        browserMs: performance.now() - startedAt,
        path: null,
        serverTiming: null,
        payload: {
            query: normalizedQuery,
            renderedCharacterCount: listElement.querySelectorAll('.character_select').length,
            busyCleared: true,
            pageLoaded: pageLoadedAt !== null,
            metrics: {
                filterInputToBusyClearMs: busyClearedAt - startedAt,
                filterInputToPageLoadedMs: pageLoadedAt === null ? null : pageLoadedAt - startedAt,
            },
        },
    };
}

export function writeImportFlashTimeout(value) {
    importFlashTimeout = value;
}

export function writeCurrentCharacterListEntitySnapshot(value) {
    currentCharacterListEntitySnapshot = value;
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
