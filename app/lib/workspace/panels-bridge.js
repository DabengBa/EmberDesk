// Runtime seam installed by workspace-entry.ts so plain-JS domain modules and
// Node unit tests stay decoupled from the TSX React panels bundle.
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
