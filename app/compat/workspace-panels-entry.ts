import * as workspacePanels from '../workspace-panels';

export async function prepareWorkspacePanels() {
    // Native controllers and React startup share this module instance.
    const bridgePath = new URL('/scripts/workspace-panels-react-bridge.js', location.href).href;
    const { installWorkspacePanelsModule } = await import(/* @vite-ignore */ bridgePath);
    installWorkspacePanelsModule({ ...workspacePanels });
}
