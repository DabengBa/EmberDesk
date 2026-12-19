import notificationOwner from '../../compat/workspace-notifications.js';
import { deleteWorldInfoWithCascade as runDeleteWorldInfoWithCascade } from './world-info-book-ui-operations.js';
import { promptForWorldInfoName } from './world-info-book-ui-dialogs.js';
import { duplicateWorldInfoBook } from './world-info-book-ui-commands.js';

const toastr = notificationOwner.native ?? notificationOwner;

/** Interactive book management and reference cascade feedback. */
export function createWorldInfoBookUi({ getFreeWorldName, showLocalDialog, t, createNewWorldInfo, getSelectedWorldInfoEditorName, loadWorldInfo, download, renameWorldInfo, saveWorldInfo, updateWorldInfoList, selectWorldInfoEditorName, hideWorldEditor, getRequestHeaders, flushDeletedWorldsFromUI, saveSettingsDebounced, deleteWorldInfo, runDestructiveOperation = (_names, operation) => operation() }) {
    async function promptToCreateWorldInfo() {
        const finalName = await promptForWorldInfoName({
            getFreeWorldName, showLocalDialog, t,
            title: t`Create a new World Info`, createLabel: t`Create`,
        });

        if (!finalName) {
            return false;
        }

        return await createNewWorldInfo(finalName, { interactive: true });
    }

    async function exportCurrentWorldInfo() {
        const worldName = getSelectedWorldInfoEditorName();
        if (!worldName) {
            return false;
        }

        const data = await loadWorldInfo(worldName);
        if (!data) {
            return false;
        }

        download(JSON.stringify(data), `${worldName}.json`, 'application/json');
        return true;
    }

    async function getCurrentWorldInfoEditorState() {
        const worldName = getSelectedWorldInfoEditorName();
        if (!worldName) {
            return { worldName: '', data: null };
        }

        return {
            worldName,
            data: await loadWorldInfo(worldName),
        };
    }

    async function renameCurrentWorldInfo() {
        const { worldName, data } = await getCurrentWorldInfoEditorState();
        if (!worldName || !data) {
            return false;
        }

        return await renameWorldInfo(worldName, data);
    }

    async function duplicateCurrentWorldInfo() {
        const { worldName, data } = await getCurrentWorldInfoEditorState();
        if (!worldName || !data) {
            return false;
        }

        return duplicateWorldInfoBook({
            worldName, getFreeWorldName, showLocalDialog, t, loadWorldInfo, saveWorldInfo,
            updateWorldInfoList, selectWorldInfoEditorName, hideWorldEditor, runDestructiveOperation,
            promptForWorldInfoName,
        });
    }

    async function deleteWorldInfoWithCascade(worldName) {
        // Confirmation defaults: initialFocus: 'cancel'; id: 'cancel', label: t`Cancel`;
        // id: 'delete', label: t`Delete`, variant: 'destructive';
        // id: 'all', label: t`Delete ${worldInfos.length} linked world book(s)`, variant: 'destructive';
        // This action is irreversible!
        return runDeleteWorldInfoWithCascade({
            worldName, getRequestHeaders, showLocalDialog, t, toastr, runDestructiveOperation,
            deleteWorldInfo, flushDeletedWorldsFromUI, saveSettingsDebounced,
        });
    }

    async function deleteCurrentWorldInfo() {
        const worldName = getSelectedWorldInfoEditorName();
        if (!worldName) {
            return false;
        }

        return await deleteWorldInfoWithCascade(worldName);
    }
    return { promptToCreateWorldInfo, exportCurrentWorldInfo, renameCurrentWorldInfo, duplicateCurrentWorldInfo, deleteCurrentWorldInfo };
}
