type AnyRecord = Record<string, any>;

export const CHARACTER_LIST_PAGE_SIZE_OPTIONS = Object.freeze([10, 25, 50, 100, 250, 500, 1000]);

export interface CharacterListEntitySnapshot {
    entities: AnyRecord[];
    total: number;
    keys: string[];
}

function normalizeKeyPart(value: unknown, fallback: unknown): string {
    if (typeof value === 'string' && value.length > 0) {
        return value;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }
    return String(fallback);
}

/**
 * Returns the internal stable key used by character-list render planning.
 * DOM identity stays tied to the current character index for compatibility.
 */
export function getCharacterListEntityKey(entity: AnyRecord | null | undefined): string {
    switch (entity?.type) {
        case 'character':
            return `character:${normalizeKeyPart(entity.item?.avatar, entity.id)}`;
        case 'tag':
            return `tag:${normalizeKeyPart(entity.item?.id, entity.id)}`;
        default:
            return `${normalizeKeyPart(entity?.type, 'unknown')}:${normalizeKeyPart(entity?.id, 'unknown')}`;
    }
}

/**
 * Adds render-planning metadata to the current entity list without changing
 * filtering or sorting semantics.
 */
export function createCharacterListEntitySnapshot(entities: AnyRecord[]): CharacterListEntitySnapshot {
    const snapshotEntities = entities.map((entity, renderIndex) => ({
        ...entity,
        renderIndex,
        renderKey: getCharacterListEntityKey(entity),
    }));

    return {
        entities: snapshotEntities,
        total: snapshotEntities.length,
        keys: snapshotEntities.map(entity => entity.renderKey),
    };
}

/**
 * Formats the pagination navigator range.
 */
export function getCharacterListPaginationRangeLabel({
    currentPage,
    totalNumber,
    pageSize,
    fallbackTotal = 0,
}: {
    currentPage: number;
    totalNumber: number;
    pageSize: number;
    fallbackTotal?: number;
}): string {
    const actualTotal = totalNumber || fallbackTotal;
    const currentPageSize = Number(pageSize) || 1;
    const safeCurrentPage = Number(currentPage) || 1;
    const rangeStart = actualTotal > 0 ? (safeCurrentPage - 1) * currentPageSize + 1 : 0;
    const rangeEnd = Math.min(safeCurrentPage * currentPageSize, actualTotal);

    return `${rangeStart}-${rangeEnd} / ${actualTotal}`;
}

/**
 * Returns the current page slice from a character-list entity snapshot.
 */
export function getCharacterListPageEntities(snapshot: { entities: AnyRecord[] }, currentPage: number, pageSize: number): AnyRecord[] {
    const safePageSize = Number(pageSize) || 1;
    const safeCurrentPage = Math.max(Number(currentPage) || 1, 1);
    const pageStart = (safeCurrentPage - 1) * safePageSize;
    return snapshot.entities.slice(pageStart, pageStart + safePageSize);
}

/**
 * Describes what the current page callback needs to render.
 */
export function createCharacterListPageRenderPlan({
    pageEntities,
    includeBackBlock = false,
    totalCharacters,
    hasActiveFilter,
}: {
    pageEntities: AnyRecord[];
    includeBackBlock?: boolean;
    totalCharacters: number;
    hasActiveFilter: boolean;
}) {
    const displayCount = pageEntities.filter(entity => entity.type === 'character').length;
    const hiddenCount = totalCharacters - displayCount;

    return {
        pageEntities,
        includeBackBlock,
        displayCount,
        hiddenCount,
        showEmptyBlock: pageEntities.length === 0,
        showHiddenBlock: hiddenCount > 0 && hasActiveFilter,
    };
}

function createCharacterDeleteFallback(reason: string) {
    return {
        mode: 'fallback' as const,
        reason,
    };
}

/**
 * Determines whether a character-list print was started from stale delete state.
 */
export function shouldSuppressCharacterDeleteListReprintState({
    startedAtGeneration,
    currentGeneration,
    isDeleteInProgress,
    allowDuringDelete = false,
}: {
    startedAtGeneration: number;
    currentGeneration: number;
    isDeleteInProgress: boolean;
    allowDuringDelete?: boolean;
}): boolean {
    const isStaleGeneration = Number(startedAtGeneration) < Number(currentGeneration);

    if (isStaleGeneration) {
        return true;
    }

    return Boolean(isDeleteInProgress) && !allowDuringDelete;
}

