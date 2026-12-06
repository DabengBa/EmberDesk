import type { AuthoringCommands } from './workspace-commands';
import type { RuntimePort } from './runtime-port';

export const CHARACTER_AUTHORING_PANEL_PROPS_EVENT = 'emberdesk:character-authoring-panel-props';

export interface CharacterAuthoringPanelProps {
    state: unknown;
    commands: AuthoringCommands;
    runtime: RuntimePort;
}

type CharacterAuthoringPanelScope = typeof globalThis & {
    __emberDeskCharacterAuthoringPanelProps?: CharacterAuthoringPanelProps | null;
};

function panelScope(): CharacterAuthoringPanelScope {
    return globalThis as CharacterAuthoringPanelScope;
}

export function publishCharacterAuthoringPanelProps(props: CharacterAuthoringPanelProps): void {
    panelScope().__emberDeskCharacterAuthoringPanelProps = props;
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new Event(CHARACTER_AUTHORING_PANEL_PROPS_EVENT));
    }
}

export function getCharacterAuthoringPanelProps(): CharacterAuthoringPanelProps | null {
    return panelScope().__emberDeskCharacterAuthoringPanelProps ?? null;
}

export function getCharacterAuthoringPanelServerProps(): CharacterAuthoringPanelProps | null {
    return null;
}

export function subscribeCharacterAuthoringPanelProps(listener: () => void): () => void {
    if (typeof document === 'undefined') return () => undefined;
    document.addEventListener(CHARACTER_AUTHORING_PANEL_PROPS_EVENT, listener);
    return () => document.removeEventListener(CHARACTER_AUTHORING_PANEL_PROPS_EVENT, listener);
}

export function clearCharacterAuthoringPanelProps(): void {
    panelScope().__emberDeskCharacterAuthoringPanelProps = null;
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new Event(CHARACTER_AUTHORING_PANEL_PROPS_EVENT));
    }
}
