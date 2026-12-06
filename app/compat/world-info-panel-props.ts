import type { WorldInfoCommands } from './workspace-commands';
import type { WorldInfoWorkspacePanelState } from '../world-info-workbench';
import type { RuntimePort } from './runtime-port';

export const WORLD_INFO_PANEL_PROPS_EVENT = 'emberdesk:world-info-panel-props';

export interface WorldInfoPanelProps {
    state: WorldInfoWorkspacePanelState;
    commands: WorldInfoCommands;
    runtime: RuntimePort;
}

type WorldInfoPanelScope = typeof globalThis & {
    __emberDeskWorldInfoPanelProps?: WorldInfoPanelProps | null;
};

function panelScope(): WorldInfoPanelScope {
    return globalThis as WorldInfoPanelScope;
}

export function publishWorldInfoPanelProps(props: WorldInfoPanelProps): void {
    panelScope().__emberDeskWorldInfoPanelProps = props;
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new Event(WORLD_INFO_PANEL_PROPS_EVENT));
    }
}

export function getWorldInfoPanelProps(): WorldInfoPanelProps | null {
    return panelScope().__emberDeskWorldInfoPanelProps ?? null;
}

export function getWorldInfoServerProps(): WorldInfoPanelProps | null {
    return null;
}

export function subscribeWorldInfoPanelProps(listener: () => void): () => void {
    if (typeof document === 'undefined') return () => undefined;
    document.addEventListener(WORLD_INFO_PANEL_PROPS_EVENT, listener);
    return () => document.removeEventListener(WORLD_INFO_PANEL_PROPS_EVENT, listener);
}

export function clearWorldInfoPanelProps(): void {
    panelScope().__emberDeskWorldInfoPanelProps = null;
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new Event(WORLD_INFO_PANEL_PROPS_EVENT));
    }
}