function hasDuplicateValues(values: unknown[]): boolean {
    return new Set(values).size !== values.length;
}

function getReconcilePaginationLabel(snapshot: { total: number }, currentPage: number, pageSize: number): string {
    return getCharacterListPaginationRangeLabel({
        currentPage,
        totalNumber: snapshot.total,
        pageSize,
    });
}

/**
 * Builds a generic safe reconcile plan for replacing the current visible
 * character-list page with the next visible page.
 */
export function createCharacterListPageReconcilePlan({
    beforePageEntities,
    afterSnapshot,
    pageEntities,
    currentPage,
    pageSize,
    totalCharacters,
    hasActiveFilter,
    includeBackBlock = false,
}: {
    beforePageEntities: AnyRecord[];
    afterSnapshot: CharacterListEntitySnapshot;
    pageEntities: AnyRecord[];
    currentPage: number;
    pageSize: number;
    totalCharacters: number;
    hasActiveFilter: boolean;
    includeBackBlock?: boolean;
}) {
    if (includeBackBlock) {
        return createCharacterDeleteFallback('back-block');
    }
    if (!Array.isArray(beforePageEntities) || !Array.isArray(pageEntities) || !afterSnapshot) {
        return createCharacterDeleteFallback('missing-entity-data');
    }

    const beforeKeys = beforePageEntities.map(entity => entity.renderKey ?? getCharacterListEntityKey(entity));
    const afterKeys = Array.isArray(afterSnapshot.keys) ? afterSnapshot.keys : [];
    const orderedKeys = pageEntities.map(entity => entity.renderKey ?? getCharacterListEntityKey(entity));

    if (hasDuplicateValues(beforeKeys) || hasDuplicateValues(afterKeys) || hasDuplicateValues(orderedKeys)) {
        return createCharacterDeleteFallback('duplicate-entity-key');
    }

    const beforeKeySet = new Set(beforeKeys);
    const orderedKeySet = new Set(orderedKeys);
    const reusedKeys = orderedKeys.filter(key => beforeKeySet.has(key));
    const insertedKeys = orderedKeys.filter(key => !beforeKeySet.has(key));
    const removedKeys = beforeKeys.filter(key => !orderedKeySet.has(key));
    const safePageSize = Number(pageSize) || 1;
    const safeCurrentPage = Math.max(Number(currentPage) || 1, 1);

    return {
        mode: 'incremental' as const,
        orderedKeys,
        reusedKeys,
        insertedKeys,
        removedKeys,
        pageEntities,
        renderPlan: createCharacterListPageRenderPlan({
            pageEntities,
            includeBackBlock: false,
            totalCharacters,
            hasActiveFilter,
        }),
        requiresIdentitySync: true,
        paginationLabel: getReconcilePaginationLabel(afterSnapshot, safeCurrentPage, safePageSize),
        currentPage: safeCurrentPage,
        pageSize: safePageSize,
    };
}

/**
 * Builds the safe ordinary single-delete reconcile plan for the current page.
 * Complex list states intentionally fall back to the existing full-refresh path.
 */
