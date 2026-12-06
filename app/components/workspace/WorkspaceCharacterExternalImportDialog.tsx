import { useSyncExternalStore } from 'react';
import {
    getCharacterLibraryPanelProps,
    getCharacterLibraryPanelServerProps,
    subscribeCharacterLibraryPanelProps,
} from '../../compat/character-library-panel-props';
import { ExternalImportDialog } from '../character-library/ExternalImportDialog';

export function WorkspaceCharacterExternalImportDialog() {
    const props = useSyncExternalStore(
        subscribeCharacterLibraryPanelProps,
        getCharacterLibraryPanelProps,
        getCharacterLibraryPanelServerProps,
    );
    const externalImport = props?.externalImport;
    if (!externalImport?.open) return null;

    return <ExternalImportDialog
        importLink={externalImport.importLink}
        close={externalImport.close}
        openFilePicker={externalImport.openFilePicker}
    />;
}
