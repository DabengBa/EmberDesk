import { name1 } from '../generation/prompt-runtime.ts';
import { default_avatar } from '../constants.ts';
import { is_send_press, stopGeneration } from '../generation/facade.ts';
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
} from './workspace-characters.ts';
import { settingsOwner, runtimeSettingsConflict, saveSettingsDebounced, settingsLifecycle } from '../settings/runtime.ts';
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
} from './authoring-runtime.ts';
import { favsToHotswap, isMobile } from '../dom/RossAscends-mods.ts';
import {
    checkEmbeddedWorld,
    charSetAuxWorlds,
    charUpdatePrimaryWorld,
    flushDeletedWorldsFromUI,
    world_info,
    world_names,
    setWorldInfoButtonClass,
} from '../world-info/world-info.ts';
import { power_user } from '../settings/power-user.ts';
import { delay, timestampToMoment, getCharaFilename, ensureImageFormatSupported, cancelDebounce } from '../utils/index.ts';
import { feature_settings } from '../settings/feature-settings.ts';
import {
    tag_map,
    tags,
    isBogusFolderOpen,
    getDraftTagIds,
    clearDraftCharacterTags,
    assignTagIdsToAvatar,
    deleteTagKey,
    renameTagKey,
} from '../tags/index.ts';
import { entitiesFilter } from './filters.ts';
import { t } from '../i18n/runtime.ts';
import { characterGroupOverlay } from './bulk-edit/BulkEditOverlay.ts';
import { registerImportConfirmPorts } from './import-confirm/shell-context.ts';
import { formatCreatorNotes, renderCreatorNotesFragment } from '../chat/style-tags.ts';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup } from '../dialogs/popup.ts';
import { renderTemplateAsync, renderTemplateFragment } from '../templates.ts';
import { showWorldInfoCascadeDialog, buildCascadeSectionHtml, captureCascadeChoices } from '../dialogs/world-cascade-dialog.ts';
import {
    chat,
    chat_metadata,
    isChatSaving,
    setChatMetadata,
    editedMessageId as this_edit_mes_id,
    setEditedMessageId,
} from '../../stores/chat-store.ts';
import { accountStorage } from '../account-storage.ts';
import {
    deleteCharacter,
    getCharacters,
    getOneCharacter,
    unshallowCharacter,
    selectCharacterById,
} from './character-lifecycle-service.ts';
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
} from '../chat/chat-ops-service.ts';
import { persistMainChatMessageListScrollSnapshotBeforeClear, closeWorkspaceChildSlotHost } from '../../components/main-chat/main-chat-runtime.ts';
import {
    applyCharacterLibrarySearch,
    syncReactCharacterLibraryToolbarState,
    getEntitiesList,
    characterShellState,
    buildAvatarList,
    select_rm_characters,
    removeCharacterFromUI,
} from './library-runtime.ts';
import { markPerfInteractionMetric } from '../workspace-perf-hooks.ts';
import {
    neutralCharacterName,
    reloadCurrentChat,
    setTemporaryChatStatus,
    syncTemporaryChatStatus,
    getFirstMessage,
} from '../chat/session-runtime.ts';
import { cancelWorkspaceSpeech } from '../workspace-startup-state.ts';

const forward = <F extends (...args: never[]) => unknown>(fn: F) =>
    (...args: Parameters<F>): ReturnType<F> => fn(...args) as ReturnType<F>;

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
        set selected_button(value: string) { selected_button = value; },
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
        set active_character(value: string) { active_character = value; },

        get isCharacterDeleteReconcileInProgress() { return characterShellState.isCharacterDeleteReconcileInProgress; },
        set isCharacterDeleteReconcileInProgress(value: boolean) { characterShellState.isCharacterDeleteReconcileInProgress = value; },
        get characterDeleteReconcileGeneration() { return characterShellState.characterDeleteReconcileGeneration; },
        set characterDeleteReconcileGeneration(value: number) { characterShellState.characterDeleteReconcileGeneration = value; },
    };
}

function createCharacterLifecycleCommands() {
    return {
        t: forward(t),
        applyCharacterAuthoringSaveModel: forward(applyCharacterAuthoringSaveModel),
        getUserName: () => name1,
        openCharacterChat: forward(openCharacterChat),
        getCharacterCardTarget,
        setCharacterSettingsOverrides,

        cancelDebounce: forward(cancelDebounce),
        clearChat: forward(clearChat),
        closeCurrentChatForDelete: forward(closeCurrentChatForDelete),
        prepareChatTransition: forward(prepareChatTransition),
        getDraftTagIds: forward(getDraftTagIds),
        clearDraftCharacterTags: () => clearDraftCharacterTags(),
        assignTagIdsToAvatar: forward(assignTagIdsToAvatar),
        deleteTagKey: forward(deleteTagKey),
        delay: forward(delay),
        ensureImageFormatSupported: forward(ensureImageFormatSupported),
        renderCreatorNotesFragment,
        formatCreatorNotes: forward(formatCreatorNotes),
    };
}

