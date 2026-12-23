/** Dedicated adapters from the workbench session/commands to the public facade API. */
export function createWorldInfoWorkbenchFacade({ getSession, getWorldNames, getDepth, isWorldInfoImportBusy, getSelectorRuntime }: Record<string, any>) {
    function getSelectedEntryUid() {
        return getSession().getSelectedEntryUid();
    }

    function setSelectionBlocked(guard: any) {
        getSession().setSelectionBlocked(guard);
    }

    function setOperationListener(listener: any) {
        getSession().setOperationListener(listener);
    }

    async function getEntrySummaries() {
        return getSession().getEntrySummaries();
    }

    async function getEntryDetail(uid = getSession().getSelectedEntryUid()) {
        return getSession().getSelectedEntryDetail(uid);
    }


    async function getReactPanelState(meta = {}) {
        const names = getWorldNames();
        const state = await getSession().getReactPanelState({
            worldNames: Array.isArray(names) ? names : [],
            importBusy: isWorldInfoImportBusy(),
            scanDepth: getDepth(),
            ...meta,
        });
        return { ...state, selectorRuntime: getSelectorRuntime() };
    }

    return {
        getWorldInfoWorkbenchSelectedEntryUid: getSelectedEntryUid,
        setWorldInfoSelectionBlocked: setSelectionBlocked,
        setWorldInfoOperationListener: setOperationListener,
        getWorldInfoWorkbenchEntrySummaries: getEntrySummaries,
        getWorldInfoWorkbenchEntryDetail: getEntryDetail,
        getWorldInfoReactPanelState: getReactPanelState,
    };
}
