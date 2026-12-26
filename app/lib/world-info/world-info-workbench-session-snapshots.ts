/**
 * Read-only snapshot methods for the World Info workbench session, extracted
 * from world-info-workbench-service.js.
 */

import { buildWorldInfoEntryList, buildWorldInfoWorkbenchEntryDetail, buildWorldInfoWorkbenchEntrySummary } from './world-info-domain.ts';

function resolveEntryFilter(deps: any, searchQuery: any) {
    if (typeof deps.applyFilters === 'function') return deps.applyFilters;
    const query = typeof deps.getSearchQuery === 'function' ? String(deps.getSearchQuery() ?? '') : searchQuery;
    if (!query) return (entries: any) => entries;
    if (typeof deps.matchesSearch === 'function') return (entries: any) => entries.filter((entry: any) => deps.matchesSearch(entry, query));
    const lowered = query.toLowerCase();
    return (entries: any) => entries.filter((entry: any) => {
        const haystack = [
            entry?.comment,
            Array.isArray(entry?.key) ? entry.key.join(' ') : '',
            Array.isArray(entry?.keysecondary) ? entry.keysecondary.join(' ') : '',
            entry?.content,
        ].join(' ').toLowerCase();
        return haystack.includes(lowered);
    });
}

function resolveSortOption(deps: any, ctx: any, sortValue: any) {
    return typeof deps.getSortOption === 'function'
        ? deps.getSortOption() ?? ctx.resolveWorldInfoSortOption(sortValue)
        : ctx.resolveWorldInfoSortOption(sortValue);
}


export function createWorkbenchSnapshotMethods(deps: any, state: any, ctx: any) {
    return {
        getEntrySummaries: () => getEntrySummaries(deps, state, ctx),
        getSelectedEntryDetail: (uid: any) => getSelectedEntryDetail(deps, state, uid),
        getFacadeSnapshot: () => getFacadeSnapshot(deps, state, ctx),
        getReactPanelState: (meta: any) => getReactPanelState(deps, state, ctx, meta),
    };
}

async function getEntrySummaries(deps: any, state: any, ctx: any) {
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

async function getSelectedEntryDetail(deps: any, state: any, uid = state.selectedEntryUid) {
    if (!state.selectedWorldName) return null;
    const data = await deps.loadWorldInfo(state.selectedWorldName);
    if (!data?.entries) return null;
    const normalizedUid = String(uid ?? '');
    if (!normalizedUid) return null;
    const entry = data.entries[normalizedUid] ?? data.entries[Number(normalizedUid)];
    return buildWorldInfoWorkbenchEntryDetail(entry);
}

async function getFacadeSnapshot(deps: any, state: any, ctx: any) {
    const revision = state.selectionRevision;
    const editorWorldName = state.selectedWorldName;
    const entrySummaries = await getEntrySummaries(deps, state, ctx);
    if (revision !== state.selectionRevision) return getFacadeSnapshot(deps, state, ctx);
    let nextSelectedUid = state.selectedEntryUid;
    const data = editorWorldName ? await deps.loadWorldInfo(editorWorldName) : null;
    if (revision !== state.selectionRevision) return getFacadeSnapshot(deps, state, ctx);

    const totalEntryCount = data?.entries && typeof data.entries === 'object'
        ? Object.keys(data.entries).length
        : entrySummaries.length;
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
        entryCount: totalEntryCount,
        entrySummaries,
        selectedEntryUid: nextSelectedUid,
        selectedEntry,
        hasEditorWorld: Boolean(editorWorldName),
    };
}

async function getReactPanelState(deps: any, state: any, ctx: any, meta = {}) {
    const snapshot = await getFacadeSnapshot(deps, state, ctx);
    return ctx.buildWorldInfoReactPanelState(snapshot, {
        worldNames: state.worldNames,
        searchQuery: state.searchQuery,
        sortValue: state.sortValue,
        ...meta,
    });
}
