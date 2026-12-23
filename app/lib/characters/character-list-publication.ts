type AnyRecord = Record<string, any>;
type AnyFn = (...args: any[]) => any;

const DEFAULT_PER_PAGE = 50;

export function createCharacterListEntities(dependencies: AnyRecord) {
    const {
        isBogusFolder,
        compareTagsForSort,
        filterByTagState,
        sortEntitiesList,
        characterToEntity,
        tagToEntity,
    } = dependencies;

    function getEntitiesList({ doFilter = false, doSort = true }: { doFilter?: boolean; doSort?: boolean } = {}) {
        const { characters, tags, entitiesFilter } = dependencies;
        let entities: AnyRecord[] = [
            ...characters.map((item: AnyRecord, index: number) => characterToEntity(item, index)),
            ...tags.filter(isBogusFolder).sort(compareTagsForSort).map((item: AnyRecord) => tagToEntity(item)),
        ];

        if (doFilter) {
            entities = filterByTagState(entities);
        }

        for (const entity of entities) {
            if (entity.type !== 'tag') continue;
            let subEntities: AnyRecord[] = filterByTagState(entities, { subForEntity: entity, filterHidden: false });
            const subCount = subEntities.length;
            subEntities = filterByTagState(entities, { subForEntity: entity });
            if (doFilter) {
                subEntities = entitiesFilter.applyFilters(subEntities, { clearScoreCache: false, clearFuzzySearchCaches: false });
            }
            if (doSort) {
                sortEntitiesList(subEntities, false);
            }
            entity.entities = subEntities;
            entity.hidden = subCount - subEntities.length;
        }

        if (doFilter) {
            const beforeFinalEntities = filterByTagState(entities, { globalDisplayFilters: true });
            entities = entitiesFilter.applyFilters(beforeFinalEntities, { clearFuzzySearchCaches: false });
        }

        const nonTagEntitiesCount = entities.filter(entity => entity.type !== 'tag').length;
        for (const entity of entities) {
            if (entity.type === 'tag' && entity.entities?.length === nonTagEntitiesCount) {
                entity.isUseless = true;
            }
        }

        if (doSort) {
            sortEntitiesList(entities, false);
        }
        entitiesFilter.clearFuzzySearchCaches();
        return entities;
    }

    return { characterToEntity, tagToEntity, getEntitiesList };
}

function createPageState(dependencies: AnyRecord) {
    const {
        getState,
        getDeleteState,
        accountStorage,
        pageSizeOptions,
        defaultPageSize = DEFAULT_PER_PAGE,
        perPageStorageKey = 'Characters_PerPage',
        shouldSuppressReprint,
    } = dependencies;

    function shouldSuppressCharacterDeleteListReprint(
        startedAtGeneration: number,
        { allowDuringDelete = false }: { allowDuringDelete?: boolean } = {},
    ) {
        const { isDeleteInProgress, currentGeneration } = getDeleteState();
        return shouldSuppressReprint({
            startedAtGeneration,
            currentGeneration,
            isDeleteInProgress,
            allowDuringDelete,
        });
    }

    function getCharacterListCurrentPageSize(): number {
        const storedSize = Math.max(Number(accountStorage.getItem(perPageStorageKey)) || defaultPageSize, 1);
        return pageSizeOptions.includes(storedSize) ? storedSize : defaultPageSize;
    }

    function getCharacterListCurrentPage(): number {
        return Math.max(Number(getState().saveCharactersPage) || 1, 1);
    }

    return { shouldSuppressCharacterDeleteListReprint, getCharacterListCurrentPageSize, getCharacterListCurrentPage };
}

function createPageRenderer(dependencies: AnyRecord, page: ReturnType<typeof createPageState>) {
    const { shouldSuppressCharacterDeleteListReprint, getCharacterListCurrentPageSize } = page;
    const {
        getState,
        getPageEntities,
        createPageRenderPlan,
        getPanelState,
        renderPanel,
        emit,
        getListElement,
        isBogusFolderOpen,
        logError = console.error,
    } = dependencies;

    return async function renderCharacterListPageInternal(
        entitySnapshot: AnyRecord,
        {
            requestedPage = undefined,
            deleteReconcileGeneration = null,
            allowDuringDelete = false,
            resetScroll = false,
        }: {
            requestedPage?: number;
            deleteReconcileGeneration?: number | null;
            allowDuringDelete?: boolean;
            resetScroll?: boolean;
        } = {},
    ) {
        if (deleteReconcileGeneration !== null && shouldSuppressCharacterDeleteListReprint(deleteReconcileGeneration, { allowDuringDelete })) {
            return false;
        }
        const listElement = getListElement();
        if (!listElement) {
            logError('Character list container #rm_print_characters_block is missing.');
            return false;
        }

        const state = getState();
        const pageSize = getCharacterListCurrentPageSize();
        const totalCount = Number(entitySnapshot?.total ?? entitySnapshot?.entities?.length) || 0;
        const totalPages = Math.max(Math.ceil(totalCount / pageSize), 1);
        const currentPage = Math.min(Math.max(Number(requestedPage) || Number(state.saveCharactersPage) || 1, 1), totalPages);
        state.saveCharactersPage = currentPage;
        const pageEntities = getPageEntities(entitySnapshot, currentPage, pageSize);
        const renderPlan = createPageRenderPlan({
            pageEntities,
            includeBackBlock: isBogusFolderOpen(),
            totalCharacters: Array.isArray(dependencies.characters) ? dependencies.characters.length : 0,
            hasActiveFilter: Boolean(dependencies.entitiesFilter?.hasAnyFilter?.()),
        });

        const rendered = await renderPanel(getPanelState({
            listElement,
            pageEntities,
            renderPlan,
            currentPage,
            pageSize,
            totalCount,
        }));
        if (!rendered) {
            return false;
        }

        state.currentCharacterListPageEntities = pageEntities;
        if (resetScroll) {
            listElement.scrollTop = 0;
        }
        await emit();
        return true;
    };
}