export function installCharacterLifecycle() {
    registerImportConfirmPorts({
        callGenericPopup: forward(callGenericPopup),
        POPUP_RESULT,
        POPUP_TYPE,
    });
    registerCharacterLifecycleShellContext({
        observeSettingsRevision: runtimeSettingsConflict.observeRevision,
        favsToHotswap: forward(favsToHotswap),
        buildCascadeSectionHtml: forward(buildCascadeSectionHtml),
        captureCascadeChoices: forward(captureCascadeChoices),
        state: createCharacterLifecycleState(),
        ...createCharacterLifecycleCommands(),
        saveCharacterDebounced: () => saveCharacterDebounced(),
        getCharaFilename: forward(getCharaFilename),
        getCharacterSource: forward(getCharacterSource),
        getCharacters: forward(getCharacters),
        getCurrentCharacterAuthoringMode: forward(getCurrentCharacterAuthoringMode),
        getCurrentCharacterAuthoringSource: forward(getCurrentCharacterAuthoringSource),
        getCharacterWorldDraftIdentity: () => getCharacterWorldDraftIdentity(),
        setCharacterName: forward(setCharacterName),
        cancelTtsPlay: cancelWorkspaceSpeech,
        getChat: forward(getChat),
        persistMainChatMessageListScrollSnapshotBeforeClear: forward(persistMainChatMessageListScrollSnapshotBeforeClear),
        closeWorkspaceChildSlotHost: forward(closeWorkspaceChildSlotHost),
        renderTemplateFragment,
        renderTemplateAsync: forward(renderTemplateAsync),
        deleteCharacter: forward(deleteCharacter),
        stopGeneration: forward(stopGeneration),
        syncReactCharacterLibraryToolbarState: forward(syncReactCharacterLibraryToolbarState),
        resetCharacterSearch: () => applyCharacterLibrarySearch(''),
        getFirstMessage: forward(getFirstMessage),
        getOneCharacter: forward(getOneCharacter),
        getPastCharacterChats: forward(getPastCharacterChats),
        getThumbnailUrl: forward(getThumbnailUrl),
        isMobile: forward(isMobile),
        markPerfInteractionMetric: forward(markPerfInteractionMetric),
        printMessages: forward(printMessages),
        queueReactCharacterAuthoringRemount: forward(queueReactCharacterAuthoringRemount),

        publishCharacterAuthoring: () => publishReactCharacterAuthoringSnapshot(),
        reloadCurrentChat: forward(reloadCurrentChat),
        removeCharacterFromUI: forward(removeCharacterFromUI),
        renamePastChats: forward(renamePastChats),
        renameTagKey: forward(renameTagKey),
        cancelCharacterSave: () => cancelDebounce(saveCharacterDebounced),
        saveChatConditional: forward(saveChatConditional),
        saveSettingsDebounced: (...args: unknown[]) => saveSettingsDebounced(...args),
        selectCharacterById: forward(selectCharacterById),
        select_rm_characters: forward(select_rm_characters),
        select_rm_create: forward(select_rm_create),
        select_rm_info: forward(select_rm_info),
        setCharacterId: forward(setCharacterId),
        setMenuType: forward(setMenuType),
        setTemporaryChatStatus: forward(setTemporaryChatStatus),
        timestampToMoment: forward(timestampToMoment),
        unshallowCharacter: forward(unshallowCharacter),
        updateFavButtonState: forward(updateFavButtonState),
        updateCharacterRow,
        callGenericPopup: forward(callGenericPopup),
        charSetAuxWorlds: forward(charSetAuxWorlds),
        charUpdatePrimaryWorld: forward(charUpdatePrimaryWorld),
        checkEmbeddedWorld: forward(checkEmbeddedWorld),
        flushDeletedWorldsFromUI: forward(flushDeletedWorldsFromUI),
        setWorldInfoButtonClass: forward(setWorldInfoButtonClass),
        showWorldInfoCascadeDialog: forward(showWorldInfoCascadeDialog),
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
 */
export let selected_button = '';

/** The tag of the active character. (NOT the id) */
export let active_character = '';

export { selectCharacterById };

/**
 * Patches a visible character row in place for a narrow set of safe metadata updates.
 * Returns true if patched, false if the row is not visible or conditions are not met.
 */
export function updateCharacterRow(chid: string | number, patch: Record<string, any>): boolean {
    const character = characters[Number(chid)];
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

export function getCharacterSource(chId: number | string | undefined = this_chid) {
    return getCharacterSourceFromCard(characters, chId);
}

export function setMenuType(value: 'characters' | 'character_edit' | 'create') {
    authoringOwner.setMenuType(value);
    // Allow custom CSS to see which menu type is active
    const rightNav = document.getElementById('right-nav-panel');
    if (rightNav) rightNav.dataset.menuType = menu_type;
}

/**
 * Sets a character array index.
 */
export function setCharacterId(value: number | string | undefined) {
    const previousId = this_chid;
    charactersOwner.setCharacterId(normalizeCharacterId(value, characters));
    if (previousId !== this_chid) authoringOwner.invalidateAuthoringDraft();
}

export function setCharacterName(value: string) {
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
 */
export async function updateRemoteChatName(characterId: string | number, newName: string): Promise<void> {
    return await updateRemoteChatNameService(characterId, newName);
}

/**
 * Function to handle the deletion of a character.
 */
export async function handleDeleteCharacter(this_chid: string | number, delete_chats: boolean) {
    return await authoringCharacterOperations.handleDeleteCharacter(this_chid, delete_chats);
}

export function writeFavChChecked(value: boolean) {
    fav_ch_checked = value;
}

export function writeSelectedButton(value: string) {
    selected_button = value;
}

export function writeActiveCharacter(value: string) {
    active_character = value;
}

export {
    charactersOwner,
};
