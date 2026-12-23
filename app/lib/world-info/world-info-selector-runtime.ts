/** Selector subscription surface shared by the native facade and React workbench. */
export function createWorldInfoSelectorRuntime({ getSession, selectWorldInfoEditorName, getSelectedWorldInfoEditorName, setWorldInfoGlobalActiveNames, getWorldInfoShell }: Record<string, any>) {
    return {
        getSnapshot: () => getSession().getSelectorSnapshot(),
        subscribe: (listener: any) => getSession().subscribeSelectors(listener),
        setGlobalActiveNames: (names: any) => { setWorldInfoGlobalActiveNames(names); },
        async selectEditorName(name: any) {
            await selectWorldInfoEditorName(name);
            if (getSelectedWorldInfoEditorName() === name) {
                await getWorldInfoShell().openWorldInfoPanel();
            }
        },
    };
}
