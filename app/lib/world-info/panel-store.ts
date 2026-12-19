import type { WorldInfoCommands } from '../../compat/workspace-commands';
import type { WorldInfoWorkspacePanelState } from '../../world-info-workbench';
import { createPanelPropsBridge } from '../../compat/panel-props-store';

export const WORLD_INFO_PANEL_PROPS_EVENT = 'emberdesk:world-info-panel-props';

export interface WorldInfoPanelProps {
    state: WorldInfoWorkspacePanelState;
    commands: WorldInfoCommands;
}

const bridge = createPanelPropsBridge<WorldInfoPanelProps>(WORLD_INFO_PANEL_PROPS_EVENT, '__emberDeskWorldInfoPanelProps');

export function publishWorldInfoPanelProps(props: WorldInfoPanelProps): void {
    bridge.publish(props);
}

export function getWorldInfoPanelProps(): WorldInfoPanelProps | null {
    return bridge.get();
}

export function getWorldInfoServerProps(): WorldInfoPanelProps | null {
    return bridge.getServer();
}

export function subscribeWorldInfoPanelProps(listener: () => void): () => void {
    return bridge.subscribe(listener);
}

export function clearWorldInfoPanelProps(): void {
    bridge.clear();
}
