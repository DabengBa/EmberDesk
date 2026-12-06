import { useEffect, useSyncExternalStore } from 'react';
import { CharacterLibraryPanel } from '../character-library/CharacterLibraryPanel';
import { CharacterLibraryToolbar } from '../character-library/CharacterLibraryToolbar';
import {
    getCharacterLibraryPanelProps,
    getCharacterLibraryPanelServerProps,
    subscribeCharacterLibraryPanelProps,
} from '../../compat/character-library-panel-props';

export function WorkspaceCharacterLibraryPanel({ part }: { part: 'toolbar' | 'list' }) {
    const props = useSyncExternalStore(
        subscribeCharacterLibraryPanelProps,
        getCharacterLibraryPanelProps,
        getCharacterLibraryPanelServerProps,
    );

    useEffect(() => {
        if (part !== 'toolbar') return;
        const element = document.getElementById('rm_characters_block');
        element?.classList.add('react-character-library-toolbar-active');
        return () => {
            element?.classList.remove('react-character-library-toolbar-active');
        };
    }, [part]);

    if (!props?.panel || !props?.toolbar) {
        return null;
    }

    return part === 'toolbar'
        ? <CharacterLibraryToolbar bridge={props.toolbarBridge} state={props.toolbar} />
        : <CharacterLibraryPanel bridge={props.panelBridge} state={props.panel} />;
}
