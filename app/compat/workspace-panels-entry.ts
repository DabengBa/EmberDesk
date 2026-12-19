import * as workspacePanels from '../workspace-panels';
import { installWorkspacePanelsModule } from './workspace-panels-bridge.js';

export async function prepareWorkspacePanels() {
    installWorkspacePanelsModule({ ...workspacePanels });
}
