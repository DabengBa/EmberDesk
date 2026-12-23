/**
 * Entry mutation methods for the World Info workbench session, extracted from
 * world-info-workbench-service.js. Mutable session state is passed explicitly
 * through a state object so read/modify/write ordering stays owned by callers.
 */

import {
    WORLD_INFO_POSITION,
    normalizeWorldInfoEntryPosition,
} from './world-info-domain.ts';

const WORKBENCH_COMMENT_MAX_LENGTH = 100;

function runSessionMutation(deps: any, worldName: any, mutate: any) {
    return typeof deps.runWorldInfoMutation === 'function'
        ? deps.runWorldInfoMutation(worldName, mutate)
        : mutate();
}

export function createWorkbenchMutationMethods(deps: any, state: any, ctx: any) {
    return {
        updateEntryFields: (uid: any, fields: any, sourceWorldName: any) => updateEntryFields(deps, state, ctx, uid, fields, sourceWorldName),
        backfillMemos: () => backfillMemos(deps, state),
        applySortingAsOrder: (start: any) => applySortingAsOrder(deps, state, ctx, start),
        deleteEntries: (uids: any) => deleteEntries(deps, state, ctx, uids),
        setEntriesEnabled: (uids: any, enabled: any) => setEntriesEnabled(deps, state, uids, enabled),
    };
}

function resolveEntry(data: any, uid: any) {
    const normalizedUid = String(uid ?? '');
    return data.entries[normalizedUid] ?? data.entries[Number(normalizedUid)];
}

async function updateEntryFields(deps: any, state: any, ctx: any, uid: any, fields = {}, sourceWorldName = state.selectedWorldName) {
    const worldName = String(sourceWorldName ?? '');
    if (!worldName || worldName !== state.selectedWorldName || !fields || typeof fields !== 'object') {
        return false;
    }
    if (typeof deps.saveWorldInfo !== 'function') {
        throw new Error('updateEntryFields requires saveWorldInfo');
    }

    // Keep the complete read/modify/write operation in one callback so a
    // repository can serialize it before reading (U002).
    const capturedFields = structuredClone(fields);
    const capturedUid = String(uid ?? '');
    const mutate = async (save = (data: any) => deps.saveWorldInfo(worldName, data, true)) => {
        const data = await deps.loadWorldInfo(worldName);
        if (!data?.entries) return false;
        const entry = resolveEntry(data, capturedUid);
        if (!entry) return false;
        if (!applyEntryFieldUpdates(data, entry, capturedFields, deps, ctx)) return false;
        await save(data);
        return true;
    };
    return runSessionMutation(deps, worldName, mutate);
}

function applyEntryFieldUpdates(data: any, entry: any, capturedFields: any, deps: any, ctx: any) {
    let changed = false;
    for (const [field, rawValue] of Object.entries(capturedFields)) {
        if (!ctx.WORLD_INFO_WORKBENCH_EDITABLE_FIELDS.has(field)) continue;
        const value = field === 'position' ? normalizeWorldInfoEntryPosition(rawValue) : rawValue;
        entry[field] = value;
        if (field === 'position' && value !== WORLD_INFO_POSITION.atDepth) {
            entry.role = null;
        }
        if (typeof deps.setOriginalDataValue === 'function') {
            recordFieldOriginals(data, entry, field, value, deps);
        }
        changed = true;
    }
    return changed;
}

function recordFieldOriginals(data: any, entry: any, field: any, value: any, deps: any) {
    deps.setOriginalDataValue(data, entry.uid, field, value);
    if (field === 'key') {
        deps.setOriginalDataValue(data, entry.uid, 'keyprimary', value);
    }
    if (field === 'position') {
        deps.setOriginalDataValue(
            data,
            entry.uid,
            'position',
            value == WORLD_INFO_POSITION.before ? 'before_char' : 'after_char',
        );
        deps.setOriginalDataValue(data, entry.uid, 'extensions.position', value);
        deps.setOriginalDataValue(data, entry.uid, 'extensions.role', entry.role);
    }
}

