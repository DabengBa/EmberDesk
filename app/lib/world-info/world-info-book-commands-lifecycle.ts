import { world_names, selected_world_info, setWorldNames } from './world-info-state.ts';

export async function renameWorldInfo({
    name, data, showLocalDialog, t, equalsIgnoreCaseAndAccents,
    isWorldInfoDeletionBlocked, runDestructiveOperation, loadWorldInfo,
    saveWorldInfo, deleteWorldInfoUnlocked, setWorldInfoGlobalActiveNames,
    updateWorldInfoLinks, selectWorldInfoEditorName, toastr,
}: Record<string, any>) {
    const oldName = name;
    const result = await showLocalDialog({ scope: 'world-info', title: t`Rename World Info`, fields: [{ type: 'text', name: 'name', label: t`Enter a new name:`, value: oldName }], actions: [{ id: 'rename', label: t`Rename`, variant: 'primary' }, { id: 'cancel', label: t`Cancel` }], initialFocus: 'name' });
    const newName = result?.action === 'rename' ? result.values.name : null;

    if (oldName === newName || !newName) {
        console.debug('World info rename cancelled');
        return false;
    }
    if (equalsIgnoreCaseAndAccents(oldName, newName)) {
        toastr.warning(t`Name not accepted, as it is the same as before (ignoring case and accents).`, t`Rename World Info`);
        return false;
    }
    if (isWorldInfoDeletionBlocked?.(oldName)) return false;

    return runDestructiveOperation([oldName, newName], async () => {
        const entryPreviouslySelected = selected_world_info.findIndex((e) => e === oldName);

        // The confirmation dialog may have been open while a draft was saved.
        const latestData = loadWorldInfo ? await loadWorldInfo(oldName) : data;
        if (!latestData) return false;
        const renamedData = 'name' in latestData ? { ...latestData, name: newName } : latestData;
        await saveWorldInfo(newName, renamedData, true);
        let deleted = false;
        try {
            deleted = await deleteWorldInfoUnlocked(oldName);
        } catch (error) {
            console.error('Failed to delete the original World Info after renaming:', error);
        }
        if (!deleted) {
            toastr.error(t`The new World Info was saved, but the original could not be deleted.`);
            return false;
        }

        // Both writes are confirmed. A failed optional list refresh must not
        // hide the known new identity or prevent activation from following it.
        if (!world_names.includes(newName)) {
            setWorldNames([...world_names, newName]);
        }

        if (entryPreviouslySelected !== -1) {
            // Preserve activation edits made while awaiting I/O instead of
            // restoring an obsolete whole list.
            const active = selected_world_info.filter(name => name !== oldName && name !== newName);
            (active as any[]).splice(Math.min(entryPreviouslySelected, active.length), 0, newName);
            setWorldInfoGlobalActiveNames(active);
        }

        await updateWorldInfoLinks(oldName, newName);
        await selectWorldInfoEditorName(newName);
        return true;
    });
}

export async function deleteWorldInfoUnlocked({ worldInfoName, world_names, isWorldInfoDeletionBlocked, getRequestHeaders, flushDeletedWorldsFromUI }: Record<string, any>) {
    if (!world_names.includes(worldInfoName) || isWorldInfoDeletionBlocked?.(worldInfoName)) {
        return false;
    }

    const response = await fetch('/api/worldinfo/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ name: worldInfoName }),
    });

    if (!response.ok) {
        return false;
    }

    await flushDeletedWorldsFromUI([worldInfoName]);
    return true;
}

export async function createNewWorldInfo({
    worldName, interactive, getSanitizedFilename, equalsIgnoreCaseAndAccents,
    checkOverwriteExistingData, showLocalDialog, t, toastr,
    runDestructiveOperation, deleteWorldInfoUnlocked, saveWorldInfo,
    updateWorldInfoList, selectWorldInfoEditorName, hideWorldEditor,
}: Record<string, any>) {
    const worldInfoTemplate = { entries: {} };

    if (!worldName) {
        return false;
    }

    const sanitizedWorldName = await getSanitizedFilename(worldName);
    const existingName = world_names.find((name: any) => equalsIgnoreCaseAndAccents(name, sanitizedWorldName));

    const allowed = await checkOverwriteExistingData('World Info', world_names, sanitizedWorldName, { interactive, actionName: 'Create', confirm: async ({ title, typeLabel, existing }: Record<string, any>) => (await showLocalDialog({ scope: 'world-info', title, message: `${t`A ${typeLabel} with the same name already exists:`}\n${existing}\n${t`Do you want to overwrite it?`}`, actions: [{ id: 'overwrite', label: t`Overwrite`, variant: 'destructive' }, { id: 'cancel', label: t`Cancel` }], initialFocus: 'cancel' }))?.action === 'overwrite' });
    if (!allowed) {
        return false;
    }

    return runDestructiveOperation([existingName || sanitizedWorldName], async () => {
        if (existingName) {
            try {
                if (!await deleteWorldInfoUnlocked(existingName)) {
                    throw new Error(`Failed to delete existing World Info '${existingName}' before overwrite.`);
                }
            } catch (error) {
                toastr.error(t`Failed to delete World Info.`);
                console.error('Failed to delete existing World Info before overwrite:', error);
                return false;
            }
        }

        await saveWorldInfo(worldName, worldInfoTemplate, true);
        await updateWorldInfoList();

        // The save is confirmed; a failed or stale list refresh must not
        // hide the known new book or prevent the editor from selecting it.
        if (!world_names.includes(worldName)) {
            setWorldNames([...world_names, worldName]);
        }

        if (world_names.includes(worldName)) {
            await selectWorldInfoEditorName(worldName);
        } else {
            await hideWorldEditor();
        }

        return true;
    });
}
