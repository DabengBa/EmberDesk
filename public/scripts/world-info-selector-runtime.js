/** Selector subscription surface shared by the native facade and React workbench. */
export function createWorldInfoSelectorRuntime({ getSession, selectWorldInfoEditorName, getSelectedWorldInfoEditorName, setWorldInfoGlobalActiveNames, getWorldInfoShell }) {
    return {
        getSnapshot: () => getSession().getSelectorSnapshot(),
        subscribe: listener => getSession().subscribeSelectors(listener),
        setGlobalActiveNames: names => { setWorldInfoGlobalActiveNames(names); },
        async selectEditorName(name) {
            await selectWorldInfoEditorName(name);
            if (getSelectedWorldInfoEditorName() === name) {
                await getWorldInfoShell().openWorldInfoPanel();
            }
        },
    };
}
