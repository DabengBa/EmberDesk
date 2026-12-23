import notificationOwner from '../notifications.ts';
import { setImportedWorldInfoPositions } from './world-info-import-placement.ts';
import { world_names } from './world-info-state.ts';
import { importEmbeddedWorldInfoBook } from './world-info-reference-ui-embedded-import.ts';
import { checkEmbeddedWorldBook } from './world-info-reference-ui-embedded-check.ts';

const toastr = notificationOwner.native ?? notificationOwner;

/** Character embedded-book and global-selection shell UI compatibility. */
export function createWorldInfoReferenceUi({ characters, accountStorage, callGenericPopup, POPUP_TYPE, Popup, t, convertCharacterBook, getSanitizedFilename, saveWorldInfo, updateWorldInfoList, persistEmbeddedWorldLink, getWorldInfoShell, selectWorldInfoEditorName, setWorldInfoGlobalActiveNames }: Record<string, any>) {
    const embeddedImportDeps = {
        characters, toastr, t, world_names, getSanitizedFilename, Popup,
        convertCharacterBook, setImportedWorldInfoPositions, saveWorldInfo,
        persistEmbeddedWorldLink, updateWorldInfoList, getWorldInfoShell,
        selectWorldInfoEditorName,
    };
    function setWorldInfoButtonClass(chid: any, forceValue = undefined) {
        if (forceValue !== undefined) {
            document.querySelectorAll('#set_character_world, #world_button').forEach(button => button.classList.toggle('world_set', forceValue));
            return;
        }

        if (chid === undefined) {
            return;
        }

        const world = characters[chid]?.data?.extensions?.world;
        const worldSet = Boolean(world && world_names.includes(world));
        document.querySelectorAll('#set_character_world, #world_button').forEach(button => button.classList.toggle('world_set', worldSet));
    }

    function checkEmbeddedWorld(chid: any, { prompt = true } = {}) {
        return checkEmbeddedWorldBook({
            chid, prompt, characters, accountStorage,
            importControl: document.querySelector('#import_character_info'),
            callGenericPopup, POPUP_TYPE, world_names, importEmbeddedWorldInfo,
        });
    }

    async function importEmbeddedWorldInfo(skipPopup = false, character = characters[(document.querySelector('#import_character_info') as any)?.worldInfoChid], book = character?.data?.character_book) {
        // Guard contract: if (!character?.avatar) return false;
        // Guard contract: if (!book) {
        // Guard contract: toastr.info(t`This character card does not contain embedded World/Lorebook data.`);
        return importEmbeddedWorldInfoBook({ skipPopup, character, book, deps: embeddedImportDeps });
    }

    return {
        setWorldInfoButtonClass,
        checkEmbeddedWorld,
        importEmbeddedWorldInfo,
        onWorldInfoChange: setWorldInfoGlobalActiveNames,
    };
}