export function createCharacterDeleteReconcilePlan({
    beforeSnapshot,
    afterSnapshot,
    deletedAvatars,
    currentPage,
    pageSize,
    hasActiveFilter = false,
    isBulkEdit = false,
    isBogusFolderOpen = false,
    isPrintPending = false,
}: {
    beforeSnapshot: CharacterListEntitySnapshot;
    afterSnapshot: CharacterListEntitySnapshot;
    deletedAvatars: string[];
    currentPage: number;
    pageSize: number;
    hasActiveFilter?: boolean;
    isBulkEdit?: boolean;
    isBogusFolderOpen?: boolean;
    isPrintPending?: boolean;
}) {
    if (!Array.isArray(deletedAvatars) || deletedAvatars.length !== 1) {
        return createCharacterDeleteFallback('multi-delete');
    }
    if (hasActiveFilter) {
        return createCharacterDeleteFallback('active-filter');
    }
    if (isBulkEdit) {
        return createCharacterDeleteFallback('bulk-edit');
    }
    if (isBogusFolderOpen) {
        return createCharacterDeleteFallback('bogus-folder');
    }
    if (isPrintPending) {
        return createCharacterDeleteFallback('print-pending');
    }

    const deletedKey = `character:${deletedAvatars[0]}`;
    if (!beforeSnapshot?.keys?.includes(deletedKey)) {
        return createCharacterDeleteFallback('missing-before-entity');
    }
    if (afterSnapshot?.keys?.includes(deletedKey)) {
        return createCharacterDeleteFallback('still-present-after-delete');
    }

    const safePageSize = Number(pageSize) || 1;
    const totalPages = Math.max(Math.ceil((afterSnapshot?.total ?? 0) / safePageSize), 1);
    const safeCurrentPage = Math.min(Math.max(Number(currentPage) || 1, 1), totalPages);
    const pageStart = (safeCurrentPage - 1) * safePageSize;
    const pageEntities = afterSnapshot.entities.slice(pageStart, pageStart + safePageSize);

    return {
        mode: 'incremental' as const,
        deletedKeys: [deletedKey],
        pageEntities,
        requiresIdentitySync: true,
        paginationLabel: getReconcilePaginationLabel(afterSnapshot, safeCurrentPage, safePageSize),
        currentPage: safeCurrentPage,
        pageSize: safePageSize,
    };
}

/**
 * Builds a page-preserving plan after one or more bulk-delete successes.
 */
export function createCharacterBulkDeletePagePlan({
    afterSnapshot,
    deletedAvatars,
    currentPage,
    pageSize,
    hasActiveFilter = false,
    isBogusFolderOpen = false,
    isPrintPending = false,
}: {
    afterSnapshot: CharacterListEntitySnapshot;
    deletedAvatars: string[];
    currentPage: number;
    pageSize: number;
    hasActiveFilter?: boolean;
    isBogusFolderOpen?: boolean;
    isPrintPending?: boolean;
}) {
    if (!Array.isArray(deletedAvatars) || deletedAvatars.length === 0) {
        return createCharacterDeleteFallback('no-deleted-avatars');
    }
    if (hasActiveFilter) {
        return createCharacterDeleteFallback('active-filter');
    }
    if (isBogusFolderOpen) {
        return createCharacterDeleteFallback('bogus-folder');
    }
    if (isPrintPending) {
        return createCharacterDeleteFallback('print-pending');
    }
    if (!afterSnapshot || !Array.isArray(afterSnapshot.entities)) {
        return createCharacterDeleteFallback('missing-after-entity');
    }
    if (hasDuplicateValues(Array.isArray(afterSnapshot.keys) ? afterSnapshot.keys : [])) {
        return createCharacterDeleteFallback('duplicate-entity-key');
    }

    const safePageSize = Number(pageSize) || 1;
    const totalPages = Math.max(Math.ceil((afterSnapshot.total ?? 0) / safePageSize), 1);
    const safeCurrentPage = Math.min(Math.max(Number(currentPage) || 1, 1), totalPages);
    const pageStart = (safeCurrentPage - 1) * safePageSize;
    const pageEntities = afterSnapshot.entities.slice(pageStart, pageStart + safePageSize);

    return {
        mode: 'incremental' as const,
        deletedKeys: deletedAvatars.map(avatar => `character:${avatar}`),
        pageEntities,
        requiresIdentitySync: true,
        paginationLabel: getReconcilePaginationLabel(afterSnapshot, safeCurrentPage, safePageSize),
        currentPage: safeCurrentPage,
        pageSize: safePageSize,
    };
}

/**
 * Rewrites visible character row identity attributes after array indexes shift.
 */
export function syncCharacterListRowIdentity(container: ParentNode | null, pageEntities: AnyRecord[]): number {
    if (!container) {
        return 0;
    }

    const rows = Array.from(container.querySelectorAll('.character_select'));
    const characterEntities = pageEntities.filter(entity => entity.type === 'character');
    const count = Math.min(rows.length, characterEntities.length);

    for (let index = 0; index < count; index++) {
        const row = rows[index];
        const entityId = String(characterEntities[index].id);
        row.setAttribute('data-chid', entityId);
        row.setAttribute('chid', entityId);
        row.id = `CharID${entityId}`;
    }

    return count;
}
