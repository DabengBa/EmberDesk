let preparedPanels;

export function installWorkspacePanelsModule(panels) {
    preparedPanels = panels;
}

export async function loadWorkspacePanelsModule() {
    if (!preparedPanels) {
        throw new Error('Workspace panels have not been prepared');
    }
    return preparedPanels;
}

export function getDefaultWorkspaceReactFeatures() {
    return {
        reactPages: {
            settings: true,
        },
        reactPanels: {
            mainChatMessageList: true,
            worldInfo: true,
            characterAuthoring: true,
        },
    };
}

export function isReactWorkspacePanelEnabled(kind, features = getDefaultWorkspaceReactFeatures()) {
    return Boolean(features?.reactPanels?.[kind]);
}
