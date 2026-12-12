import { expect, jest, test } from '@jest/globals';
import {
    createCharacterListPublication,
    createCharacterListEntities,
} from '../app/lib/characters/character-list-publication.js';
import { characterToEntity, tagToEntity } from '../app/lib/characters/character-display.js';

function setup({
    storedPageSize = null,
    deleteGeneration = 0,
    deleteInProgress = false,
    listElement = true,
}
= {}) {
    const state = {
        saveCharactersPage: 0,
        isCharacterDeleteReconcileInProgress: deleteInProgress,
        characterDeleteReconcileGeneration: deleteGeneration,
        currentCharacterListPageEntities: [],
        currentCharacterListEntitySnapshot: null,
    };
    const calls = [];
    const element = listElement ? { scrollTop: 120, classList: { contains: () => false } } : null;
    const dependencies = {
        characters: [{ avatar: 'a.png' }, { avatar: 'b.png' }],
        tags: [],
        entitiesFilter: {
            getFilterData: jest.fn(),
            hasAnyFilter: jest.fn(() => false),
            applyFilters: jest.fn(entities => entities),
            clearFuzzySearchCaches: jest.fn(),
        },
        getDeleteState: () => ({
            isDeleteInProgress: state.isCharacterDeleteReconcileInProgress,
            currentGeneration: state.characterDeleteReconcileGeneration,
        }),
        getState: () => state,
        accountStorage: { getItem: jest.fn(() => storedPageSize) },
        pageSizeOptions: [10, 25, 50, 100],
        defaultPageSize: 50,
        perPageStorageKey: 'Characters_PerPage',
        delay: jest.fn(async () => {}),
        verifySearchSort: jest.fn(() => calls.push('verify')),
        printTagFilters: jest.fn(() => calls.push('tags')),
        applyTagsOnCharacterSelect: jest.fn(() => calls.push('applyTags')),
        createEntitySnapshot: jest.fn(entities => ({ total: entities.length, entities })),
        getEntitiesList: jest.fn(() => [{ type: 'character', item: { avatar: 'a.png' } }, { type: 'character', item: { avatar: 'b.png' } }]),
        getPageEntities: jest.fn((snapshot, page, size) => [{ type: 'character', id: `p${page}-${size}` }]),
        createPageRenderPlan: jest.fn(() => ({ showEmptyBlock: false })),
        createBulkDeletePagePlan: jest.fn(() => ({ mode: 'incremental', currentPage: 1 })),
        createDeleteReconcilePlan: jest.fn(() => ({ mode: 'incremental', currentPage: 1 })),
        shouldSuppressReprint: jest.fn(({ startedAtGeneration, currentGeneration, isDeleteInProgress, allowDuringDelete }) =>
            isDeleteInProgress && !allowDuringDelete && startedAtGeneration <= currentGeneration),
        getPanelState: jest.fn(({ listElement: elementForState, pageEntities, currentPage, pageSize, totalCount }) => ({
            listElement: elementForState,
            pageEntities,
            currentPage,
            pageSize,
            totalCount,
        })),
        renderPanel: jest.fn(async () => { calls.push('render'); return true; }),
        emit: jest.fn(async () => { calls.push('emit'); }),
        afterRender: jest.fn(() => { calls.push('hotswap'); }),
        afterPrint: jest.fn(() => { calls.push('toolbar'); }),
        getListElement: jest.fn(() => element),
        isBogusFolderOpen: jest.fn(() => false),
        logError: jest.fn(),
        logWarn: jest.fn(),
    };
    const publication = createCharacterListPublication(dependencies);
    return { publication, dependencies, state, calls, element };
}

test('entity snapshots and render plans read the current character collection', async () => {
    let characters = [{ avatar: 'old.png' }];
    const filter = { clearFuzzySearchCaches() {}, hasAnyFilter: () => false };
    const entities = createCharacterListEntities({
        get characters() { return characters; }, tags: [], entitiesFilter: filter,
        isBogusFolder: () => false, compareTagsForSort: () => 0,
        filterByTagState: value => value, sortEntitiesList() {},
        characterToEntity: item => ({ type: 'character', item }), tagToEntity: item => item,
    });
    const { dependencies } = setup();
    Object.defineProperty(dependencies, 'characters', { get: () => characters });
    const publication = createCharacterListPublication(dependencies);
    characters = [{ avatar: 'new.png' }, { avatar: 'other.png' }, { avatar: 'third.png' }];
    expect(entities.getEntitiesList().map(entity => entity.item.avatar)).toEqual(['new.png', 'other.png', 'third.png']);
    await publication.printCharacters();
    expect(dependencies.createPageRenderPlan).toHaveBeenCalledWith(expect.objectContaining({ totalCharacters: 3 }));
});

test('publishes a canonical full refresh through the paginated state owner', async () => {
    const { publication, dependencies, state, calls, element } = setup();
    state.saveCharactersPage = 7;

    await publication.printCharacters(true);

    expect(calls).toEqual(['verify', 'tags', 'applyTags', 'render', 'emit', 'hotswap', 'toolbar']);
    expect(state.saveCharactersPage).toBe(1);
    expect(state.currentCharacterListEntitySnapshot).toEqual({ total: 2, entities: expect.any(Array) });
    expect(state.currentCharacterListPageEntities).toEqual([{ type: 'character', id: 'p1-50' }]);
    expect(element.scrollTop).toBe(0);
    expect(dependencies.afterRender).toHaveBeenCalledTimes(1);
    expect(dependencies.afterPrint).toHaveBeenCalledTimes(1);
});

test('requesting a page clamps to the snapshot and reuses the cached snapshot', async () => {
    const { publication, dependencies, state } = setup({ storedPageSize: 25 });
    state.currentCharacterListEntitySnapshot = { total: 40, entities: [] };

    await publication.requestCharacterListPage(99);

    expect(state.saveCharactersPage).toBe(2);
    expect(dependencies.getEntitiesList).not.toHaveBeenCalled();
    expect(state.currentCharacterListPageEntities).toEqual([{ type: 'character', id: 'p2-25' }]);
});

test('delete reconciliation suppresses a stale page render', async () => {
    const { publication, dependencies } = setup({ deleteGeneration: 4, deleteInProgress: true });

    const result = await publication.renderCharacterListPage(null, { deleteReconcileGeneration: 3 });

    expect(result).toBe(false);
    expect(dependencies.renderPanel).not.toHaveBeenCalled();
});

test('entity derivation reads filters and tags installed after workspace composition', () => {
    const context = {
        characters: [{ avatar: 'a.png' }, { avatar: 'b.png' }],
        tags: [],
        isBogusFolder: () => true,
        compareTagsForSort: () => 0,
        filterByTagState: entities => entities,
        sortEntitiesList: entities => entities,
        entitiesFilter: undefined,
        characterToEntity,
        tagToEntity,
    };

    const { getEntitiesList } = createCharacterListEntities(context);
    context.entitiesFilter = { applyFilters: entities => entities, clearFuzzySearchCaches: jest.fn() };
    context.tags = [{ id: 'folder', name: 'Folder' }];
    const entities = getEntitiesList({ doFilter: true });

    expect(entities).toEqual([
        { item: { avatar: 'a.png' }, id: 0, type: 'character' },
        { item: { avatar: 'b.png' }, id: 1, type: 'character' },
        expect.objectContaining({ id: 'folder', type: 'tag' }),
    ]);
    expect(context.entitiesFilter.clearFuzzySearchCaches).toHaveBeenCalledTimes(1);
});
