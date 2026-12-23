/** Dialog-driven editor commands extracted from the editor UI factory. */

export async function setWorldInfoEntriesEnabled({ uidList, enabled, getWorldInfoWorkbenchSession, toastr, t }: Record<string, any>) {
    const session = getWorldInfoWorkbenchSession();
    const updated = await session.setEntriesEnabled(uidList, enabled);
    if (updated > 0) {
        toastr.info(enabled ? t`Enabled ${updated} entries` : t`Disabled ${updated} entries`);
    }
    return updated;
}

export async function createWorldInfoEntryFromEditor({ getWorldInfoWorkbenchSession, worldInfoRepository, loadWorldInfo, createWorldInfoEntry }: Record<string, any>) {
    const session = getWorldInfoWorkbenchSession();
    const worldName = session.getSelectedWorldName();
    if (!worldName) {
        return null;
    }
    const isCurrent = session.captureSelectionGuard();

    const entry = await worldInfoRepository.mutate(worldName, async (save: any) => {
        const data = await loadWorldInfo(worldName);
        if (!data?.entries) return null;
        const created = createWorldInfoEntry(worldName, data);
        if (!created) return null;
        await save(data);
        return created;
    });
    if (!entry) return null;
    if (isCurrent()) {
        await session.selectEntry(entry.uid);
    }
    return entry;
}

export async function promptApplyWorldInfoCurrentSorting({ getWorldInfoWorkbenchSession, loadWorldInfo, showLocalDialog, t, toastr }: Record<string, any>) {
    const session = getWorldInfoWorkbenchSession();
    const name = session.getSelectedWorldName();
    if (!name) {
        return false;
    }

    const isCurrent = session.captureSelectionGuard();
    const data = await loadWorldInfo(name);
    if (!isCurrent()) {
        return false;
    }
    const entryCount = Object.keys(data?.entries ?? {}).length;
    const moreThan100 = entryCount > 100;

    let content = t`Apply your current sorting to the "Order" field. The Order values will go down from the chosen number.`;
    if (moreThan100) {
        content += '\n' + t`More than 100 entries in this world. If you don't choose a number higher than that, the lower entries will default to 0.` + `\n${t`Usual default: 100`}\n${t`Minimum: ${entryCount}`}`;
    }

    const response = await showLocalDialog({ scope: 'world-info', title: t`Apply Current Sorting`, message: content, fields: [{ type: 'text', name: 'start', label: t`Start number`, value: '100' }], actions: [{ id: 'apply', label: t`Apply`, variant: 'primary' }, { id: 'cancel', label: t`Cancel` }], initialFocus: 'start' });
    const result = response?.action === 'apply' ? response.values.start : null;
    if (!result || !isCurrent()) {
        return false;
    }

    const start = Number(result);
    if (isNaN(start) || start < 0) {
        toastr.error(t`Invalid number: ${result}`, t`Apply Current Sorting`);
        return false;
    }
    if (start < entryCount) {
        toastr.warning(t`A number lower than the entry count has been chosen. All entries below that will default to 0.`, t`Apply Current Sorting`);
    }

    const updated = await session.applySortingAsOrder(start);
    if (updated > 0) {
        toastr.info(t`Updated ${updated} Order values`, 'Apply Custom Sorting');
    } else {
        toastr.info('All values up to date', 'Apply Custom Sorting');
    }
    return updated;
}

export async function promptMoveOrCopyWorldInfoEntry({ uid, sourceWorld = '', getWorldInfoWorkbenchSession, world_names, loadWorldInfo, showLocalDialog, t, toastr, moveWorldInfoEntry }: Record<string, any>) {
    const session = getWorldInfoWorkbenchSession();
    const resolvedSource = sourceWorld || session.getSelectedWorldName();
    if (!resolvedSource) {
        return false;
    }

    const sourceWorldInfo = await loadWorldInfo(resolvedSource);
    if (!sourceWorldInfo) {
        return false;
    }
    const sourceUid = String(uid ?? '');
    const sourceName = sourceWorldInfo.entries?.[sourceUid]?.comment;
    if (sourceName === undefined) {
        return false;
    }

    const targets = world_names.filter((worldName: any) => worldName !== resolvedSource);
    if (targets.length === 0) {
        toastr.warning(t`There are no other lorebooks to move to.`);
        return false;
    }

    const result = await showLocalDialog({ scope: 'world-info', title: t`Move/Copy '${sourceName}' to:`, fields: [{ type: 'select', name: 'target', label: t`Target Lorebook`, value: '', options: [{ value: '', label: `-- ${t`Select Target Lorebook`} --` }, ...targets.map((name: any) => ({ value: name, label: name }))] }], actions: [{ id: 'move', label: t`Move`, variant: 'primary', required: ['target'] }, { id: 'copy', label: t`Copy`, required: ['target'] }, { id: 'cancel', label: t`Cancel` }], initialFocus: 'target' });
    const selectedTargetName = result?.values.target;
    if (!['move', 'copy'].includes(result?.action) || !targets.includes(selectedTargetName)) {
        return false;
    }
    return await moveWorldInfoEntry(resolvedSource, selectedTargetName, sourceUid, { deleteOriginal: result.action === 'move' });
}
