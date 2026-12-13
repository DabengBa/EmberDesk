import toastr from '/scripts/notifications.js';
import { publishCharacterAuthoringPanelProps } from '/react/login/workspace/character-authoring-panel.js';
import {
    getAuthoringOwner,
    characters,
    this_chid,
    create_save,
    getThumbnailUrl,
    getCharacterExportPopup,
    getCurrentChatId,
    createAuthoringCharacterOperations,
    createCharacterSaveScheduler,
    createCharacterReplaceCoordination,
} from '/react/login/workspace/characters.js';
import {
    setWorldInfoButtonClass,
    publishReactWorldInfoPanelSnapshot,
} from '/scripts/world-info.js';
import { createWorldInfoMountScheduler } from '/scripts/world-info-workbench-service.js';
import { debounce, getBase64Async } from '/scripts/utils.js';
import { t } from '/scripts/i18n.js';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup } from '/scripts/popup.js';
import { renderTemplateAsync } from '/scripts/templates.js';
import { INTERACTABLE_CONTROL_CLASS } from '/scripts/keyboard.js';
import { invalidateMainChatRenderProjection } from '/react/login/workspace/chat-render-model.js';
import { chat_metadata } from '/react/login/workspace/chat-state.js';
import { event_types, eventSource } from '/scripts/events.js';
import {
    acknowledgeLegacyCharacterWrite,
    createOrEditCharacter,
    deleteCharacter,
    getCharacterAuthoringMirror,
    getCharacterFileOperations,
    saveCharacterAuthoringFromPayload,
    setLegacyCharacterShellVisibility,
} from '/scripts/character-lifecycle-service.js';
import { saveMetadata } from '/scripts/chat-ops-service.js';
import { getRequestHeaders } from '/scripts/request-context.js';
import { getCharacterPatchVersion } from '/scripts/character-version.js';
import { reactRuntimePort } from '../settings/runtime.js';
import { DEFAULT_SAVE_EDIT_TIMEOUT, default_avatar } from '/scripts/constants.js';
import { getWorkspaceReactFeatures } from '../../components/main-chat/main-chat-runtime.js';
import {
    getCurrentCharacterAuthoringMode,
    getCurrentCharacterAuthoringSource,
    getCharacterAuthoringReactBridgeState,
    hideLegacyCharacterAuthoringEditor,
    getCharacterCardTarget,
    openCharacterFilePicker,
} from './authoring-bridge.js';
import {
    select_rm_info,
    select_rm_create,
    updateFavButtonState,
} from './authoring-selection.js';
import { createCharacterAuthoringReactCommands } from './authoring-react-commands.js';

const authoringOwner = getAuthoringOwner();

const getCharacterWorldDraftIdentity = () => authoringOwner.getAuthoringIdentity();

function applyCharacterAuthoringSaveModel(saveModel = {}, { submit: _submit = true } = {}) {
    const { setInputValue: setAuthoringInputValue } = getCharacterAuthoringMirror();
    const fields = saveModel.fields || {};
    const extensions = saveModel.extensions || {};
    setAuthoringInputValue('#character_name_pole', fields.name);
    setAuthoringInputValue('#avatar_url_pole', fields.avatar);
    setAuthoringInputValue('#description_textarea', fields.description);
    setAuthoringInputValue('#scenario_pole', fields.scenario);
    setAuthoringInputValue('#firstmessage_textarea', fields.first_mes);
    setAuthoringInputValue('#creator_notes_textarea', fields.creator_notes);
    setAuthoringInputValue('#system_prompt_textarea', fields.system_prompt);
    setAuthoringInputValue('#post_history_instructions_textarea', fields.post_history_instructions);
    setAuthoringInputValue('#creator_textarea', fields.creator);
    setAuthoringInputValue('#character_version_textarea', fields.character_version);
    setAuthoringInputValue('#tags_textarea', Array.isArray(fields.tags) ? fields.tags.join(', ') : '');
    setAuthoringInputValue('#character_world', extensions.world);
    setAuthoringInputValue('#depth_prompt_prompt', extensions.depth_prompt?.prompt);
    setAuthoringInputValue('#depth_prompt_depth', extensions.depth_prompt?.depth);
    setAuthoringInputValue('#depth_prompt_role', extensions.depth_prompt?.role);
    updateFavButtonState(Boolean(fields.fav));
    create_save.world = String(extensions.world || '');
    create_save.alternate_greetings = Array.isArray(fields.alternate_greetings) ? [...fields.alternate_greetings] : [];
    create_save.extensions = {
        ...(create_save.extensions && typeof create_save.extensions === 'object' ? create_save.extensions : {}),
        world: String(extensions.world || ''),
        depth_prompt: extensions.depth_prompt || {},
    };

    // Direct API save owns writes; submit flag is ignored.
}

