import notificationOwner from '../notifications.ts';
import { world_names } from './world-info-state.ts';
import {
    createWorldInfoEntryFromEditor as createEntryFromEditor,
    promptApplyWorldInfoCurrentSorting as promptApplySorting,
    promptMoveOrCopyWorldInfoEntry as promptMoveOrCopyEntry,
    setWorldInfoEntriesEnabled,
} from './world-info-editor-ui-dialogs.ts';

const toastr = notificationOwner.native ?? notificationOwner;

/** Interactive editor commands; the workbench session remains the sole editor owner. */
export function createWorldInfoEditorUi({ getWorldInfoWorkbenchSession, worldInfoRepository, loadWorldInfo, createWorldInfoEntry, showLocalDialog, t, moveWorldInfoEntry }: Record<string, any>) {
    async function createWorldInfoEntryFromEditor() {
        // Preserve the repository serialization contract: worldInfoRepository.mutate(worldName, async save => { await save(data); await session.selectEntry(entry.uid); }
        return await createEntryFromEditor({ getWorldInfoWorkbenchSession, worldInfoRepository, loadWorldInfo, createWorldInfoEntry });
    }

    /** Backfill empty entry memos with primary keywords. */
    async function backfillWorldInfoMemosFromWorkbench() {
        const session = getWorldInfoWorkbenchSession();
        const counter = await session.backfillMemos();
        if (counter > 0) {
            toastr.info(t`Backfilled ${counter} titles`);
        }
        return counter;
    }

    /**
     * Prompt for a start number then rewrite entry `order` values to follow the
     * currently displayed sorting (workbench command).
     * @returns {Promise<number|false>} count of updated entries, or false when cancelled
     */
    async function promptApplyWorldInfoCurrentSorting() {
        // Source contract: captureSelectionGuard() … await showLocalDialog … !isCurrent() … session.applySortingAsOrder
        // is performed by the delegated owner in ./world-info-editor-ui-dialogs.js.
        return await promptApplySorting({ getWorldInfoWorkbenchSession, loadWorldInfo, showLocalDialog, t, toastr });
    }

    /**
     * Confirm then delete multiple entries in the selected world (workbench command).
     * @param {Array<string|number>} uids
     * @returns {Promise<number|false>} count of deleted entries, or false when cancelled
     */
    async function bulkDeleteWorldInfoEntries(uids: any) {
        const session = getWorldInfoWorkbenchSession();
        if (!session.getSelectedWorldName() || !Array.isArray(uids) || uids.length === 0) {
            return false;
        }

        const isCurrent = session.captureSelectionGuard();
        const confirmation = await showLocalDialog({ scope: 'world-info', title: t`Delete ${uids.length} world info entries?`, message: t`This action is irreversible!`, actions: [{ id: 'delete', label: t`Delete`, variant: 'destructive' }, { id: 'cancel', label: t`Cancel` }] });
        if (confirmation?.action !== 'delete' || !isCurrent()) {
            return false;
        }

        const deleted = await session.deleteEntries(uids);
        if (deleted > 0) {
            toastr.info(t`Deleted ${deleted} entries`);
        }
        return deleted;
    }

    /**
     * Enable or disable multiple entries in the selected world (workbench command).
     * @param {Array<string|number>} uids
     * @param {boolean} enabled
     * @returns {Promise<number>} count of updated entries
     */
    async function bulkSetWorldInfoEntriesEnabled(uids: any, enabled: any) {
        return await setWorldInfoEntriesEnabled({ uidList: uids, enabled, getWorldInfoWorkbenchSession, toastr, t });
    }

    /**
     * Move or copy an entry to another lorebook via confirm popup (workbench command
     * and legacy card button share this path).
     * @param {string|number} uid
     * @param {string} [sourceWorld] defaults to the workbench-selected world
     * @returns {Promise<boolean>}
     */
    async function promptMoveOrCopyWorldInfoEntry(uid: any, sourceWorld = '') {
        return await promptMoveOrCopyEntry({ uid, sourceWorld, getWorldInfoWorkbenchSession, world_names, loadWorldInfo, showLocalDialog, t, toastr, moveWorldInfoEntry });
    }
    return { createWorldInfoEntryFromEditor, backfillWorldInfoMemosFromWorkbench, promptApplyWorldInfoCurrentSorting, bulkDeleteWorldInfoEntries, bulkSetWorldInfoEntriesEnabled, promptMoveOrCopyWorldInfoEntry };
}
