/**
 * Stateful World Info workbench session: selection, entry list, field edits.
 * Framework-neutral; no DOM or React dependency.
 */

import {
    WORLD_INFO_WORKBENCH_EDITABLE_FIELDS,
    sortWorldInfoEntries,
} from './world-info-domain.ts';
import { createWorkbenchSelectionMethods } from './world-info-workbench-session-selection.ts';
import { createWorkbenchMutationMethods } from './world-info-workbench-session-mutations.ts';
import { createWorkbenchSnapshotMethods } from './world-info-workbench-session-snapshots.ts';
import { createWorkbenchSessionControls, createWorkbenchSessionState } from './world-info-workbench-session-state.ts';

/** Commands over the existing session and settings owners; no state is duplicated. */
export function createWorldInfoWorkbenchCommands(deps: any) {
    function applySearchQuery(searchQuery: any) {
        const query = String(searchQuery ?? '');
        const session = deps.getSession();
        session.applySearchQuery(query);
        session.applySortOption(query ? '14' : String(deps.readSort() || '0'));
        deps.setSearchFilter(query);
    }

    function applySortOption(sortValue: any) {
        const value = String(sortValue ?? '');
        deps.getSession().applySortOption(value);
        if (value !== 'search' && value !== '14') deps.writeSort(value);
    }

    function setGlobalActiveNames(names: any) {
        const worldNames = deps.getWorldNames();
        const validNames = new Set(Array.isArray(worldNames) ? worldNames : []);
        deps.setSelectedNames(Array.from(new Set(
            (Array.isArray(names) ? names : []).map(name => String(name ?? '')).filter(name => validNames.has(name)),
        )));
        deps.getSession().setSelectedWorldInfo(deps.getSelectedNames());
        deps.save();
        deps.emitUpdated();
        return [...deps.getSelectedNames()];
    }

    function updateScanDepth(value: any) {
        const parsed = Math.floor(Number(value));
        const depth = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), deps.maxDepth) : deps.getDepth();
        deps.setDepth(depth);
        deps.save();
        deps.emitUpdated();
        return deps.getDepth();
    }

    return { applySearchQuery, applySortOption, setGlobalActiveNames, updateScanDepth };
}

/** Serialize asynchronous World Info mounts so an older snapshot cannot mount last. */
export function createWorldInfoMountScheduler(mount: any) {
    let pending = Promise.resolve();
    return (...args: any[]) => {
        const result = pending.then(() => mount(...args));
        pending = result.catch(() => {});
        return result;
    };
}

/** Default sort options for the React workbench (parity with legacy select). */
export const WORLD_INFO_DEFAULT_SORT_OPTIONS = [
    { value: '14', label: 'Search', hidden: true, sortRule: 'search' },
    { value: '0', label: 'Priority', sortRule: 'priority' },
    { value: '13', label: 'Custom', sortRule: 'custom' },
    { value: '1', label: 'Title A-Z', sortField: 'comment', sortOrder: 'asc' },
    { value: '2', label: 'Title Z-A', sortField: 'comment', sortOrder: 'desc' },
    { value: '3', label: 'Tokens ↗', sortField: 'content', sortOrder: 'asc', sortRule: 'length' },
    { value: '4', label: 'Tokens ↘', sortField: 'content', sortOrder: 'desc', sortRule: 'length' },
    { value: '5', label: 'Depth ↗', sortField: 'depth', sortOrder: 'asc' },
    { value: '6', label: 'Depth ↘', sortField: 'depth', sortOrder: 'desc' },
    { value: '7', label: 'Order ↗', sortField: 'order', sortOrder: 'asc' },
    { value: '8', label: 'Order ↘', sortField: 'order', sortOrder: 'desc' },
    { value: '9', label: 'UID ↗', sortField: 'uid', sortOrder: 'asc' },
    { value: '10', label: 'UID ↘', sortField: 'uid', sortOrder: 'desc' },
    { value: '11', label: 'Trigger% ↗', sortField: 'probability', sortOrder: 'asc' },
    { value: '12', label: 'Trigger% ↘', sortField: 'probability', sortOrder: 'desc' },
];

/**
 * Resolve sort option metadata by value.
 * @param {string} sortValue
 * @param {typeof WORLD_INFO_DEFAULT_SORT_OPTIONS} [options]
 */
export function resolveWorldInfoSortOption(sortValue: any, options = WORLD_INFO_DEFAULT_SORT_OPTIONS) {
    const value = String(sortValue ?? '0');
    const found = options.find(option => option.value === value);
    if (!found) {
        return { sortField: 'order', sortOrder: 'desc', sortRule: 'priority' };
    }
    return {
        sortField: found.sortField,
        sortOrder: found.sortOrder,
        sortRule: found.sortRule ?? null,
    };
}

/**
 * Build world name options for React without DOM.
 * @param {string[]} worldNames
 * @param {string} selectedWorldName
 */
function buildWorldInfoWorldOptions(worldNames: any, selectedWorldName = '') {
    return (Array.isArray(worldNames) ? worldNames : []).map((name) => ({
        value: name,
        label: name,
        selected: name === selectedWorldName,
    }));
}