/**
 * Makes the pending React draft visible to a legacy action. In edit mode the
 * draft is persisted outright (returns the save result) so that actions which read or
 * mutate the server-side card — rename, export, duplicate, lore import — work
 * on current data, and a fresh remount won't regress them. On failure the
 * draft is only mirrored into the hidden form as before.
 */
async function persistAuthoringDraftBeforeLegacyAction(payload) {
    if (!(payload?.fields || payload?.extensions)) {
        return false;
    }

    if (getCurrentCharacterAuthoringMode() !== 'edit') {
        applyCharacterAuthoringSaveModel(payload, { submit: false });
        return false;
    }
    try {
        const result = await saveCharacterAuthoringFromPayload(payload);
        return result?.ok ? result : false;
    } catch {
        applyCharacterAuthoringSaveModel(payload, { submit: false });
        return false;
    }
}

function syncAuthoringDraftFromPopups(draft) {
    if (!draft || typeof draft !== 'object') {
        return draft;
    }
    const editMode = getCurrentCharacterAuthoringMode() === 'edit';
    const sourceCharacter = editMode ? getCurrentCharacterAuthoringSource() : null;
    // The greetings popup mutates characters[chid].data.alternate_greetings in edit
    // mode and create_save.alternate_greetings in create mode.
    const greetingSource = editMode
        ? sourceCharacter?.data?.alternate_greetings ?? create_save.alternate_greetings
        : create_save.alternate_greetings;
    draft.alternateGreetings = Array.isArray(greetingSource) ? [...greetingSource] : [];
    // charUpdatePrimaryWorld mirrors the latest selection into #character_world.
    const worldValue = String(document.getElementById('character_world')?.value ?? '')
        || String(editMode ? sourceCharacter?.data?.extensions?.world ?? '' : create_save.world ?? '');
    draft.characterWorld = worldValue;
    return draft;
}

async function reopenCharacterAuthoringAfterLegacyPopup(draft) {
    await publishReactCharacterAuthoringSnapshot({ draft });
}

function queueReactCharacterAuthoringRemount() {
    window.setTimeout(() => {
        void publishReactCharacterAuthoringSnapshot();
    }, 0);
}

function queueReactWorldInfoRemount() {
    if (document.getElementById('WorldInfo')?.classList.contains('openDrawer')) {
        window.setTimeout(() => void publishReactWorldInfoPanelSnapshot(), 0);
    }
}

export function installCharacterAuthoringEvents() {
    eventSource.on(event_types.WORLDINFO_SETTINGS_UPDATED, () => {
        queueReactWorldInfoRemount();
    });
    [
        event_types.SETTINGS_UPDATED,
        event_types.CHARACTER_EDITED,
    ].forEach(eventName => eventSource.on(eventName, invalidateMainChatRenderProjection));
}

function getCharacterAuthoringReactCommands() {
    return createCharacterAuthoringReactCommands({
        persistAuthoringDraftBeforeLegacyAction,
        processCharacterAvatarFile,
        toggleCharacterExportPopup,
        getVisibleCharacterExportTrigger,
        getCharacterWorldDraftIdentity,
        applyCharacterAuthoringSaveModel,
        syncAuthoringDraftFromPopups,
        reopenCharacterAuthoringAfterLegacyPopup,
        replaceCoordination,
        queueReactWorldInfoRemount,
        remountAuthoringPanel: () => {
            hideLegacyCharacterAuthoringEditor(true);
            void publishReactCharacterAuthoringSnapshot();
        },
    });
}

