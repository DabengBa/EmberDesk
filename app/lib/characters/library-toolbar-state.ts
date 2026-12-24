import { toSafeString } from '../utils/string.ts';
type AnyRecord = Record<string, any>;

interface SortDefinition {
    field: string;
    order: string;
    rule: string;
    label: string;
    temporary?: boolean;
}

function formatSortOptionValue(option: AnyRecord | null | undefined, index: number) {
    const source = option?.dataset ?? option ?? {};
    return `${index}:${source.field ?? ''}:${source.order ?? ''}:${source.rule ?? ''}`;
}

function canonicalSortDefinitions(): SortDefinition[] {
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

/**
 * Creates the toolbar preference state and canonical sort helpers.
 */
export function createCharacterLibraryToolbarState(ports: AnyRecord) {
    const characterLibraryToolbarState = {
        searchQuery: '',
        sortValue: '0:::',
        hasSearchQuery: false,
        hasSortValue: false,
    };

    function updateOwner({ searchQuery, sortValue }: { searchQuery?: unknown; sortValue?: unknown } = {}) {
        if (searchQuery !== undefined) {
            characterLibraryToolbarState.searchQuery = toSafeString(searchQuery ?? '');
            characterLibraryToolbarState.hasSearchQuery = true;
        }

        if (sortValue !== undefined) {
            characterLibraryToolbarState.sortValue = toSafeString(sortValue ?? '0:::');
            characterLibraryToolbarState.hasSortValue = true;
        }
    }

    function getSortOptions() {
        if (typeof ports.powerUser === 'undefined' || typeof ports.entitiesFilter === 'undefined') {
            return Array.from(ports.documentObject.querySelectorAll('#emberdesk-react-character-sort option') as NodeListOf<HTMLOptionElement>).map((option, index) => ({
                value: formatSortOptionValue(option, index),
                label: option.textContent ?? '',
                hidden: option.hidden,
            }));
        }

        const hasSearchTerm = Boolean(ports.entitiesFilter.getFilterData(ports.filterTypes.SEARCH));
        return canonicalSortDefinitions().map((definition, index) => ({
            value: formatSortOptionValue(definition, index),
            label: ports.translate(definition.label),
            hidden: Boolean(definition.temporary) && !hasSearchTerm,
        }));
    }

    function getSelectedSortValue() {
        if (typeof ports.powerUser === 'undefined' || typeof ports.entitiesFilter === 'undefined') {
            const selector = ports.documentObject.getElementById('emberdesk-react-character-sort') as HTMLSelectElement | null;
            if (!selector) return '0:::';
            const selectedOption = selector.selectedOptions?.[0] ?? selector.options?.[selector.selectedIndex] ?? selector.options?.[0];
            const selectedIndex = Array.from(selector.options).indexOf(selectedOption);
            return formatSortOptionValue(selectedOption, Math.max(selectedIndex, 0));
        }

        const definitions = canonicalSortDefinitions();
        if (ports.entitiesFilter.getFilterData(ports.filterTypes.SEARCH)) {
            return formatSortOptionValue(definitions[0], 0);
        }

        const expectedField = String(ports.powerUser.sort_field ?? 'name');
        const expectedOrder = String(ports.powerUser.sort_order ?? 'asc');
        const expectedRule = String(ports.powerUser.sort_rule ?? '');
        const index = definitions.findIndex(definition => !definition.temporary
            && definition.field === expectedField
            && definition.order === expectedOrder
            && String(definition.rule ?? '') === expectedRule);
        const resolvedIndex = index >= 0 ? index : 1;
        return formatSortOptionValue(definitions[resolvedIndex], resolvedIndex);
    }

    return {
        state: characterLibraryToolbarState,
        updateOwner,
        getSearchQuery: () => {
            if (!characterLibraryToolbarState.hasSearchQuery) {
                updateOwner({ searchQuery: ports.entitiesFilter.getFilterData(ports.filterTypes.SEARCH) });
            }
            return characterLibraryToolbarState.searchQuery;
        },
        getSortValue: () => {
            if (!characterLibraryToolbarState.hasSortValue) {
                updateOwner({ sortValue: getSelectedSortValue() });
            }
            return characterLibraryToolbarState.sortValue;
        },
        getSortOptionValue: formatSortOptionValue,
        getSortDefinitions: canonicalSortDefinitions,
        getSortOptions,
        getSelectedSortValue,
    };
}

function createNavigationBridgeCommands(ports: AnyRecord) {
    const {
        documentObject, cssObject, overlay, entitiesFilterBridge, updateToolbarStateOwner,
        syncToolbarState, selectCharacterByIdFn, chooseBogusFolderFn, clearAllFiltersFn,
        openFilePicker, openExternalDialog, globalObject,
    } = ports;

    return {
        onSelectCharacter(id: string | number) {
            void selectCharacterByIdFn(Number(id));
        },
        onOpenFolder(id: string | number) {
            chooseBogusFolderFn(null, String(id));
        },
        onBackFolder() {
            chooseBogusFolderFn(null, 'back');
        },
        onClearFilters() {
            clearAllFiltersFn(entitiesFilterBridge);
        },
        onBulkToggleCharacter(id: string | number, checked: boolean) {
            const row = documentObject.getElementById(`CharID${id}`)
                || documentObject.querySelector(`.character_select[data-chid="${cssObject.escape(String(id))}"]`);
            if (!(row instanceof globalObject.HTMLElement) || !overlay) {
                return;
            }
            const isSelected = overlay.selectedCharacters?.some?.((value: unknown) => String(value) === String(id));
            if (Boolean(checked) !== Boolean(isSelected)) {
                overlay.toggleSingleCharacter(row);
            }
        },
        onCreateCharacter: () => ports.runCharacterNavigation('create'),
        openCharacterFilePicker: openFilePicker,
        openExternalCharacterImport: openExternalDialog,
        applySearchQuery(searchQuery: unknown) {
            const normalizedQuery = toSafeString(searchQuery ?? '');
            const searchState = globalObject.__emberDeskCharacterLibrarySearchState;
            if (searchState?.query === normalizedQuery && !searchState.force) {
                return;
            }
            updateToolbarStateOwner({ searchQuery: normalizedQuery });
            globalObject.__emberDeskCharacterLibrarySearchState = { query: normalizedQuery, force: true };
            const input = documentObject.getElementById('emberdesk-react-character-search');
            const status = documentObject.querySelector('[data-character-library-command="search-status"]') as HTMLElement | null;
            globalObject.__emberDeskCharacterLibrarySearchCommand?.(normalizedQuery);
            input?.setAttribute('aria-busy', 'true');
            if (status) status.hidden = false;
            void syncToolbarState();
        },
        applySortOption(sortValue: unknown) {
            const optionIndex = Number(String(sortValue).split(':')[0]);
            const definitions = ports.sortDefinitionsForApply();
            if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= definitions.length) {
                return;
            }

            const selected = definitions[optionIndex];
            updateToolbarStateOwner({ sortValue: ports.sortOptionValue(selected, optionIndex) });
            ports.applyCharacterSortSelectionFn({ field: selected.field, order: selected.order, rule: selected.rule });
        },
    };
}

