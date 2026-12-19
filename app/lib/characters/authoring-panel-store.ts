import type { AuthoringCommands } from '../../compat/workspace-commands';
import type { RuntimePort } from '../../compat/runtime-port';
import { createPanelPropsBridge } from '../../compat/panel-props-store';

export const CHARACTER_AUTHORING_PANEL_PROPS_EVENT = 'emberdesk:character-authoring-panel-props';

export interface CharacterAuthoringPanelProps {
    state: unknown;
    commands: AuthoringCommands;
    runtime: RuntimePort;
}

const bridge = createPanelPropsBridge<CharacterAuthoringPanelProps>(CHARACTER_AUTHORING_PANEL_PROPS_EVENT, '__emberDeskCharacterAuthoringPanelProps');

export function publishCharacterAuthoringPanelProps(props: CharacterAuthoringPanelProps): void {
    bridge.publish(props);
}

export function getCharacterAuthoringPanelProps(): CharacterAuthoringPanelProps | null {
    return bridge.get();
}

export function getCharacterAuthoringPanelServerProps(): CharacterAuthoringPanelProps | null {
    return bridge.getServer();
}

export function subscribeCharacterAuthoringPanelProps(listener: () => void): () => void {
    return bridge.subscribe(listener);
}

export function clearCharacterAuthoringPanelProps(): void {
    bridge.clear();
}
