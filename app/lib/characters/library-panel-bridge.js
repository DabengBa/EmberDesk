function createNavigationBridgeCommands(ports) {
    const {
        documentObject, cssObject, overlay, entitiesFilterBridge, updateToolbarStateOwner,
        syncToolbarState, selectCharacterByIdFn, chooseBogusFolderFn, clearAllFiltersFn,
        openFilePicker, openExternalDialog, globalObject,
    } = ports;

    return {
        onSelectCharacter(id) {
            void selectCharacterByIdFn(Number(id));
        },
        onOpenFolder(id) {
            chooseBogusFolderFn(null, String(id));
        },
        onBackFolder() {
            chooseBogusFolderFn(null, 'back');
        },
        onClearFilters() {
            clearAllFiltersFn(entitiesFilterBridge);
        },
        onBulkToggleCharacter(id, checked) {
            const row = documentObject.getElementById(`CharID${id}`)
                || documentObject.querySelector(`.character_select[data-chid="${cssObject.escape(String(id))}"]`);
            if (!(row instanceof globalObject.HTMLElement) || !overlay) {
                return;
            }
            const isSelected = overlay.selectedCharacters?.some?.(value => String(value) === String(id));
            if (Boolean(checked) !== Boolean(isSelected)) {
                overlay.toggleSingleCharacter(row);
            }
        },
        onCreateCharacter: () => ports.runCharacterNavigation('create'),
        openCharacterFilePicker: openFilePicker,
        openExternalCharacterImport: openExternalDialog,
        applySearchQuery(searchQuery) {
            const normalizedQuery = String(searchQuery ?? '');
            const searchState = globalObject.__emberDeskCharacterLibrarySearchState;
            if (searchState?.query === normalizedQuery && !searchState.force) {
                return;
            }
            updateToolbarStateOwner({ searchQuery: normalizedQuery });
            globalObject.__emberDeskCharacterLibrarySearchState = { query: normalizedQuery, force: true };
            const input = documentObject.getElementById('emberdesk-react-character-search');
            const status = documentObject.querySelector('[data-character-library-command="search-status"]');
            globalObject.__emberDeskCharacterLibrarySearchCommand?.(normalizedQuery);
            input?.setAttribute('aria-busy', 'true');
            if (status) status.hidden = false;
            void syncToolbarState();
        },
        applySortOption(sortValue) {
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

function createBulkBridgeCommands(ports) {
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
            const selectedCharacterIds = Array.isArray(overlay.selectedCharacters) ? overlay.selectedCharacters : [];
            const pageCharacterIds = (currentSnapshot()?.entities ?? currentEntities())
                .filter(entity => entity?.type === 'character')
                .map(entity => Number(entity.id))
                .filter(Number.isFinite);
            if (pageCharacterIds.length === 0) {
                return;
            }

            const isSelected = id => selectedCharacterIds.some(selectedId => String(selectedId) === String(id));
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

function createListBridgeCommands(ports) {
    const {
        syncToolbarState, requestPage, pageSizeOptions, accountStorageBridge, perPageDefault,
        entitiesFilterBridge, filterStates, setTagFilterStateFn, cycleTagFilterStateFn,
        openCharacterTagManagerFn, runTagFilterActionFn, clearAllFiltersFn,
    } = ports;

    return {
        setCharacterListPage(page) {
            void requestPage(page);
        },
        setCharacterListPageSize(pageSize) {
            const nextSize = Math.max(Number(pageSize) || perPageDefault, 1);
            if (!pageSizeOptions.includes(nextSize)) {
                return;
            }
            accountStorageBridge.setItem('Characters_PerPage', String(nextSize));
            void requestPage(1);
        },
        cycleTagFilter(tagId) {
            cycleTagFilterStateFn(String(tagId), entitiesFilterBridge);
            void syncToolbarState();
        },
        setTagFilter(tagId, nextState) {
            setTagFilterStateFn(String(tagId), String(nextState ?? ''), entitiesFilterBridge);
            void syncToolbarState();
        },
        clearTagFilter(tagId) {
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
        runTagFilterAction(tagId) {
            runTagFilterActionFn(String(tagId), entitiesFilterBridge);
            void syncToolbarState();
        },
    };
}

/**
 * Builds the cached command bridge consumed by the React character-library
 * panel and toolbar. All shell access is injected so the owner stays isolated.
 * @param {object} ports Injected shell state and commands.
 * @returns {object} The shared panel/toolbar bridge.
 */
export function createCharacterLibraryPanelBridge(ports) {
    const globalObject = ports.globalObject;
    return globalObject.__emberDeskCharacterLibraryPanelBridge ??= {
        ...createNavigationBridgeCommands(ports),
        ...createBulkBridgeCommands(ports),
        ...createListBridgeCommands(ports),
    };
}
