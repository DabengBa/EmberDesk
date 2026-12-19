import { name1 } from '/react/login/workspace/prompt-runtime.js';
import { default_avatar } from '../constants.ts';
import { is_send_press, stopGeneration } from '/react/login/workspace/generation-compat.js';
import {
    getCharactersOwner,
    characters,
    this_chid,
    name2,
    menu_type,
    create_save,
    normalizeCharacterId,
    getThumbnailUrl,
    getCharacterSource as getCharacterSourceFromCard,
    setRossHotswapPorts,
} from '/react/login/workspace/characters.js';
import { settingsOwner, runtimeSettingsConflict, saveSettingsDebounced, settingsLifecycle } from '../settings/runtime.js';
import {
    authoringOwner,
    getCurrentCharacterAuthoringMode,
    getCharacterWorldDraftIdentity,
    getCurrentCharacterAuthoringSource,
    applyCharacterAuthoringSaveModel,
    queueReactCharacterAuthoringRemount,
    publishReactCharacterAuthoringSnapshot,
    saveCharacterDebounced,
    select_rm_info,
    select_rm_create,
    updateFavButtonState,
    setCharacterSettingsOverrides,
    authoringCharacterOperations,
    getCharacterCardTarget,
} from './authoring-runtime.js';
import { favsToHotswap, isMobile } from '/scripts/RossAscends-mods.js';
import {
    checkEmbeddedWorld,
    charSetAuxWorlds,
    charUpdatePrimaryWorld,
    flushDeletedWorldsFromUI,
    world_info,
    world_names,
    setWorldInfoButtonClass,
} from '../world-info/world-info.js';
import { power_user } from '/scripts/power-user.js';
import { delay, timestampToMoment, getCharaFilename, ensureImageFormatSupported, cancelDebounce } from '../utils/index.ts';
import { feature_settings } from '/scripts/feature-settings.js';
import {
    tag_map,
    tags,
    isBogusFolderOpen,
    getDraftTagIds,
    clearDraftCharacterTags,
    assignTagIdsToAvatar,
    deleteTagKey,
    renameTagKey,
} from '../tags/index.js';
import { entitiesFilter } from './filters.js';
import { t } from '../i18n/runtime.ts';
import { characterGroupOverlay } from './bulk-edit/BulkEditOverlay.js';
import { registerImportConfirmPorts } from './import-confirm/shell-context.js';
import { formatCreatorNotes, renderCreatorNotesFragment } from '../chat/style-tags.ts';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup } from '/scripts/popup.js';
import { renderTemplateAsync, renderTemplateFragment } from '../templates.ts';
import { showWorldInfoCascadeDialog, buildCascadeSectionHtml, captureCascadeChoices } from '/scripts/world-cascade-dialog.js';
import {
    chat,
    chat_metadata,
    isChatSaving,
    setChatMetadata,
    editedMessageId as this_edit_mes_id,
    setEditedMessageId,
} from '/react/login/workspace/chat-state.js';
import { accountStorage } from '../account-storage.ts';
import {
    deleteCharacter,
    getCharacters,
    getOneCharacter,
    unshallowCharacter,
    selectCharacterById,
} from './character-lifecycle-service.js';
import { registerCharacterLifecycleShellContext } from './lifecycle-shell-context.ts';
import {
    clearChat,
    closeCurrentChatForDelete,
    getChat,
    getPastCharacterChats,
    openCharacterChat,
    prepareChatTransition,
    printMessages,
    renamePastChats,
    saveChatConditional,
    updateRemoteChatName as updateRemoteChatNameService,
} from '../chat/chat-ops-service.js';
import { persistMainChatMessageListScrollSnapshotBeforeClear, closeWorkspaceChildSlotHost } from '../../components/main-chat/main-chat-runtime.js';
import {
    applyCharacterLibrarySearch,
    syncReactCharacterLibraryToolbarState,
    getEntitiesList,
    characterShellState,
    buildAvatarList,
    select_rm_characters,
    removeCharacterFromUI,
} from './library-runtime.js';
import { markPerfInteractionMetric } from '../workspace-perf-hooks.js';
import {
    neutralCharacterName,
    reloadCurrentChat,
    setTemporaryChatStatus,
    syncTemporaryChatStatus,
    getFirstMessage,
} from '../chat/session-runtime.js';
import { cancelWorkspaceSpeech } from '/react/login/workspace/startup-native.js';

