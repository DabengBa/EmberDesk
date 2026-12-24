import type {
    CharacterLibraryPanelBridge,
    CharacterLibraryPanelState,
} from '../../components/character-library/CharacterLibraryPanel';
import type { CharacterLibraryToolbarBridge } from '../../components/character-library/CharacterLibraryToolbar';
import type { CharacterLibraryToolbarState } from '../character-library-helpers';
import { createPanelPropsBridge } from '../workspace/panel-props-store';

const CHARACTER_LIBRARY_PANEL_PROPS_EVENT = 'emberdesk:character-library-panel-props';

export interface CharacterLibraryPanelProps {
    panel: CharacterLibraryPanelState | null;
    toolbar: CharacterLibraryToolbarState | null;
    panelBridge: CharacterLibraryPanelBridge;
    toolbarBridge: CharacterLibraryPanelBridge & CharacterLibraryToolbarBridge;
    externalImport?: {
        open: boolean;
        importLink: (input: string) => Promise<'character' | 'lorebook' | 'skipped' | 'failed'>;
        close: () => void;
        openFilePicker: () => void;
    } | null;
}

const bridge = createPanelPropsBridge<CharacterLibraryPanelProps>(CHARACTER_LIBRARY_PANEL_PROPS_EVENT, '__emberDeskCharacterLibraryPanelProps');

export function publishCharacterLibraryPanelProps(props: CharacterLibraryPanelProps): void {
    bridge.publish(props);
}

export function getCharacterLibraryPanelProps(): CharacterLibraryPanelProps | null {
    return bridge.get();
}

export function getCharacterLibraryPanelServerProps(): CharacterLibraryPanelProps | null {
    return bridge.getServer();
}

export function subscribeCharacterLibraryPanelProps(listener: () => void): () => void {
    return bridge.subscribe(listener);
}

export function clearCharacterLibraryPanelProps(): void {
    bridge.clear();
}
