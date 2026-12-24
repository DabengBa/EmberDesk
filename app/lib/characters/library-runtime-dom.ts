import { toSafeString } from '../utils/string.ts';
type AnyRecord = Record<string, any>;

function createToolbarDomCommands(ports: AnyRecord) {
    const doc: Document = ports.documentObject;
    const globalObject: AnyRecord = ports.globalObject;

    function applySearch(searchQuery: unknown) {
        ports.updateToolbarStateOwner({ searchQuery });
        const normalizedQuery = toSafeString(searchQuery ?? '');
        const input = doc.getElementById('emberdesk-react-character-search') as HTMLInputElement | null;
        if (input && input instanceof globalObject.HTMLInputElement && input.value !== normalizedQuery) {
            input.value = normalizedQuery;
            input.dispatchEvent(new globalObject.Event('input', { bubbles: true }));
        }
        globalObject.__emberDeskCharacterLibrarySearchCommand?.(normalizedQuery);
        void ports.syncToolbarState();
    }

    function openExternalDialog() {
        const externalImportPort = ports.externalImportPort;
        if (externalImportPort.get()?.open) return;
        const previousFocus = doc.activeElement;
        const close = () => {
            if (!externalImportPort.get()?.open) return;
            externalImportPort.set(null);
            void ports.syncToolbarState();
            if (previousFocus && previousFocus instanceof globalObject.HTMLElement && previousFocus.isConnected) (previousFocus as HTMLElement).focus();
        };
        const fail = (error: unknown) => {
            close();
            globalObject.console.error('Could not open external import:', error);
            ports.toastr.error(ports.t`Import failed`);
        };
        externalImportPort.set({
            open: true,
            importLink: async (url: string) => {
                try {
                    return await ports.importFromExternalUrl(url, { showDownloadErrors: false });
                } catch (error) {
                    fail(error);
                    return 'failed';
                }
            },
            close,
            openFilePicker: () => {
                close();
                ports.openCharacterFilePicker();
            },
        });
        try {
            void ports.syncToolbarState();
        } catch (error) {
            fail(error);
        }
    }

    return { applyCharacterLibrarySearch: applySearch, openCharacterLibraryExternalImportDialog: openExternalDialog };
}

function createEntityTagReader(ports: AnyRecord) {
    return function getEntityTags(entityId: string | number) {
        const tagKey = ports.getTagKeyForEntity(entityId);
        const tagMap = ports.getTagMap();
        if (tagKey == null || !Array.isArray(tagMap[tagKey])) {
            return [];
        }

        return tagMap[tagKey]
            .map((id: string) => ports.getTags().find((tag: AnyRecord) => tag.id === id))
            .filter(Boolean)
            .sort(ports.compareTagsForSort)
            .map((tag: AnyRecord) => ({
                id: ports.getCharacterCardTagId(tag.id),
                name: String(tag.name ?? ''),
                hiddenOnCard: Boolean(tag.is_hidden_on_character_card),
                forceVisible: ports.isBogusFolder(tag)
                    || Boolean(tag.filter_state && !ports.isFilterState(tag.filter_state, ports.filterStates.UNDEFINED)),
            }));
    };
}

function createPageEntityEnricher(ports: AnyRecord, getEntityTags: (entityId: string | number) => AnyRecord[]) {
    function enrichCharacterEntity(entity: AnyRecord) {
        const item = entity.item;
        let avatarUrl = ports.defaultAvatar;
        if (item.avatar && item.avatar !== 'none') {
            try {
                avatarUrl = ports.getThumbnailUrl('avatar', item.avatar);
            } catch {
                avatarUrl = item.avatar;
            }
        }
        return {
            ...entity,
            item: { ...item, avatarUrl },
            tags: getEntityTags(entity.id),
            auxFieldName: 'character_version',
            showAvatarUrl: false,
        };
    }

    function enrichTagEntity(entity: AnyRecord) {
        const folderType = entity.item.folder_type;
        return {
            ...entity,
            folderIconClass: folderType ? undefined : 'fa-folder',
            folderColor: entity.item.color,
            folderColor2: entity.item.color2,
        };
    }

    return function enrichPageEntities(pageEntities: unknown) {
        return (Array.isArray(pageEntities) ? pageEntities : []).map((entity: AnyRecord) => {
            if (entity?.type === 'tag' && entity.item) return enrichTagEntity(entity);
            if (entity?.type === 'character' && entity.item) return enrichCharacterEntity(entity);
            return entity;
        });
    };
}