const charactersOwner = getCharactersOwner();

function createCharacterLifecycleState() {
    return {

        get power_user() { return power_user; },
        get world_info() { return world_info; },
        get world_names() { return world_names; },
        get characters() { return characters; },
        get characterGroupOverlay() { return characterGroupOverlay; },
        get isChatSaving() { return isChatSaving; },
        get selected_button() { return selected_button; },
        set selected_button(value) { selected_button = value; },
        get this_edit_mes_id() { return this_edit_mes_id; },
        set this_edit_mes_id(value) { setEditedMessageId(value); },
        get chat() { return chat; },
        get chat_metadata() { return chat_metadata; },
        set chat_metadata(value) { setChatMetadata(value); },
        get create_save() { return create_save; },
        get default_avatar() { return default_avatar; },
        get depth_prompt_depth_default() { return depth_prompt_depth_default; },
        get depth_prompt_role_default() { return depth_prompt_role_default; },
        get fav_ch_checked() { return fav_ch_checked; },
        get is_send_press() { return is_send_press; },
        get menu_type() { return menu_type; },
        get name2() { return name2; },
        get neutralCharacterName() { return neutralCharacterName; },
        get settingsReady() { return settingsOwner.isSettingsReady(); },
        get this_chid() { return this_chid; },
        get accountStorage() { return accountStorage; },
        get feature_settings() { return feature_settings; },
        get favsToHotswap() { return favsToHotswap; },
        get tag_map() { return tag_map; },
        get tags() { return tags; },
        get active_character() { return active_character; },
        set active_character(value) { active_character = value; },

        get isCharacterDeleteReconcileInProgress() { return characterShellState.isCharacterDeleteReconcileInProgress; },
        set isCharacterDeleteReconcileInProgress(value) { characterShellState.isCharacterDeleteReconcileInProgress = value; },
        get characterDeleteReconcileGeneration() { return characterShellState.characterDeleteReconcileGeneration; },
        set characterDeleteReconcileGeneration(value) { characterShellState.characterDeleteReconcileGeneration = value; },
    };
}

function createCharacterLifecycleCommands() {
    return {
        t: (...args) => t(...args),
        applyCharacterAuthoringSaveModel: (...args) => applyCharacterAuthoringSaveModel(...args),
        getUserName: () => name1,
        openCharacterChat: (...args) => openCharacterChat(...args),
        getCharacterCardTarget,
        setCharacterSettingsOverrides,

        cancelDebounce: (...args) => cancelDebounce(...args),
        clearChat: (...args) => clearChat(...args),
        closeCurrentChatForDelete: (...args) => closeCurrentChatForDelete(...args),
        prepareChatTransition: (...args) => prepareChatTransition(...args),
        getDraftTagIds: (...args) => getDraftTagIds(...args),
        clearDraftCharacterTags: () => clearDraftCharacterTags(),
        assignTagIdsToAvatar: (...args) => assignTagIdsToAvatar(...args),
        deleteTagKey: (...args) => deleteTagKey(...args),
        delay: (...args) => delay(...args),
        ensureImageFormatSupported: (...args) => ensureImageFormatSupported(...args),
        renderCreatorNotesFragment,
        formatCreatorNotes: (...args) => formatCreatorNotes(...args),
    };
}