async function backfillMemos(deps: any, state: any) {
    const worldName = state.selectedWorldName;
    if (!worldName) return 0;

    const mutate = async (save = (data: any) => deps.saveWorldInfo(worldName, data, true)) => {
        const data = await deps.loadWorldInfo(worldName);
        if (!data?.entries) return 0;
        let counter = 0;
        for (const entry of Object.values(data.entries) as any[]) {
            if (!entry.comment && Array.isArray(entry.key) && entry.key.length > 0) {
                entry.comment = entry.key.join(', ').slice(0, WORKBENCH_COMMENT_MAX_LENGTH);
                if (typeof deps.setOriginalDataValue === 'function') {
                    deps.setOriginalDataValue(data, entry.uid, 'comment', entry.comment);
                }
                counter++;
            }
        }
        if (counter > 0) await save(data);
        return counter;
    };
    return runSessionMutation(deps, worldName, mutate);
}

async function applySortingAsOrder(deps: any, state: any, ctx: any, start: any) {
    const worldName = state.selectedWorldName;
    if (!worldName) return 0;
    const sortOption = ctx.resolveSortOption();
    const mutate = async (save = (data: any) => deps.saveWorldInfo(worldName, data, true)) => {
        const data = await deps.loadWorldInfo(worldName);
        if (!data?.entries) return 0;
        const entries = Object.values(data.entries) as any[];
        ctx.sortWorldInfoEntries(entries, {
            customSort: sortOption,
            getSearchScore: typeof deps.getSearchScore === 'function' ? deps.getSearchScore : null,
        });
        let updated = 0;
        let current = start;
        for (const entry of entries) {
            const newOrder = Math.max(current--, 0);
            if (entry.order === newOrder) continue;
            entry.order = newOrder;
            if (typeof deps.setOriginalDataValue === 'function') {
                deps.setOriginalDataValue(data, entry.uid, 'order', newOrder);
            }
            updated++;
        }
        if (updated > 0) await save(data);
        return updated;
    };
    return runSessionMutation(deps, worldName, mutate);
}

async function deleteEntries(deps: any, state: any, ctx: any, uids: any) {
    const worldName = state.selectedWorldName;
    const revision = state.selectionRevision;
    if (!worldName || !Array.isArray(uids) || uids.length === 0) return 0;
    const targetUids = [...uids];
    const mutate = async (save = (data: any) => deps.saveWorldInfo(worldName, data, true)) => {
        const data = await deps.loadWorldInfo(worldName);
        if (!data?.entries) return 0;
        if (worldName === state.selectedWorldName && targetUids.map(String).includes(state.selectedEntryUid) && ctx.isSelectionBlocked()) return 0;
        let deleted = 0;
        for (const uid of targetUids) {
            const key = data.entries[String(uid)] !== undefined ? String(uid) : String(Number(uid));
            if (data.entries[key] === undefined) continue;
            delete data.entries[key];
            if (typeof deps.deleteOriginalDataValue === 'function') deps.deleteOriginalDataValue(data, uid);
            deleted++;
        }
        if (deleted > 0) {
            await save(data);
            if (revision === state.selectionRevision && targetUidsInclude(targetUids, state.selectedEntryUid)) {
                state.selectedEntryUid = '';
            }
        }
        return deleted;
    };
    return ctx.runDestructiveOperation([worldName], () => runSessionMutation(deps, worldName, mutate), 0);
}

function targetUidsInclude(uids: any, selectedUid: any) {
    return uids.map(String).includes(selectedUid);
}

async function setEntriesEnabled(deps: any, state: any, uids: any, enabled: any) {
    const worldName = state.selectedWorldName;
    if (!worldName || !Array.isArray(uids) || uids.length === 0) return 0;
    const targetUids = [...uids];
    const mutate = async (save = (data: any) => deps.saveWorldInfo(worldName, data, true)) => {
        const data = await deps.loadWorldInfo(worldName);
        if (!data?.entries) return 0;
        let updated = 0;
        const nextDisable = !enabled;
        for (const uid of targetUids) {
            const key = data.entries[String(uid)] !== undefined ? String(uid) : String(Number(uid));
            const entry = data.entries[key];
            if (!entry || entry.disable === nextDisable) continue;
            entry.disable = nextDisable;
            if (typeof deps.setOriginalDataValue === 'function') {
                deps.setOriginalDataValue(data, entry.uid, 'disable', nextDisable);
            }
            updated++;
        }
        if (updated > 0) await save(data);
        return updated;
    };
    return runSessionMutation(deps, worldName, mutate);
}
