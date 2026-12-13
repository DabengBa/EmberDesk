import { createCharacterImportExportOperations } from './import-export.js';
import { createCharacterCardOperations } from './card-operations.js';
import { replaceCharacterCard } from '../../../public/scripts/character-card-replacement.js';
import { installExternalCharacterImportProcessor } from '../../../public/scripts/external-character-import.js';
import toastr from '../../../public/scripts/notifications.js';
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
} from './character-lifecycle-context.js';

export let characterFiles;

export function installCharacterFileOperations({ importFromExternalUrl, importTags, tag_import_setting, scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices }) {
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

export function getCharacterFileOperations() {
    if (!characterFiles) throw new Error('Character file operations are not installed.');
    return characterFiles;
}
