/**
 * Creates the shared character list entity and publication controllers.
 * @param {object} ports Injected list state and publication dependencies.
 * @returns {object} Entity list accessors and publication commands.
 */
export function createCharacterLibraryPublicationState(ports) {
    const characterListEntities = ports.createCharacterListEntities({
        get characters() { return ports.getCharacters(); },
        get tags() { return ports.getTags(); },
        isBogusFolder: ports.isBogusFolder,
        compareTagsForSort: ports.compareTagsForSort,
        filterByTagState: ports.filterByTagState,
        sortEntitiesList: ports.sortEntitiesList,
        get entitiesFilter() { return ports.entitiesFilter; },
        characterToEntity: ports.characterToEntity,
        tagToEntity: ports.tagToEntity,
    });
    const getEntitiesList = characterListEntities.getEntitiesList;
    const characterShellState = {
        get saveCharactersPage() { return ports.shellState.saveCharactersPage; },
        set saveCharactersPage(value) { ports.shellState.saveCharactersPage = value; },
        get isCharacterDeleteReconcileInProgress() { return ports.shellState.isCharacterDeleteReconcileInProgress; },
        set isCharacterDeleteReconcileInProgress(value) { ports.shellState.isCharacterDeleteReconcileInProgress = value; },
        get characterDeleteReconcileGeneration() { return ports.shellState.characterDeleteReconcileGeneration; },
        set characterDeleteReconcileGeneration(value) { ports.shellState.characterDeleteReconcileGeneration = value; },
        get currentCharacterListPageEntities() { return ports.shellState.currentCharacterListPageEntities; },
        set currentCharacterListPageEntities(value) { ports.shellState.currentCharacterListPageEntities = value; },
        get currentCharacterListEntitySnapshot() { return ports.shellState.currentCharacterListEntitySnapshot; },
        set currentCharacterListEntitySnapshot(value) { ports.shellState.currentCharacterListEntitySnapshot = value; },
    };
    const publication = ports.createCharacterListPublication({
        get characters() { return ports.getCharacters(); },
        get entitiesFilter() { return ports.entitiesFilter; },
        getState: () => characterShellState,
        getDeleteState: () => ({
            isDeleteInProgress: ports.shellState.isCharacterDeleteReconcileInProgress,
            currentGeneration: ports.shellState.characterDeleteReconcileGeneration,
        }),
        accountStorage: ports.accountStorage,
        pageSizeOptions: ports.pageSizeOptions,
        defaultPageSize: ports.defaultPageSize,
        delay: ports.delay,
        verifySearchSort: ports.verifySearchSort,
        printTagFilters: ports.printTagFilters,
        applyTagsOnCharacterSelect: ports.applyTagsOnCharacterSelect,
        createEntitySnapshot: ports.createEntitySnapshot,
        getEntitiesList,
        getPageEntities: ports.getPageEntities,
        createPageRenderPlan: ports.createPageRenderPlan,
        createBulkDeletePagePlan: ports.createBulkDeletePagePlan,
        createDeleteReconcilePlan: ports.createDeleteReconcilePlan,
        shouldSuppressReprint: ports.shouldSuppressReprint,
        getPanelState: ports.getPanelState,
        renderPanel: ports.renderPanel,
        emit: ports.emit,
        afterRender: ports.afterRender,
        afterPrint: ports.afterPrint,
        getListElement: ports.getListElement,
        isBogusFolderOpen: ports.isBogusFolderOpen,
    });

    return {
        characterToEntity: characterListEntities.characterToEntity,
        tagToEntity: characterListEntities.tagToEntity,
        getEntitiesList,
        characterShellState,
        printCharacters: publication.printCharacters,
        requestCharacterListPage: publication.requestCharacterListPage,
        getCharacterListCurrentPage: publication.getCharacterListCurrentPage,
        getCharacterListCurrentPageSize: publication.getCharacterListCurrentPageSize,
        reconcileCharacterListAfterDelete: publication.reconcileCharacterListAfterDelete,
    };
}
