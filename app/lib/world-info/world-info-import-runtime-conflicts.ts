/** Conflict dialogs and overwrite preparation for World Info imports. */
const WORLD_INFO_IMPORT_CONFLICT_CHOICE = Object.freeze({
    CONFIRM: 'confirm',
    OVERWRITE: 'overwrite',
    SKIP: 'skip',
    CANCEL: 'cancel',
});

export function createWorldInfoImportConflicts({ t, toastr, escapeHtml, showLocalDialog, checkOverwriteExistingData, getWorldNames, deleteWorldInfo, findExistingWorldInfoName, formatting }: Record<string, any>) {
    const { buildWorldInfoImportContextHtml, buildWorldInfoOverwriteButtonLabel, formatWorldInfoImportSummary } = formatting;

    async function showWorldInfoBatchConflictPopup(conflicts: any, signal: any) {
        if (conflicts.length === 0) return WORLD_INFO_IMPORT_CONFLICT_CHOICE.CONFIRM;
        const conflictItems = conflicts.map((conflict: any) => `${conflict.file.name} → ${conflict.existingName}`);
        const result = await showLocalDialog({ scope: 'world-info', signal, title: t`World Info import conflicts`, message: `${t`Some selected files will overwrite existing World Info.`}\n${t`Choose how to handle these conflicts before the batch starts.`}`, list: { items: conflictItems, moreLabel: t`Show remaining conflicts` }, actions: [{ id: 'overwrite', label: t`Overwrite all`, variant: 'destructive' }, { id: 'confirm', label: t`Ask for each conflict` }, { id: 'skip', label: t`Skip all` }, { id: 'cancel', label: t`Cancel batch` }], initialFocus: 'cancel' });
        return Object.values(WORLD_INFO_IMPORT_CONFLICT_CHOICE).includes(result?.action) ? result.action : WORLD_INFO_IMPORT_CONFLICT_CHOICE.CANCEL;
    }

    async function prepareWorldInfoImportOverwrite(sanitizedWorldName: any, metadata: any, overwriteMode: any, signal: any) {
        const existingName = findExistingWorldInfoName(sanitizedWorldName);
        if (!existingName) return true;
        if (overwriteMode === WORLD_INFO_IMPORT_CONFLICT_CHOICE.SKIP) return false;
        if (overwriteMode === WORLD_INFO_IMPORT_CONFLICT_CHOICE.OVERWRITE) {
            toastr.info(`Overwriting Existing World Info:<br />${escapeHtml(existingName)}`, t`World Info Import`, { escapeHtml: false });
            if (signal?.aborted) return false;
            if (!await deleteWorldInfo(existingName)) throw new Error('Failed to delete existing World Info');
            return 'deleted';
        }
        const confirmed = await checkOverwriteExistingData('World Info', getWorldNames(), sanitizedWorldName, {
            interactive: true,
            actionName: 'Import',
            contextHtml: buildWorldInfoImportContextHtml(metadata),
            confirm: async ({ title, typeLabel, existing }: Record<string, any>) => (await showLocalDialog({ scope: 'world-info', signal, title, message: `${t`A ${typeLabel} with the same name already exists:`}\n${existing}\n${formatWorldInfoImportSummary(metadata)}\n${t`Do you want to overwrite it?`}`, actions: [{ id: 'overwrite', label: buildWorldInfoOverwriteButtonLabel(metadata), variant: 'destructive' }, { id: 'cancel', label: t`Cancel` }], initialFocus: 'cancel' }))?.action === 'overwrite',
        });
        if (!confirmed || signal?.aborted) return false;
        if (!await deleteWorldInfo(existingName)) throw new Error('Failed to delete existing World Info');
        return 'deleted';
    }

    return { showWorldInfoBatchConflictPopup, prepareWorldInfoImportOverwrite };
}
