/**
 * Read-only snapshot methods for the World Info workbench session, extracted
 * from world-info-workbench-service.js.
 */

import { buildWorldInfoEntryList, buildWorldInfoWorkbenchEntryDetail, buildWorldInfoWorkbenchEntrySummary } from './world-info-domain.js';

function resolveEntryFilter(deps, searchQuery) {
    if (typeof deps.applyFilters === 'function') return deps.applyFilters;
    const query = typeof deps.getSearchQuery === 'function' ? String(deps.getSearchQuery() ?? '') : searchQuery;
    if (!query) return entries => entries;
    if (typeof deps.matchesSearch === 'function') return entries => entries.filter(entry => deps.matchesSearch(entry, query));
    const lowered = query.toLowerCase();
    return entries => entries.filter((entry) => {
        const haystack = [
            entry?.comment,
            Array.isArray(entry?.key) ? entry.key.join(' ') : '',
            Array.isArray(entry?.keysecondary) ? entry.keysecondary.join(' ') : '',
            entry?.content,
        ].join(' ').toLowerCase();
        return haystack.includes(lowered);
    });
}

function resolveSortOption(deps, ctx, sortValue) {
    return typeof deps.getSortOption === 'function'
        ? deps.getSortOption() ?? ctx.resolveWorldInfoSortOption(sortValue)
        : ctx.resolveWorldInfoSortOption(sortValue);
}


export function createWorkbenchSnapshotMethods(deps, state, ctx) {
    return {
        getEntrySummaries: () => getEntrySummaries(deps, state, ctx),
        getSelectedEntryDetail: (uid) => getSelectedEntryDetail(deps, state, uid),
        getFacadeSnapshot: () => getFacadeSnapshot(deps, state, ctx),
        getReactPanelState: (meta) => getReactPanelState(deps, state, ctx, meta),
    };
}

async function getEntrySummaries(deps, state, ctx) {
    if (!state.selectedWorldName) return [];
    const data = await deps.loadWorldInfo(state.selectedWorldName);
    if (!data?.entries) return [];
    const entriesArray = buildWorldInfoEntryList(data.entries, {
        applyFilters: resolveEntryFilter(deps, state.searchQuery),
        customSort: resolveSortOption(deps, ctx, state.sortValue),
        getSearchScore: deps.getSearchScore,
    });
    return entriesArray.map(entry => buildWorldInfoWorkbenchEntrySummary(entry));
}

async function getSelectedEntryDetail(deps, state, uid = state.selectedEntryUid) {
    if (!state.selectedWorldName) return null;
    const data = await deps.loadWorldInfo(state.selectedWorldName);
    if (!data?.entries) return null;
    const normalizedUid = String(uid ?? '');
    if (!normalizedUid) return null;
    const entry = data.entries[normalizedUid] ?? data.entries[Number(normalizedUid)];
    return buildWorldInfoWorkbenchEntryDetail(entry);
}

async function getFacadeSnapshot(deps, state, ctx) {
    const revision = state.selectionRevision;
    const editorWorldName = state.selectedWorldName;
    const entrySummaries = await getEntrySummaries(deps, state, ctx);
    if (revision !== state.selectionRevision) return getFacadeSnapshot(deps, state, ctx);
    let nextSelectedUid = state.selectedEntryUid;
    const data = nextSelectedUid ? await deps.loadWorldInfo(editorWorldName) : null;
    if (revision !== state.selectionRevision) return getFacadeSnapshot(deps, state, ctx);

    const selectedEntry = data?.entries && nextSelectedUid
        ? buildWorldInfoWorkbenchEntryDetail(data.entries[nextSelectedUid] ?? data.entries[Number(nextSelectedUid)])
        : null;
    // Filtering affects summaries only; clear the selection only when a
    // successful underlying book read proves the entry is really gone.
    if (nextSelectedUid && data?.entries && !selectedEntry && !ctx.isSelectionBlocked()) {
        nextSelectedUid = '';
        state.selectedEntryUid = '';
    }

    return {
        globalActiveNames: [...state.selectedWorldInfo],
        globalActiveCount: state.selectedWorldInfo.length,
        editorWorldName,
        entryCount: entrySummaries.length,
        entrySummaries,
        selectedEntryUid: nextSelectedUid,
        selectedEntry,
        hasEditorWorld: Boolean(editorWorldName),
    };
}

async function getReactPanelState(deps, state, ctx, meta = {}) {
    const snapshot = await getFacadeSnapshot(deps, state, ctx);
    return ctx.buildWorldInfoReactPanelState(snapshot, {
        worldNames: state.worldNames,
        searchQuery: state.searchQuery,
        sortValue: state.sortValue,
        ...meta,
    });
}
