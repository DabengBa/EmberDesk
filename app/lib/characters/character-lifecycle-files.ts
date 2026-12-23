import { createCharacterImportExportOperations } from './import-export.ts';
import { createCharacterCardOperations } from './card-operations.ts';
import { replaceCharacterCard } from './card-replacement.ts';
import { installExternalCharacterImportProcessor } from './external-import.ts';
import toastr from '../notifications.ts';
import {
    getCharacters,
    getCharacterCardTarget,
    getRequestHeaders,
    getThumbnailUrl,
    getUserName,
    openCharacterChat,
    resetCharacterSearch,
    state,
    select_rm_info,
    t,
    escapeHtmlForLifecycle,
    Popup,
    POPUP_RESULT,
} from './character-lifecycle-context.ts';

export interface CharacterFileOperations {
    processDroppedFiles: (...args: any[]) => Promise<unknown>;
    importFromURL: (...args: any[]) => Promise<unknown>;
    openCharacterFilePicker: (...args: any[]) => unknown;
    importSelectedCharacterFiles: (...args: any[]) => Promise<unknown>;
    chooseCharacterReplacement: (...args: any[]) => Promise<unknown>;
    replaceCharacterFromFile: (...args: any[]) => Promise<unknown>;
}

let characterFiles: CharacterFileOperations | undefined;

export function installCharacterFileOperations({ importFromExternalUrl, importTags, tag_import_setting, scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices }: Record<string, any>): CharacterFileOperations {
    if (characterFiles) return characterFiles;

    const imports = createCharacterImportExportOperations({
        toastr, t, fetch: fetch.bind(globalThis), getRequestHeaders,
        scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices,
        importTags, tag_import_setting, getCharacters,
        getCharactersList: () => state.characters,
        getThisChid: () => state.this_chid,
        getName1: () => getUserName(),
        getIsSendPress: () => state.is_send_press,
        getThumbnailUrl,
        select_rm_info,
        resetCharacterSearch,
    });
    const replacement = createCharacterCardOperations({
        toastr, t, escapeHtml: escapeHtmlForLifecycle, POPUP_RESULT, Popup, replaceCharacterCard, importFromExternalUrl,
        openCharacterChat,
        getCardTarget: getCharacterCardTarget,
        processDroppedFiles: imports.processDroppedFiles,
    });
    installExternalCharacterImportProcessor(imports.importExternalCharacterFile);
    return characterFiles = {
        processDroppedFiles: imports.processDroppedFiles,
        importFromURL: imports.importFromURL,
        openCharacterFilePicker: imports.openCharacterFilePicker,
        importSelectedCharacterFiles: imports.importSelectedCharacterFiles,
        chooseCharacterReplacement: replacement.chooseCharacterReplacement,
        replaceCharacterFromFile: replacement.replaceCharacterFromFile,
    };
}

export function getCharacterFileOperations(): CharacterFileOperations {
    if (!characterFiles) throw new Error('Character file operations are not installed.');
    return characterFiles;
}