const publishReactCharacterAuthoringSnapshot = createWorldInfoMountScheduler(async (stateOverrides = undefined) => {
    const features = getWorkspaceReactFeatures();
    if (!features?.reactPanels?.characterAuthoring) {
        // Sole-owner surface: never re-enable legacy form as product fallback.
        hideLegacyCharacterAuthoringEditor(true);
        return {
            kind: 'characterAuthoring',
            mounted: false,
            reason: 'feature-disabled',
            status: 'fallback',
        };
    }

    const state = getCharacterAuthoringReactBridgeState(stateOverrides ?? {});
    publishCharacterAuthoringPanelProps({
        state,
        commands: getCharacterAuthoringReactCommands(),
        runtime: reactRuntimePort,
    });

    // Always hide legacy form; React is the only editable owner.
    hideLegacyCharacterAuthoringEditor(true);
    // The gates in selectRightMenuWithAnimation/showWorkspaceChildSlotContent run
    // before the async snapshot settles, so hide the legacy tab title here too.
    setLegacyCharacterShellVisibility('#rm_button_selected_ch h2', false);
    // Keep the legacy build-failure marker contract: the declarative React host
    // owns the panel, so a build failure is published through the typed snapshot
    // rather than an imperative mount fallback.
    const buildErrorMarker = 'data-react-authoring-build-error';
    setLegacyCharacterShellVisibility(`[${buildErrorMarker}]`, false);
    return {
        kind: 'characterAuthoring',
        mounted: true,
        status: 'mounted',
    };
});

const {
    toggleCharacterExportPopup,
    getVisibleCharacterExportTrigger,
} = getCharacterExportPopup();

export const saveCharacterDebounced = createCharacterSaveScheduler(debounce, createOrEditCharacter, DEFAULT_SAVE_EDIT_TIMEOUT);

/**
 * Crops a file for the current authoring session without modifying the saved card identity.
 * @param {File} file
 * @returns {Promise<string|undefined>}
 */
async function processCharacterAvatarFile(file) {
    return await authoringCharacterOperations.processCharacterAvatarFile(file);
}

export async function setCharacterSettingsOverrides() {
    return await authoringCharacterOperations.setCharacterSettingsOverrides();
}

/**
 * Imports supported files dropped into the app window.
 * @param {File[]} files Array of files to process
 * @param {Map<File, string>} [data] Extra data to pass to the import function
 * @returns {Promise<string[]>} Saved avatar filenames
 */
export async function processDroppedFiles(files, data = new Map()) {
    return await getCharacterFileOperations().processDroppedFiles(files, data);
}

const authoringCharacterOperations = createAuthoringCharacterOperations({
    toastr,
    t,
    fetch,
    getRequestHeaders,
    Popup,
    POPUP_TYPE,
    POPUP_RESULT,
    callGenericPopup,
    renderTemplateAsync,
    saveMetadata,
    getBase64Async,
    getThumbnailUrl,
    default_avatar,
    INTERACTABLE_CONTROL_CLASS,
    createOrEditCharacter,
    getCharacterPatchVersion,
    acknowledgeLegacyCharacterWrite,
    setWorldInfoButtonClass,
    deleteCharacter,
    getThisChid: () => this_chid,
    getCharactersList: () => characters,
    getCreateSave: () => create_save,
    getChatMetadata: () => chat_metadata,
    getAuthoringIdentity: () => getCharacterWorldDraftIdentity(),
    getAuthoringMode: getCurrentCharacterAuthoringMode,
    getAuthoringSource: getCurrentCharacterAuthoringSource,
    getCharacterCardTarget,
});

const replaceCoordination = createCharacterReplaceCoordination({
    fetch: (...args) => fetch(...args),
    getRequestHeaders: (...args) => getRequestHeaders(...args),
    randomUUID: () => crypto.randomUUID(),
    getCurrentChatId: () => getCurrentChatId(),
});

export {
    authoringOwner,
    getCurrentCharacterAuthoringMode,
    getCharacterWorldDraftIdentity,
    getCurrentCharacterAuthoringSource,
    applyCharacterAuthoringSaveModel,
    queueReactCharacterAuthoringRemount,
    publishReactCharacterAuthoringSnapshot,
    select_rm_info,
    select_rm_create,
    updateFavButtonState,
    authoringCharacterOperations,
    openCharacterFilePicker,
    getCharacterCardTarget,
};
