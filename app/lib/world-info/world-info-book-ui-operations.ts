import { world_info } from './world-info-state.ts';

export async function deleteWorldInfoWithCascade({
    worldName,
    getRequestHeaders,
    showLocalDialog,
    t,
    toastr,
    runDestructiveOperation,
    deleteWorldInfo,
    flushDeletedWorldsFromUI,
    saveSettingsDebounced,
}: Record<string, any>) {
    let worldInfos = [];
    try {
        const preflight = await fetch('/api/worldinfo/delete-preflight', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ name: worldName }),
        });
        if (preflight.ok) {
            const data = await preflight.json();
            worldInfos = data.worldInfos ?? [];
        }
    } catch {
        // If preflight fails, fall through to simple confirmation.
    }

    const hasBoundCharacters = worldInfos.some((world: any) => world.boundCharacters.length > 0);

    if (hasBoundCharacters) {
        const result = await showLocalDialog({
            scope: 'world-info', title: t`Delete the World/Lorebook: "${worldName}"?`,
            fields: [...worldInfos.map((world: any, index: any) => {
                const otherCount = world.boundCharacters.length - world.deleteCandidateAvatars.length;
                const warning = otherCount > 0 ? ` — ${t`${otherCount} other character(s) are still using this world info.`}` : '';
                return { name: `world-${index}`, type: 'checkbox', label: `${world.name} — ${world.entryCount} ${t`entries`}${warning}`, value: true };
            }), { name: 'clearReferences', type: 'checkbox', label: t`Also clear world info references in bound characters`, value: false }],
            actions: [{ id: 'delete', label: t`Delete`, variant: 'destructive' }, { id: 'all', label: t`Delete ${worldInfos.length} linked world book(s)`, variant: 'destructive' }, { id: 'cancel', label: t`Cancel` }], initialFocus: 'cancel',
        });
        if (!result || result.action === 'cancel') return false;
        const deleteWorlds = worldInfos.filter((world: any, index: any) => result.action === 'all' || result.values[`world-${index}`]).map((world: any) => world.name);
        if (deleteWorlds.length === 0) {
            return false;
        }

        if (result.values.clearReferences) {
            return runDestructiveOperation(deleteWorlds, async () => {
                const response = await fetch('/api/worldinfo/delete-cascade', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({ worlds: deleteWorlds, clear_references: true }),
                });
                if (!response.ok) {
                    toastr.error(t`Failed to delete World Info.`);
                    return false;
                }
                await flushDeletedWorldsFromUI(deleteWorlds);
                return true;
            });
        }
    } else {
        const confirmed = await showLocalDialog({ scope: 'world-info', title: t`Delete the World/Lorebook: "${worldName}"?`, message: t`This action is irreversible!`, actions: [{ id: 'delete', label: t`Delete`, variant: 'destructive' }, { id: 'cancel', label: t`Cancel` }], initialFocus: 'cancel' });
        if (confirmed?.action !== 'delete') {
            return false;
        }
    }

    if (!await deleteWorldInfo(worldName)) {
        toastr.error(t`Failed to delete World Info.`);
        return false;
    }
    if (removeDeletedWorldInfoAuxiliaryReferences(worldName)) {
        saveSettingsDebounced();
    }

    return true;
}

function removeDeletedWorldInfoAuxiliaryReferences(worldName: any) {
    if (!(world_info as Record<string, any>).charLore) {
        return false;
    }

    let changed = false;
    for (let index = (world_info as Record<string, any>).charLore.length - 1; index >= 0; index -= 1) {
        const charLore = (world_info as Record<string, any>).charLore[index];
        if (!charLore.extraBooks?.includes(worldName)) {
            continue;
        }

        const nextBooks = charLore.extraBooks.filter((entry: any) => entry !== worldName);
        if (nextBooks.length === 0) {
            (world_info as Record<string, any>).charLore.splice(index, 1);
        } else {
            charLore.extraBooks = nextBooks;
        }
        changed = true;
    }

    return changed;
}
