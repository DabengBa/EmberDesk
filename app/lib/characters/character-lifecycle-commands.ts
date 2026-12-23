import { createAlternateGreetingsEditor, createCharacterAuthoringMirror } from './authoring-ops.ts';
import toastr from '../notifications.ts';
import {
    Popup,
    POPUP_RESULT,
    POPUP_TYPE,
    callGenericPopup,
    getCharacterSource,
    getCharacterCardTarget,
    renderCreatorNotesFragment,
    saveCharacterDebounced,
    setCharacterSettingsOverrides,
    state,
    t,
    unshallowCharacter,
    updateCharacterRow,
    updateFavButtonState,
} from './character-lifecycle-context.ts';
import { confirmCharacterDeletion } from './character-lifecycle-deletion.ts';
import { createOrEditCharacter } from './character-lifecycle-form.ts';
import { getCharacterFileOperations } from './character-lifecycle-files.ts';
import { duplicateCharacter } from './character-lifecycle-navigation.ts';
import { renameCharacter } from './character-lifecycle-rename.ts';
import { openCharacterWorldPopup } from './character-lifecycle-world-popup.ts';

export function toggleCharacterFormFavorite() {
    const favorite = !state.fav_ch_checked;
    updateFavButtonState(favorite);
    if (state.menu_type !== 'create') {
        updateCharacterRow(state.this_chid, { fav: favorite });
        saveCharacterDebounced();
    }
}

let authoringMirror: ReturnType<typeof createCharacterAuthoringMirror> | undefined;

export function getCharacterAuthoringMirror() {
    return authoringMirror ??= createCharacterAuthoringMirror({
        document,
        getMode: () => state.menu_type,
        getDraft: () => state.create_save,
        getAvatar: () => state.characters[state.this_chid]?.avatar,
        save: () => saveCharacterDebounced(),
        renderCreatorNotesFragment,
    });
}

export function getCharacterPreparationCommands() {
    const { importFromURL, processDroppedFiles, chooseCharacterReplacement } = getCharacterFileOperations();
    return {
        importFromURL, processDroppedFiles, chooseCharacterReplacement,
        confirmCharacterDeletion, duplicateCharacter, openCharacterWorldPopup, renameCharacter,
        getCharacterCardTarget,
        getCharacterSource,
        setCharacterSettingsOverrides,
        saveCharacterDebounced,
    };
}

export const openAlternateGreetings = createAlternateGreetingsEditor({
    toastr, t, Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup,
    document: { querySelector: (selector: string) => document.querySelector(selector) },
    unshallowCharacter, createOrEditCharacter,
    getCharactersList: () => state.characters,
    getCreateSave: () => state.create_save,
    getMenuType: () => state.menu_type,
});