function createBulkBridgeCommands(ports: AnyRecord) {
    const { documentObject, overlay, syncToolbarState, currentEntities, currentSnapshot } = ports;

    return {
        toggleBulkEdit() {
            if (!overlay) {
                return;
            }
            if (documentObject.getElementById('rm_print_characters_block')?.classList.contains('bulk_select')) {
                overlay.browseState();
            } else {
                overlay.selectState();
            }
        },
        selectAllInBulkMode() {
            if (!overlay) {
                return;
            }
            const selectedCharacterIds: Array<string | number> = Array.isArray(overlay.selectedCharacters) ? overlay.selectedCharacters : [];
            const pageCharacterIds: number[] = (currentSnapshot()?.entities ?? currentEntities())
                .filter((entity: AnyRecord) => entity?.type === 'character')
                .map((entity: AnyRecord) => Number(entity.id))
                .filter(Number.isFinite);
            if (pageCharacterIds.length === 0) {
                return;
            }

            const isSelected = (id: number) => selectedCharacterIds.some(selectedId => String(selectedId) === String(id));
            if (pageCharacterIds.some(id => !isSelected(id))) {
                for (const id of pageCharacterIds) {
                    if (!isSelected(id)) selectedCharacterIds.push(id);
                }
            } else {
                const pageCharacterIdSet = new Set(pageCharacterIds);
                const retainedCharacterIds = selectedCharacterIds.filter(id => !pageCharacterIdSet.has(Number(id)));
                selectedCharacterIds.splice(0, selectedCharacterIds.length, ...retainedCharacterIds);
            }
            overlay.updateSelectedCount();
            void syncToolbarState();
        },
        deleteSelectedInBulkMode() {
            if (overlay?.selectedCharacters?.length) {
                void overlay.handleContextMenuDelete();
            }
        },
        editTagsInBulkMode() {
            if (overlay?.selectedCharacters?.length) {
                void overlay.handleContextMenuTag();
            }
        },
    };
}

function createListBridgeCommands(ports: AnyRecord) {
    const {
        syncToolbarState, requestPage, pageSizeOptions, accountStorageBridge, perPageDefault,
        entitiesFilterBridge, filterStates, setTagFilterStateFn, cycleTagFilterStateFn,
        openCharacterTagManagerFn, runTagFilterActionFn, clearAllFiltersFn,
    } = ports;

    return {
        setCharacterListPage(page: number | string) {
            void requestPage(page);
        },
        setCharacterListPageSize(pageSize: number | string) {
            const nextSize = Math.max(Number(pageSize) || perPageDefault, 1);
            if (!pageSizeOptions.includes(nextSize)) {
                return;
            }
            accountStorageBridge.setItem('Characters_PerPage', String(nextSize));
            void requestPage(1);
        },
        cycleTagFilter(tagId: string | number) {
            cycleTagFilterStateFn(String(tagId), entitiesFilterBridge);
            void syncToolbarState();
        },
        setTagFilter(tagId: string | number, nextState: unknown) {
            setTagFilterStateFn(String(tagId), toSafeString(nextState ?? ''), entitiesFilterBridge);
            void syncToolbarState();
        },
        clearTagFilter(tagId: string | number) {
            setTagFilterStateFn(String(tagId), filterStates.UNDEFINED.key, entitiesFilterBridge);
            void syncToolbarState();
        },
        clearAllTagFilters() {
            clearAllFiltersFn(entitiesFilterBridge);
            void syncToolbarState();
        },
        openTagManager() {
            void openCharacterTagManagerFn();
        },
        runTagFilterAction(tagId: string | number) {
            runTagFilterActionFn(String(tagId), entitiesFilterBridge);
            void syncToolbarState();
        },
    };
}

export function createCharacterLibraryPanelBridge(ports: AnyRecord) {
    const globalObject: AnyRecord = ports.globalObject;
    return globalObject.__emberDeskCharacterLibraryPanelBridge ??= {
        ...createNavigationBridgeCommands(ports),
        ...createBulkBridgeCommands(ports),
        ...createListBridgeCommands(ports),
    };
}
