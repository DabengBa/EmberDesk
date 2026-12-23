import { world_names } from './world-info-state.ts';

export async function duplicateWorldInfoBook({ worldName, getFreeWorldName, showLocalDialog, t, loadWorldInfo, saveWorldInfo, updateWorldInfoList, selectWorldInfoEditorName, hideWorldEditor, runDestructiveOperation, promptForWorldInfoName }: Record<string, any>) {
    const finalName = await promptForWorldInfoName({
        getFreeWorldName, showLocalDialog, t, worldName,
        title: t`Create a new World Info?`, createLabel: t`Create`,
    });

    if (!finalName) {
        return false;
    }

    return runDestructiveOperation([worldName, finalName], async () => {
        const latestData = await loadWorldInfo(worldName);
        if (!latestData) return false;
        await saveWorldInfo(finalName, latestData, true);
        await updateWorldInfoList();

        if (world_names.includes(finalName)) {
            await selectWorldInfoEditorName(finalName);
        } else {
            await hideWorldEditor();
        }

        return true;
    });
}
