/**
 * Mutable session state and operation controls for the World Info workbench,
 * extracted from world-info-workbench-service.js.
 */

export function createWorkbenchSessionState(deps) {
    const state = {
        worldNames: Array.isArray(deps.worldNames) ? [...deps.worldNames] : [],
        selectedWorldInfo: Array.isArray(deps.selectedWorldInfo) ? [...deps.selectedWorldInfo] : [],
        /** @type {string} */
        selectedWorldName: '',
        /** @type {string} */
        selectedEntryUid: '',
        // Invalidates in-flight selection and snapshots without creating another
        // source of selection state.
        selectionRevision: 0,
        /** @type {(() => boolean) | null} */
        selectionBlocked: null,
        operationBusy: false,
        operationListener: null,
        searchQuery: typeof deps.initialSearchQuery === 'string' ? deps.initialSearchQuery : '',
        sortValue: typeof deps.initialSortValue === 'string' ? deps.initialSortValue : '0',
        selectorListeners: new Set(),
        selectorSnapshot: null,
    };
    state.selectorSnapshot = {
        worldNames: [...state.worldNames],
        globalActiveNames: [...state.selectedWorldInfo],
        editorWorldName: state.selectedWorldName,
    };
    return state;
}

export function createWorkbenchSessionControls(state, ctx) {
    function isSelectionBlocked() {
        return Boolean(state.selectionBlocked?.());
    }

    function setSelectionBlocked(guard) {
        state.selectionBlocked = guard;
    }

    function captureSelectionGuard() {
        const revision = state.selectionRevision;
        return () => revision === state.selectionRevision;
    }

    function setOperationListener(listener) {
        state.operationListener = listener;
        listener?.(state.operationBusy);
    }

    async function runDestructiveOperation(names, operation, blockedResult = false) {
        if (state.operationBusy || (names.includes(state.selectedWorldName) && isSelectionBlocked())) return blockedResult;
        state.operationBusy = true;
        state.operationListener?.(true);
        try {
            return await operation();
        } finally {
            state.operationBusy = false;
            state.operationListener?.(false);
        }
    }

    function setWorldNames(nextNames) {
        state.worldNames = Array.isArray(nextNames) ? [...nextNames] : [];
        if (state.selectedWorldName && !state.worldNames.includes(state.selectedWorldName) && !isSelectionBlocked()) {
            state.selectionRevision++;
            state.selectedWorldName = '';
            state.selectedEntryUid = '';
        }
        ctx.publishSelectors();
    }

    return {
        isSelectionBlocked,
        setSelectionBlocked,
        captureSelectionGuard,
        setOperationListener,
        runDestructiveOperation,
        setWorldNames,
    };
}
