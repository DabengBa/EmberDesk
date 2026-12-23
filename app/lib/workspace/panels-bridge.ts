// Runtime seam installed by workspace-entry.ts so plain-JS domain modules and
// Node unit tests stay decoupled from the TSX React panels bundle.
let preparedPanels: Record<string, unknown> | undefined;

export function installWorkspacePanelsModule(panels: Record<string, unknown> | undefined): void {
    preparedPanels = panels;
}

export async function loadWorkspacePanelsModule(): Promise<Record<string, unknown>> {
    if (!preparedPanels) {
        throw new Error('Workspace panels have not been prepared');
    }
    return preparedPanels;
}
