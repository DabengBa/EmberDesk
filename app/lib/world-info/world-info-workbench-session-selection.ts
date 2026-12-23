/**
 * Selection and query state helpers for the World Info workbench session,
 * extracted from world-info-workbench-service.js. Session state is passed
 * explicitly; async revision guards stay in the caller.
 */

import { buildWorldInfoEntryList } from './world-info-domain.ts';

const sameNames = (left: any, right: any) => left.length === right.length && left.every((name: any, index: any) => name === right[index]);

export function createWorkbenchSelectionMethods(deps: any, state: any, ctx: any) {
    return {
        publishSelectors: () => publishSelectors(state),
        getSelectorSnapshot: () => state.selectorSnapshot,
        subscribeSelectors: (listener: any) => subscribeSelectors(state, listener),
        getSelectedWorldName: () => state.selectedWorldName,
        getSelectedEntryUid: () => state.selectedEntryUid,
        setSelectedWorldInfo: (nextActive: any) => setSelectedWorldInfo(state, nextActive),
        selectWorldIndex: (worldIndex: any) => selectWorldIndex(deps, state, ctx, worldIndex),
        selectWorldName: (worldName: any) => selectWorldName(deps, state, ctx, worldName),
        selectEntry: (uid: any) => selectEntry(deps, state, ctx, uid),
        applySearchQuery: (nextQuery: any) => applySearchQuery(state, nextQuery),
        applySortOption: (nextSortValue: any) => applySortOption(state, nextSortValue),
        getSearchQuery: () => state.searchQuery,
        getSortValue: () => state.sortValue,
        resolveSortOption: () => resolveSortOption(deps, state, ctx),
    };
}

function publishSelectors(state: any) {
    if (sameNames(state.selectorSnapshot.worldNames, state.worldNames)
        && sameNames(state.selectorSnapshot.globalActiveNames, state.selectedWorldInfo)
        && state.selectorSnapshot.editorWorldName === state.selectedWorldName) return;
    state.selectorSnapshot = {
        worldNames: [...state.worldNames],
        globalActiveNames: [...state.selectedWorldInfo],
        editorWorldName: state.selectedWorldName,
    };
    for (const listener of state.selectorListeners) listener();
}

function subscribeSelectors(state: any, listener: any) {
    state.selectorListeners.add(listener);
    return () => state.selectorListeners.delete(listener);
}

function setSelectedWorldInfo(state: any, nextActive: any) {
    state.selectedWorldInfo = Array.isArray(nextActive) ? [...nextActive] : [];
    publishSelectors(state);
}

async function selectWorldIndex(deps: any, state: any, ctx: any, worldIndex: any) {
    const selectedValue = String(worldIndex ?? '');
    // Names win over indexes so integer-named books keep resolving to
    // themselves; fall back to positional index for legacy callers.
    const asIndex = Number(selectedValue);
    const indexedName = selectedValue && Number.isInteger(asIndex) && asIndex >= 0 ? state.worldNames[asIndex] : null;
    const worldName = state.worldNames.includes(selectedValue) ? selectedValue : indexedName || '';
    return selectWorldName(deps, state, ctx, worldName);
}

async function selectWorldName(deps: any, state: any, ctx: any, worldName: any) {
    const name = String(worldName ?? '');
    if (state.selectionBlocked?.() && name !== state.selectedWorldName) return false;
    if (name && name === state.selectedWorldName) {
        state.selectionRevision++;
        return true;
    }
    if (!name || !state.worldNames.includes(name)) {
        state.selectionRevision++;
        state.selectedWorldName = '';
        state.selectedEntryUid = '';
        state.searchQuery = '';
        publishSelectors(state);
        return false;
    }
    // Keep the old editor authoritative while the next book loads: it can
    // still receive edits, and a dirty draft must cancel this transition.
    const revision = ++state.selectionRevision;
    const data = await deps.loadWorldInfo(name);
    if (revision !== state.selectionRevision || ctx.isSelectionBlocked() || !state.worldNames.includes(name) || !data) return false;
    // A book switch clears search, so select in the new book's unfiltered list.
    const [first] = buildWorldInfoEntryList(data.entries ?? {}, { customSort: resolveSortOption(deps, state, ctx) });
    state.selectedWorldName = name;
    state.selectedEntryUid = String(first?.uid ?? '');
    state.searchQuery = '';
    publishSelectors(state);
    return true;
}

async function selectEntry(deps: any, state: any, ctx: any, uid: any) {
    if (state.selectionBlocked?.() && String(uid ?? '') !== state.selectedEntryUid) return false;
    const revision = ++state.selectionRevision;
    const worldName = state.selectedWorldName;
    const normalizedUid = String(uid ?? '');
    if (!normalizedUid || !worldName) {
        state.selectedEntryUid = '';
        return false;
    }
    const data = await deps.loadWorldInfo(worldName);
    if (revision !== state.selectionRevision || (state.selectionBlocked?.() && normalizedUid !== state.selectedEntryUid)) return false;
    if (!data?.entries) return false;
    const entry = data.entries[normalizedUid] ?? data.entries[Number(normalizedUid)];
    if (!entry) return false;
    state.selectedEntryUid = String(entry.uid ?? normalizedUid);
    return true;
}

function resolveSortOption(deps: any, state: any, ctx: any) {
    if (typeof deps.getSortOption === 'function') {
        return deps.getSortOption() ?? ctx.resolveWorldInfoSortOption(state.sortValue);
    }
    return ctx.resolveWorldInfoSortOption(state.sortValue);
}

function applySearchQuery(state: any, nextQuery: any) {
    state.selectionRevision++;
    state.searchQuery = String(nextQuery ?? '');
    return state.searchQuery;
}

function applySortOption(state: any, nextSortValue: any) {
    state.selectionRevision++;
    state.sortValue = String(nextSortValue ?? '0');
    return state.sortValue;
}
