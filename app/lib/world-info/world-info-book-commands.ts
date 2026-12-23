import notificationOwner from '../notifications.ts';
import { world_info, world_names } from './world-info-state.ts';
import { updateWorldInfoLinks as runUpdateWorldInfoLinks } from './world-info-book-commands-links.ts';
import { moveWorldInfoEntry as runMoveWorldInfoEntry } from './world-info-book-commands-entries.ts';
import { charUpdatePrimaryWorld as runCharUpdatePrimaryWorld, updateAuxBooks as runUpdateAuxBooks } from './world-info-book-commands-characters.ts';
import { renameWorldInfo as runRenameWorldInfo, deleteWorldInfoUnlocked as runDeleteWorldInfoUnlocked, createNewWorldInfo as runCreateNewWorldInfo } from './world-info-book-commands-lifecycle.ts';
import { assignLorebookToChat as runAssignLorebookToChat } from './world-info-book-commands-chat.ts';
import { getFreeWorldEntryUid as findFreeWorldEntryUid, getFreeWorldName as findFreeWorldName } from './world-info-book-commands-names.ts';

const toastr = notificationOwner.native ?? notificationOwner;

/** Book lifecycle and character/chat reference operations. */
export function createWorldInfoBookCommands(deps: any) {
    const { t, getRequestHeaders, flushDeletedWorldsFromUI, getCurrentShellMenuType, create_save, normalizeArray, saveSettingsDebounced, isWorldInfoDeletionBlocked } = deps;

    async function deleteWorldInfoUnlocked(worldInfoName: any) {
        return runDeleteWorldInfoUnlocked({
            worldInfoName, world_names, isWorldInfoDeletionBlocked,
            getRequestHeaders, flushDeletedWorldsFromUI,
        });
    }

    function updateAuxBooks(fileName: any, computeNext: any) {
        return runUpdateAuxBooks({
            fileName, computeNext, world_info, getCurrentShellMenuType,
            create_save, normalizeArray, saveSettingsDebounced,
        });
    }

    const getFreeWorldEntryUid = (data: any) => {
        if (!data || !('entries' in data)) return null;
        const MAX_UID = 1_000_000;
        for (let uid = 0; uid < MAX_UID; uid += 1) {
            if (!(uid in data.entries)) return uid;
        }
        return null;
    };
    function getFreeWorldName(worldName = null, { stripIndex = true } = {}) {
        return findFreeWorldName(world_names, t, worldName, { stripIndex });
    }

    const commands = createBookCommands({
        deps, toastr, deleteWorldInfoUnlocked, updateAuxBooks,
        getFreeWorldEntryUid, getFreeWorldName,
    });
    return commands;
}

function createBookCommands({ deps, toastr, deleteWorldInfoUnlocked, updateAuxBooks, getFreeWorldEntryUid, getFreeWorldName }: Record<string, any>) {
    const {
        POPUP_TYPE, showLocalDialog, t, equalsIgnoreCaseAndAccents, saveWorldInfo,
        setWorldInfoGlobalActiveNames, selectWorldInfoEditorName, saveSettingsDebounced,
        characters, getRequestHeaders, getOneCharacter, getCurrentShellCharacterId,
        getCharacterWorldDraftIdentity, select_selected_character, setWorldInfoButtonClass,
        getSanitizedFilename, checkOverwriteExistingData, updateWorldInfoList, hideWorldEditor,
        chat_metadata, METADATA_KEY, openWorldInfoEditor, renderTemplateFragment,
        getCurrentChatId, saveMetadata, callGenericPopup, loadWorldInfo,
        deleteWIOriginalDataValue, getSelectedWorldInfoEditorName, reloadEditor,
        getCurrentShellMenuType, create_save, createOrEditCharacter, getCharaFilename,
        isWorldInfoDeletionBlocked,
        runDestructiveOperation = (_names: any, operation: any) => operation(),
    } = deps;

    const commands = { deleteWorldInfo, renameWorldInfo, createNewWorldInfo, assignLorebookToChat, moveWorldInfoEntry, charUpdatePrimaryWorld, charUpdateAddAuxWorld, charSetAuxWorlds, deleteWorldInfoUnlocked, getFreeWorldEntryUid, getFreeWorldName };
    return commands;

    async function renameWorldInfo(name: any, data: any) {
        return runRenameWorldInfo({
            name, data, showLocalDialog, t, equalsIgnoreCaseAndAccents,
            isWorldInfoDeletionBlocked, runDestructiveOperation, loadWorldInfo,
            saveWorldInfo, deleteWorldInfoUnlocked, setWorldInfoGlobalActiveNames,
            updateWorldInfoLinks, selectWorldInfoEditorName, toastr,
        });
    }

    async function updateWorldInfoLinks(oldName: any, newName: any) {
        return runUpdateWorldInfoLinks({
            oldName, newName, characters, getRequestHeaders,
            getCurrentShellCharacterId, showLocalDialog, t, saveSettingsDebounced,
            getOneCharacter, select_selected_character, setWorldInfoButtonClass, toastr,
        });
    }

    async function deleteWorldInfo(worldInfoName: any) {
        return runDestructiveOperation([worldInfoName], () => deleteWorldInfoUnlocked(worldInfoName));
    }

    async function createNewWorldInfo(worldName: any, { interactive = false } = {}) {
        return runCreateNewWorldInfo({
            worldName, interactive, getSanitizedFilename, equalsIgnoreCaseAndAccents,
            world_names, checkOverwriteExistingData, showLocalDialog, t, toastr,
            runDestructiveOperation, deleteWorldInfoUnlocked, saveWorldInfo,
            updateWorldInfoList, selectWorldInfoEditorName, hideWorldEditor,
        });
    }

    async function assignLorebookToChat({ shiftKey, altKey }: Record<string, any>) {
        return runAssignLorebookToChat({
            shiftKey, altKey, chat_metadata, METADATA_KEY, openWorldInfoEditor,
            renderTemplateFragment, getCurrentChatId, world_names, document,
            callGenericPopup, POPUP_TYPE, saveMetadata,
        });
    }

    async function moveWorldInfoEntry(sourceName: any, targetName: any, uid: any, { deleteOriginal = true } = {}) {
        return runMoveWorldInfoEntry({
            sourceName, targetName, uid, deleteOriginal, world_names, toastr, t,
            runDestructiveOperation, loadWorldInfo, isWorldInfoDeletionBlocked,
            getFreeWorldEntryUidForTarget: findFreeWorldEntryUid,
            deleteWIOriginalDataValue, saveWorldInfo,
            getSelectedWorldInfoEditorName, reloadEditor,
        });
    }

    async function charUpdatePrimaryWorld(name: any) {
        return runCharUpdatePrimaryWorld({
            name, characters, getCurrentShellCharacterId, getCharacterWorldDraftIdentity,
            getCurrentShellMenuType, create_save, createOrEditCharacter,
            setWorldInfoButtonClass, t, toastr,
        });
    }

    async function charUpdateAddAuxWorld(characterKey: any, nameOrNames: any) {
        const fileName = getCharaFilename(null, { manualAvatarKey: characterKey });
        const toAdd = Array.isArray(nameOrNames) ? nameOrNames : [nameOrNames];
        updateAuxBooks(fileName, (curr: any) => [...curr, ...toAdd]);
    }

    function charSetAuxWorlds(fileName: any, books: any) {
        updateAuxBooks(fileName, (_: any) => Array.isArray(books) ? books : []);
    }
}