export function installCharacterLifecycle() {
    registerImportConfirmPorts({
        callGenericPopup: (...args) => callGenericPopup(...args),
        POPUP_RESULT,
        POPUP_TYPE,
    });
    registerCharacterLifecycleShellContext({
        observeSettingsRevision: runtimeSettingsConflict.observeRevision,
        favsToHotswap: (...args) => favsToHotswap(...args),
        Popup,
        POPUP_TYPE,
        POPUP_RESULT,
        buildCascadeSectionHtml: (...args) => buildCascadeSectionHtml(...args),
        captureCascadeChoices: (...args) => captureCascadeChoices(...args),
        state: createCharacterLifecycleState(),
        ...createCharacterLifecycleCommands(),
        saveCharacterDebounced: () => saveCharacterDebounced(),
        getCharaFilename: (...args) => getCharaFilename(...args),
        getCharacterSource: (...args) => getCharacterSource(...args),
        getCharacters: (...args) => getCharacters(...args),
        getCurrentCharacterAuthoringMode: (...args) => getCurrentCharacterAuthoringMode(...args),
        getCurrentCharacterAuthoringSource: (...args) => getCurrentCharacterAuthoringSource(...args),
        getCharacterWorldDraftIdentity: () => getCharacterWorldDraftIdentity(),
        setCharacterName: (...args) => setCharacterName(...args),
        cancelTtsPlay: cancelWorkspaceSpeech,
        getChat: (...args) => getChat(...args),
        persistMainChatMessageListScrollSnapshotBeforeClear: (...args) => persistMainChatMessageListScrollSnapshotBeforeClear(...args),
        closeWorkspaceChildSlotHost: (...args) => closeWorkspaceChildSlotHost(...args),
        renderTemplateFragment,
        renderTemplateAsync: (...args) => renderTemplateAsync(...args),
        deleteCharacter: (...args) => deleteCharacter(...args),
        stopGeneration: (...args) => stopGeneration(...args),
        syncReactCharacterLibraryToolbarState: (...args) => syncReactCharacterLibraryToolbarState(...args),
        resetCharacterSearch: () => applyCharacterLibrarySearch(''),
        getFirstMessage: (...args) => getFirstMessage(...args),
        getOneCharacter: (...args) => getOneCharacter(...args),
        getPastCharacterChats: (...args) => getPastCharacterChats(...args),
        getThumbnailUrl: (...args) => getThumbnailUrl(...args),
        isMobile: (...args) => isMobile(...args),
        markPerfInteractionMetric: (...args) => markPerfInteractionMetric(...args),
        printMessages: (...args) => printMessages(...args),
        queueReactCharacterAuthoringRemount: (...args) => queueReactCharacterAuthoringRemount(...args),

        publishCharacterAuthoring: () => publishReactCharacterAuthoringSnapshot(),
        reloadCurrentChat: (...args) => reloadCurrentChat(...args),
        removeCharacterFromUI: (...args) => removeCharacterFromUI(...args),
        renamePastChats: (...args) => renamePastChats(...args),
        renameTagKey: (...args) => renameTagKey(...args),
        cancelCharacterSave: () => cancelDebounce(saveCharacterDebounced),
        saveChatConditional: (...args) => saveChatConditional(...args),
        saveSettingsDebounced: (...args) => saveSettingsDebounced(...args),
        selectCharacterById: (...args) => selectCharacterById(...args),
        select_rm_characters: (...args) => select_rm_characters(...args),
        select_rm_create: (...args) => select_rm_create(...args),
        select_rm_info: (...args) => select_rm_info(...args),
        setCharacterId: (...args) => setCharacterId(...args),
        setMenuType: (...args) => setMenuType(...args),
        setTemporaryChatStatus: (...args) => setTemporaryChatStatus(...args),
        timestampToMoment: (...args) => timestampToMoment(...args),
        unshallowCharacter: (...args) => unshallowCharacter(...args),
        updateFavButtonState: (...args) => updateFavButtonState(...args),
        updateCharacterRow,
        callGenericPopup: (...args) => callGenericPopup(...args),
        charSetAuxWorlds: (...args) => charSetAuxWorlds(...args),
        charUpdatePrimaryWorld: (...args) => charUpdatePrimaryWorld(...args),
        checkEmbeddedWorld: (...args) => checkEmbeddedWorld(...args),
        flushDeletedWorldsFromUI: (...args) => flushDeletedWorldsFromUI(...args),
        setWorldInfoButtonClass: (...args) => setWorldInfoButtonClass(...args),
        showWorldInfoCascadeDialog: (...args) => showWorldInfoCascadeDialog(...args),
        get Popup() { return Popup; },
        get POPUP_RESULT() { return POPUP_RESULT; },
        get POPUP_TYPE() { return POPUP_TYPE; },
    });
}