function createLibraryPageEnrichers(ports: AnyRecord) {
    const doc: Document = ports.documentObject;
    const getEntityTags = createEntityTagReader(ports);
    const enrichPageEntities = createPageEntityEnricher(ports, getEntityTags);

    function createPanelStateSnapshot({ listElement, pageEntities, renderPlan, currentPage, pageSize }: AnyRecord) {
        const bulkMode = doc.getElementById('rm_print_characters_block')?.classList.contains('bulk_select') ?? false;
        const selectedCharacterIds = Array.isArray(ports.overlay?.selectedCharacters)
            ? ports.overlay.selectedCharacters.slice()
            : [];

        return {
            currentPage,
            pageSize,
            pageEntities: enrichPageEntities(ports.currentSnapshot()?.entities ?? pageEntities),
            paginationElement: doc.getElementById('rm_print_characters_pagination'),
            renderPlan: {
                ...renderPlan,
                emptyText: renderPlan.showEmptyBlock ? ((ports.entitiesFilter?.hasAnyFilter?.() ? 'No matching characters' : 'Here be dragons')) : undefined,
                emptyMessage: renderPlan.showEmptyBlock
                    ? (ports.entitiesFilter?.hasAnyFilter?.()
                        ? (ports.entitiesFilter.getFilterData?.(ports.filterTypes.SEARCH)
                            ? 'Clear search or filters to show the full list.'
                            : 'Clear filters to show the full list.')
                        : 'There are no items to display.')
                    : undefined,
                showClearFilters: Boolean(renderPlan.showEmptyBlock && ports.entitiesFilter?.hasAnyFilter?.()),
            },
            estimatedRowHeight: 72,
            scrollElement: listElement,
            bulkMode,
            selectedCharacterIds,
            activeCharacterId: ports.getActiveCharacterId(),
        };
    }

    function createToolbarStateSnapshot() {
        return {
            searchQuery: ports.getToolbarSearchQuery(),
            resultCount: ports.currentSnapshot()?.total ?? 0,
            sortValue: ports.getToolbarSortValue(),
            sortOptions: ports.getSortOptions(),
            isBulkEdit: doc.getElementById('rm_print_characters_block')?.classList.contains('bulk_select') ?? false,
            bulkSelectedCount: ports.overlay?.selectedCharacters?.length ?? 0,
            tagControlsElement: doc.querySelector('#charListFixedTop .rm_tag_controls'),
            tagFilters: ports.createCharacterTagFilterViewState(ports.entitiesFilter),
            extensionButtonsElement: doc.getElementById('rm_buttons_container'),
        };
    }

    return {
        getEntityTags,
        enrichPageEntities,
        createPanelStateSnapshot,
        createToolbarStateSnapshot,
    };
}

function createPublishStateCommand(ports: AnyRecord) {
    const doc: Document = ports.documentObject;

    function prepareState(state: AnyRecord) {
        const listElement = doc.getElementById('rm_print_characters_block');
        state.scrollElement ??= listElement;
        state.paginationElement ??= doc.getElementById('rm_print_characters_pagination');
        if (listElement) {
            listElement.dataset.reactCharacterLibraryOwner = 'react';
        }
    }

    return function publishState(state: AnyRecord | null | undefined) {
        if (state) prepareState(state);
        ports.publishPanelProps({
            panel: state ?? null,
            toolbar: ports.createToolbarStateSnapshot(),
            panelBridge: ports.getPanelBridge(),
            toolbarBridge: ports.getPanelBridge(),
            externalImport: ports.externalImportPort.get(),
        });
        return Boolean(state);
    };
}

/**
 * Creates the DOM-bound helpers used by the character library runtime.
 */
export function createCharacterLibraryRuntimeDom(ports: AnyRecord) {
    const pageEnrichers = createLibraryPageEnrichers(ports);
    return {
        ...createToolbarDomCommands(ports),
        ...pageEnrichers,
        publishCharacterLibraryState: createPublishStateCommand({ ...ports, ...pageEnrichers }),
    };
}
