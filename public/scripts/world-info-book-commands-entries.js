export function getFreeWorldEntryUid(data) {
    if (!data || !('entries' in data)) {
        return null;
    }

    const MAX_UID = 1_000_000; // <- should be safe enough :)
    for (let uid = 0; uid < MAX_UID; uid++) {
        if (uid in data.entries) {
            continue;
        }
        return uid;
    }

    return null;
}

export async function moveWorldInfoEntry({ sourceName, targetName, uid, deleteOriginal = true, world_names, toastr, t, runDestructiveOperation, loadWorldInfo, isWorldInfoDeletionBlocked, getFreeWorldEntryUid, deleteWIOriginalDataValue, saveWorldInfo, getSelectedWorldInfoEditorName, reloadEditor, getFreeWorldEntryUidForTarget = getFreeWorldEntryUid }) {
    if (sourceName === targetName) {
        return false;
    }

    if (!world_names.includes(sourceName)) {
        toastr.error(t`Source lorebook '${sourceName}' not found.`);
        console.error(`[WI Move] Source lorebook '${sourceName}' does not exist.`);
        return false;
    }

    if (!world_names.includes(targetName)) {
        toastr.error(t`Target lorebook '${targetName}' not found.`);
        console.error(`[WI Move] Target lorebook '${targetName}' does not exist.`);
        return false;
    }

    return runDestructiveOperation([sourceName, targetName], () => performWorldInfoEntryMove({
        sourceName, targetName, uid, deleteOriginal, toastr, t, loadWorldInfo,
        isWorldInfoDeletionBlocked, getFreeWorldEntryUidForTarget,
        deleteWIOriginalDataValue, saveWorldInfo, getSelectedWorldInfoEditorName, reloadEditor,
    }));
}

async function performWorldInfoEntryMove({ sourceName, targetName, uid, deleteOriginal, toastr, t, loadWorldInfo, isWorldInfoDeletionBlocked, getFreeWorldEntryUidForTarget, deleteWIOriginalDataValue, saveWorldInfo, getSelectedWorldInfoEditorName, reloadEditor }) {
    const entryUidString = String(uid);

    try {
        const sourceData = await loadWorldInfo(sourceName);
        const targetData = await loadWorldInfo(targetName);

        // Both books are written below, including the source for a copy.
        if (isWorldInfoDeletionBlocked?.(sourceName) || isWorldInfoDeletionBlocked?.(targetName)) return false;

        if (!sourceData || !sourceData.entries) {
            toastr.error(t`Failed to load data for source lorebook '${sourceName}'.`);
            console.error(`[WI Move] Could not load source data for '${sourceName}'.`);
            return false;
        }
        if (!targetData || !targetData.entries) {
            toastr.error(t`Failed to load data for target lorebook '${targetName}'.`);
            console.error(`[WI Move] Could not load target data for '${targetName}'.`);
            return false;
        }

        if (!sourceData.entries[entryUidString]) {
            toastr.error(t`Entry not found in source lorebook '${sourceName}'.`);
            console.error(`[WI Move] Entry UID ${entryUidString} not found in '${sourceName}'.`);
            return false;
        }

        const entryToMove = structuredClone(sourceData.entries[entryUidString]);
        const newUid = getFreeWorldEntryUidForTarget(targetData);
        if (newUid === null) {
            console.error(`[WI Move] Failed to get a free UID in '${targetName}'.`);
            return false;
        }

        entryToMove.uid = newUid;
        // Place the entry at the end of the target lorebook
        const maxDisplayIndex = Object.values(targetData.entries).reduce((max, entry) => Math.max(max, entry.displayIndex ?? -1), -1);
        entryToMove.displayIndex = maxDisplayIndex + 1;
        targetData.entries[newUid] = entryToMove;

        if (deleteOriginal) {
            delete sourceData.entries[entryUidString];
            // Remove from originalData if it exists
            deleteWIOriginalDataValue(sourceData, entryUidString);
            // TODO: setWIOriginalDataValue
            console.debug(`[WI Move] Removed entry UID ${entryUidString} from source '${sourceName}'.`);
        }

        await saveWorldInfo(targetName, targetData, true);
        console.debug(`[WI Move] Saved target lorebook '${targetName}'.`);
        await saveWorldInfo(sourceName, sourceData, true);
        console.debug(`[WI Move] Saved source lorebook '${sourceName}'.`);

        console.log(`[WI Move] ${entryToMove.comment} ${deleteOriginal ? 'moved' : 'copied'} successfully to '${targetName}'.`);

        // Check if the currently viewed book in the editor is the source or target and reload it
        const currentEditorBookName = getSelectedWorldInfoEditorName();
        if (currentEditorBookName === sourceName || currentEditorBookName === targetName) {
            await reloadEditor(currentEditorBookName);
        }

        toastr.success(deleteOriginal
            ? t`Entry moved successfully from '${sourceName}' to '${targetName}'.`
            : t`Entry copied successfully to '${targetName}'.`);

        return true;
    } catch (error) {
        toastr.error(t`An unexpected error occurred while moving the entry: ${error.message}`);
        console.error('[WI Move] Unexpected error:', error);
        return false;
    }
}