export const comment_avatar = 'img/quill.png';

let fav_ch_checked = false;

export const depth_prompt_depth_default = 4;

export const depth_prompt_role_default = 'system';

/**
 * The type of the right menu that is currently open
 * @type {MenuType}
 */
export let selected_button = '';

/** The tag of the active character. (NOT the id) */
export let active_character = '';

/**
 * Switches the currently selected character to the one with the given ID. (character index, not the character key!)
 *
 * If the character ID doesn't exist or if the chat is being saved, this function does nothing.
 * If the character is different from the currently selected one, it will clear the chat and reset the selected character.
 * @param {number} id The ID of the character to switch to.
 * @param {object} [options] Options for the switch.
 * @param {boolean} [options.switchMenu=true] Whether to switch the right menu to the character edit menu if the character is already selected.
 * @returns {Promise<void>} A promise that resolves when the character is switched.
 */
export { selectCharacterById };

/**
 * Patches a visible character row in place for a narrow set of safe metadata updates.
 * Returns true if patched, false if the row is not visible or conditions are not met.
 * @param {string|number} chid Character index
 * @param {object} patch Patch object with optional fields: fav, avatar, avatarTitle, description, tags, auxField
 * @returns {boolean}
 */
export function updateCharacterRow(chid, patch) {
    const character = characters[chid];
    if (!character || !document.getElementById(`CharID${chid}`)) return false;
    if (entitiesFilter.hasAnyFilter() || isBogusFolderOpen()) return false;
    if ('fav' in patch) {
        character.fav = patch.fav === true || patch.fav === 'true';
        if (character.data?.extensions) character.data.extensions.fav = character.fav;
    }
    if ('avatar' in patch) character.avatar = patch.avatar;
    if (character.data && 'description' in patch) character.data.creator_notes = patch.description;
    if (character.data && 'auxField' in patch) character.data.character_version = patch.auxField;
    void syncReactCharacterLibraryToolbarState().then(() => favsToHotswap());
    return true;
}

export function getCharacterSource(chId = this_chid) {
    return getCharacterSourceFromCard(characters, chId);
}

/** @param {'characters' | 'character_edit' | 'create'} value */
export function setMenuType(value) {
    authoringOwner.setMenuType(value);
    // Allow custom CSS to see which menu type is active
    document.getElementById('right-nav-panel').dataset.menuType = menu_type;
}

/**
 * Sets a character array index.
 * @param {number|string|undefined} value
 */
export function setCharacterId(value) {
    const previousId = this_chid;
    charactersOwner.setCharacterId(normalizeCharacterId(value, characters));
    if (previousId !== this_chid) authoringOwner.invalidateAuthoringDraft();
}

export function setCharacterName(value) {
    charactersOwner.setCharacterName(value);
    syncTemporaryChatStatus();
}

export function installCharacterHotswapRuntime() {
    setRossHotswapPorts({
        getEntitiesList,
        buildAvatarList,
        settingsLifecycle,
    });
}

/**
 * Forces the update of the chat name for a remote character.
 * @param {string|number} characterId Character ID to update chat name for
 * @param {string} newName New name for the chat
 * @returns {Promise<void>}
 */
export async function updateRemoteChatName(characterId, newName) {
    return await updateRemoteChatNameService(characterId, newName);
}

/**
 * Function to handle the deletion of a character, given a specific popup type and character ID.
 * If popup type equals "del_ch", it will proceed with deletion otherwise it will exit the function.
 * It fetches the delete character route, sending necessary parameters, and in case of success,
 * it proceeds to delete character from UI and saves settings.
 * In case of error during the fetch request, it logs the error details.
 *
 * @param {string} this_chid - The character ID to be deleted.
 * @param {boolean} delete_chats - Whether to delete chats or not.
 */
export async function handleDeleteCharacter(this_chid, delete_chats) {
    return await authoringCharacterOperations.handleDeleteCharacter(this_chid, delete_chats);
}

export function writeFavChChecked(value) {
    fav_ch_checked = value;
}

export function writeSelectedButton(value) {
    selected_button = value;
}

export function writeActiveCharacter(value) {
    active_character = value;
}

export {
    charactersOwner,
};
