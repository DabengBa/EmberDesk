/** Shared busy state and native controls for World Info imports. */
export function createWorldInfoImportState({ toastr, t }: Record<string, any>) {
    let worldInfoImportBusy = false;
    let worldInfoImportToast: any = null;

    function setWorldImportBusy(isBusy: any, { showToast = true } = {}) {
        worldInfoImportBusy = Boolean(isBusy);
        const importMenu = document.querySelector('#world_import_menu_item');
        const importIcon = importMenu?.querySelector('i');
        const importFile = document.querySelector('#world_import_file');

        if (importFile) (importFile as HTMLInputElement).disabled = worldInfoImportBusy;
        importMenu?.classList.toggle('disabled', worldInfoImportBusy);
        importMenu?.setAttribute('aria-disabled', String(worldInfoImportBusy));

        if (worldInfoImportBusy) {
            importIcon?.classList.remove('fa-file-import');
            importIcon?.classList.add('fa-spinner', 'fa-spin');
            if (showToast && !worldInfoImportToast) {
                worldInfoImportToast = toastr.info(t`Importing World Info...`, t`Please wait`, { timeOut: 0, extendedTimeOut: 0 });
            }
        } else {
            importIcon?.classList.remove('fa-spinner', 'fa-spin');
            importIcon?.classList.add('fa-file-import');
            if (worldInfoImportToast) {
                toastr.clear(worldInfoImportToast, { force: true });
                worldInfoImportToast = null;
            }
        }
    }

    return {
        setWorldImportBusy,
        isWorldInfoImportBusy: () => worldInfoImportBusy,
        getImportToast: () => worldInfoImportToast,
        setImportToast: (toast: any) => { worldInfoImportToast = toast; },
    };
}
