import type {
    CharacterLibraryPanelBridge,
    CharacterLibraryPanelState,
} from '../components/character-library/CharacterLibraryPanel';
import type { CharacterLibraryToolbarBridge } from '../components/character-library/CharacterLibraryToolbar';
import type { CharacterLibraryToolbarState } from '../lib/character-library-helpers';

export const CHARACTER_LIBRARY_PANEL_PROPS_EVENT = 'emberdesk:character-library-panel-props';

export interface CharacterLibraryPanelProps {
    panel: CharacterLibraryPanelState | null;
    toolbar: CharacterLibraryToolbarState | null;
    panelBridge: CharacterLibraryPanelBridge;
    toolbarBridge: CharacterLibraryPanelBridge & CharacterLibraryToolbarBridge;
    externalImport?: {
        open: boolean;
        importLink(input: string): Promise<'character' | 'lorebook' | 'skipped' | 'failed'>;
        close(): void;
        openFilePicker(): void;
    } | null;
}

type CharacterLibraryPanelScope = typeof globalThis & {
    __emberDeskCharacterLibraryPanelProps?: CharacterLibraryPanelProps | null;
};

function panelScope(): CharacterLibraryPanelScope {
    return globalThis as CharacterLibraryPanelScope;
}

export function publishCharacterLibraryPanelProps(props: CharacterLibraryPanelProps): void {
    panelScope().__emberDeskCharacterLibraryPanelProps = props;
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new Event(CHARACTER_LIBRARY_PANEL_PROPS_EVENT));
    }
}

export function getCharacterLibraryPanelProps(): CharacterLibraryPanelProps | null {
    return panelScope().__emberDeskCharacterLibraryPanelProps ?? null;
}

export function getCharacterLibraryPanelServerProps(): CharacterLibraryPanelProps | null {
    return null;
}

export function subscribeCharacterLibraryPanelProps(listener: () => void): () => void {
    if (typeof document === 'undefined') return () => undefined;
    document.addEventListener(CHARACTER_LIBRARY_PANEL_PROPS_EVENT, listener);
    return () => document.removeEventListener(CHARACTER_LIBRARY_PANEL_PROPS_EVENT, listener);
}

export function clearCharacterLibraryPanelProps(): void {
    panelScope().__emberDeskCharacterLibraryPanelProps = null;
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new Event(CHARACTER_LIBRARY_PANEL_PROPS_EVENT));
    }
}