function createDeleteReconciliation(
    dependencies: AnyRecord,
    page: ReturnType<typeof createPageState>,
    renderCharacterListPageInternal: AnyFn,
) {
    const { getCharacterListCurrentPage, getCharacterListCurrentPageSize } = page;
    const {
        getState,
        createEntitySnapshot,
        getEntitiesList,
        createBulkDeletePagePlan,
        createDeleteReconcilePlan,
        afterRender,
        getListElement,
        isBogusFolderOpen,
        logWarn = console.warn,
    } = dependencies;

    return async function reconcileCharacterListAfterDelete(options: {
        beforeSnapshot: AnyRecord;
        deletedAvatars: string[];
        deleteContext?: AnyRecord | null;
    }) {
        const { beforeSnapshot, deletedAvatars, deleteContext = null } = options;

        try {
            const listElement = getListElement();
            if (!listElement) {
                return false;
            }

            const state = getState();
            const currentPage = getCharacterListCurrentPage();
            const pageSize = getCharacterListCurrentPageSize();
            const afterSnapshot = createEntitySnapshot(getEntitiesList({ doFilter: true }));
            const hasActiveFilter = Boolean(dependencies.entitiesFilter?.hasAnyFilter?.());
            const isBulkEdit = listElement.classList.contains('bulk_select');
            const isBulkDeleteContext = deleteContext?.source === 'bulk';
            const isBogusFolderOpenNow = isBogusFolderOpen();
            const plan = isBulkDeleteContext
                ? createBulkDeletePagePlan({
                    afterSnapshot,
                    deletedAvatars,
                    currentPage,
                    pageSize,
                    hasActiveFilter,
                    isBogusFolderOpen: isBogusFolderOpenNow,
                    isPrintPending: false,
                })
                : createDeleteReconcilePlan({
                    beforeSnapshot,
                    afterSnapshot,
                    deletedAvatars,
                    currentPage,
                    pageSize,
                    hasActiveFilter,
                    isBulkEdit: isBulkEdit && !isBulkDeleteContext,
                    isBogusFolderOpen: isBogusFolderOpenNow,
                    isPrintPending: false,
                });

            if (plan.mode !== 'incremental') {
                return false;
            }
            if (!isBulkDeleteContext && Number(plan.currentPage) !== Number(currentPage)) {
                return false;
            }

            state.currentCharacterListEntitySnapshot = afterSnapshot;
            const rendered = await renderCharacterListPageInternal(afterSnapshot, { requestedPage: plan.currentPage });
            if (!rendered) {
                return false;
            }
            afterRender();
            return true;
        } catch (error) {
            logWarn('Character delete incremental reconcile failed; falling back to full refresh.', error);
            return false;
        }
    };
}

export function createCharacterListPublication(dependencies: AnyRecord) {
    const page = createPageState(dependencies);
    const { shouldSuppressCharacterDeleteListReprint, getCharacterListCurrentPageSize, getCharacterListCurrentPage } = page;
    const renderCharacterListPageInternal = createPageRenderer(dependencies, page);
    const reconcileCharacterListAfterDelete = createDeleteReconciliation(dependencies, page, renderCharacterListPageInternal);
    const {
        getState,
        delay = async () => {},
        verifySearchSort,
        printTagFilters,
        applyTagsOnCharacterSelect,
        createEntitySnapshot,
        getEntitiesList,
        afterRender,
        afterPrint,
    } = dependencies;

    async function printCharacters(
        fullRefresh = false,
        { allowDuringCharacterDelete = false }: { allowDuringCharacterDelete?: boolean } = {},
    ) {
        const state = getState();
        const deleteReconcileGenerationAtStart = state.characterDeleteReconcileGeneration;
        if (shouldSuppressCharacterDeleteListReprint(deleteReconcileGenerationAtStart, { allowDuringDelete: allowDuringCharacterDelete })) {
            return;
        }

        if (fullRefresh) {
            state.saveCharactersPage = 0;
            await delay(1);
        }

        verifySearchSort();
        printTagFilters();
        applyTagsOnCharacterSelect();

        const entitySnapshot = createEntitySnapshot(getEntitiesList({ doFilter: true }));
        state.currentCharacterListEntitySnapshot = entitySnapshot;
        await renderCharacterListPageInternal(entitySnapshot, {
            deleteReconcileGeneration: deleteReconcileGenerationAtStart,
            allowDuringDelete: allowDuringCharacterDelete,
            resetScroll: fullRefresh,
        });
        afterRender();
        afterPrint();
    }

    async function requestCharacterListPage(requestedPage: number | string) {
        const state = getState();
        if (Number.isFinite(Number(requestedPage))) {
            state.saveCharactersPage = Math.max(Number(requestedPage), 1);
        }
        const entitySnapshot = state.currentCharacterListEntitySnapshot
            ?? createEntitySnapshot(getEntitiesList({ doFilter: true }));
        state.currentCharacterListEntitySnapshot = entitySnapshot;
        return renderCharacterListPageInternal(entitySnapshot);
    }

    return {
        printCharacters,
        requestCharacterListPage,
        renderCharacterListPage: renderCharacterListPageInternal,
        getCharacterListCurrentPage,
        getCharacterListCurrentPageSize,
        reconcileCharacterListAfterDelete,
        shouldSuppressCharacterDeleteListReprint,
        dependencies,
    };
}