/**
 * Build React panel state from service snapshot + meta without workbench DOM.
 * @param {object} snapshot facade snapshot
 * @param {object} [meta]
 */
export function buildWorldInfoReactPanelState(snapshot: any, meta: Record<string, any> = {}) {
    const worldNames = Array.isArray(meta.worldNames) ? meta.worldNames : [];
    const selectedWorldName = snapshot?.editorWorldName || '';
    const searchQuery = String(meta.searchQuery ?? '');
    const resolvedSelection = selectedWorldName && worldNames.includes(selectedWorldName)
        ? selectedWorldName
        : '';

    return {
        globalSelectorPresent: meta.globalSelectorPresent ?? true,
        editorSelectorPresent: meta.editorSelectorPresent ?? true,
        selectorsSeparated: meta.selectorsSeparated ?? true,
        importMenuPresent: meta.importMenuPresent ?? true,
        importBusy: Boolean(meta.importBusy),
        dropTargetPresent: meta.dropTargetPresent ?? true,
        worldNames: buildWorldInfoWorldOptions(worldNames, selectedWorldName),
        selectedWorldName,
        selectedWorldIndex: resolvedSelection,
        entryCount: snapshot?.entryCount ?? 0,
        entrySummaries: Array.isArray(snapshot?.entrySummaries) ? snapshot.entrySummaries : [],
        searchQuery,
        sortValue: String(meta.sortValue ?? '0'),
        sortOptions: (meta.sortOptions ?? WORLD_INFO_DEFAULT_SORT_OPTIONS).map((option: any) => ({
            value: option.value,
            label: option.label,
            hidden: Boolean(option.hidden) && !searchQuery,
        })),
        canCreateEntry: Boolean(selectedWorldName),
        exportMenuPresent: true,
        createWorldMenuPresent: true,
        refreshMenuPresent: true,
        renameMenuPresent: true,
        duplicateMenuPresent: true,
        deleteMenuPresent: true,
        globalActiveNames: Array.isArray(snapshot?.globalActiveNames) ? snapshot.globalActiveNames : [],
        globalActiveCount: snapshot?.globalActiveCount ?? 0,
        scanDepth: Number.isFinite(meta.scanDepth) ? meta.scanDepth : null,
        selectedEntryUid: snapshot?.selectedEntryUid ?? '',
        selectedEntry: snapshot?.selectedEntry ?? null,
        hasEditorWorld: Boolean(snapshot?.hasEditorWorld ?? selectedWorldName),
    };
}


export function createWorldInfoWorkbenchSession(deps: any) {
    if (!deps || typeof deps.loadWorldInfo !== 'function') {
        throw new Error('createWorldInfoWorkbenchSession requires loadWorldInfo');
    }

    const state = createWorkbenchSessionState(deps);
    const ctx: Record<string, any> = {
        WORLD_INFO_WORKBENCH_EDITABLE_FIELDS,
        sortWorldInfoEntries,
        resolveWorldInfoSortOption,
        buildWorldInfoReactPanelState,
    };
    const controls = createWorkbenchSessionControls(state, ctx);
    Object.assign(ctx, controls);

    const selection = createWorkbenchSelectionMethods(deps, state, ctx);
    ctx.publishSelectors = selection.publishSelectors;
    ctx.resolveSortOption = selection.resolveSortOption;
    const mutations = createWorkbenchMutationMethods(deps, state, ctx);
    const snapshots = createWorkbenchSnapshotMethods(deps, state, ctx);

    return {
        getSelectorSnapshot: selection.getSelectorSnapshot,
        subscribeSelectors: selection.subscribeSelectors,
        getSelectedWorldName: selection.getSelectedWorldName,
        captureSelectionGuard: controls.captureSelectionGuard,
        getSelectedEntryUid: selection.getSelectedEntryUid,
        setSelectionBlocked: controls.setSelectionBlocked,
        setOperationListener: controls.setOperationListener,
        runDestructiveOperation: controls.runDestructiveOperation,
        isSelectionBlocked: controls.isSelectionBlocked,
        getSearchQuery: selection.getSearchQuery,
        getSortValue: selection.getSortValue,
        setWorldNames: controls.setWorldNames,
        setSelectedWorldInfo: selection.setSelectedWorldInfo,
        selectWorldIndex: selection.selectWorldIndex,
        selectWorldName: selection.selectWorldName,
        selectEntry: selection.selectEntry,
        applySearchQuery: selection.applySearchQuery,
        applySortOption: selection.applySortOption,
        getEntrySummaries: snapshots.getEntrySummaries,
        getSelectedEntryDetail: snapshots.getSelectedEntryDetail,
        updateEntryFields: mutations.updateEntryFields,
        backfillMemos: mutations.backfillMemos,
        applySortingAsOrder: mutations.applySortingAsOrder,
        deleteEntries: mutations.deleteEntries,
        setEntriesEnabled: mutations.setEntriesEnabled,
        getFacadeSnapshot: snapshots.getFacadeSnapshot,
        getReactPanelState: snapshots.getReactPanelState,
    };
}
