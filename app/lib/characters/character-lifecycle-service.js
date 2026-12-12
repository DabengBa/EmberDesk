import toastr from '../../../public/scripts/notifications.js';

import { buildCharacterAuthoringFormData, getCharacterAuthoringWriteUrl } from '../../../public/scripts/character-authoring.js';
import { getCharacterDeleteCandidates, shouldRefreshCharacterAfterEdit } from '../../../public/scripts/character-list-state.js';
import { getRequestHeaders } from '../../../public/scripts/request-context.js';
import { requireCharacterLifecycleShellContext } from '../../../public/scripts/character-lifecycle-shell-context.js';
import { captureCharacterAuthorizationClock, characterAuthorizationChangedSince, hasPendingCharacterAuthorizationRevoke, invalidateCharacterExternalMediaAuthorization, isCharacterAuthorizationRetired, reconcileCharacterAuthorizationBaseline } from '../../../public/scripts/character-external-media-authorization.js';
import { loadWorkspacePanelsModule } from '../../../public/scripts/workspace-panels-react-bridge.js';
import { escapeHtml, waitUntilCondition } from '../../../public/scripts/utils.js';
import { debounce_timeout } from '../../../public/scripts/constants.js';
import { buildCascadeSectionHtml, showDeleteConfirmWithCascade } from '../../../public/scripts/world-cascade-dialog.js';
import { beginWorkspaceSessionScope, isWorkspaceAbortError } from '../../../public/scripts/workspace-session-scope.js';
import { createWorkspaceShellPanelResult, getInstalledWorkspaceDrawerService, workspaceChildSlotHostIds } from '../workspace-drawer-domain.ts';
import { animation_duration, animation_easing } from '../workspace-motion.ts';
import { createAlternateGreetingsEditor, createCharacterAuthoringMirror } from './authoring-ops.js';
import { createCharacterImportExportOperations } from './import-export.js';
import { createCharacterCardOperations } from './card-operations.js';

import { installExternalCharacterImportProcessor } from '../../../public/scripts/external-character-import.js';
import { replaceCharacterCard } from '../../../public/scripts/character-card-replacement.js';


let emitCharacterEvent = () => {};

export function installCharacterLifecycleEvents(emit) {
    emitCharacterEvent = emit;
}

let characterReadPorts = null;

export function installCharacterReadPorts(ports) {
    characterReadPorts = ports;
}

function getCharacterReadPorts() {
    if (!characterReadPorts) throw new Error('Character read ports are not installed.');
    return characterReadPorts;
}

export function getCharacters(...args) {
    return getCharacterReadPorts().refreshCharacters(...args);
}

export function startCharacterRealtime() {
    return getCharacterReadPorts().startRealtime();
}

export async function getOneCharacter(avatarUrl) {
    const ports = getCharacterReadPorts();
    const records = ports.getCharacters();
    const requestedCharacter = records.find(character => character.avatar === avatarUrl);
    const getData = await ports.readCharacter(avatarUrl);
    if (getData) {
        const indexOf = records.findIndex(character => character.avatar === avatarUrl);
        if (indexOf !== -1) {
            // A newer list snapshot replaced the target while this request was in flight.
            if (records[indexOf] !== requestedCharacter) return false;
            ports.preserveLoadedCharacterChat(getData);
            ports.replaceCharacterAt(indexOf, getData);
            return true;
        }
        ports.warnCharacterMissingFromList(avatarUrl);
    }
    return false;
}

export async function unshallowCharacter(characterId) {
    if (characterId === undefined) {
        console.debug('Undefined character cannot be unshallowed');
        return;
    }

    const character = getCharacterReadPorts().getCharacters()[characterId];
    if (!character) {
        console.debug('Character not found:', characterId);
        return;
    }
    if (!character.shallow) return;
    if (!character.avatar) {
        console.debug('Character has no avatar field:', characterId);
        return;
    }
    await getOneCharacter(character.avatar);
}

export async function confirmCharacterDeletion() {
    if (state.this_chid === undefined || !state.characters[state.this_chid]) {
        toastr.warning('No character selected.');
        return;
    }
    const characterToDelete = state.characters[state.this_chid];
    const avatarToDelete = characterToDelete.avatar;
    const deleteDialogTitle = getCharacterDeleteDialogTitle(characterToDelete.name);

    // Auto-stop generation if active
    if (state.is_send_press !== false) {
        shell().stopGeneration();
        try {
            await waitUntilCondition(() => state.is_send_press === false, debounce_timeout.extended, 10);
        } catch {
            // Timeout — proceed anyway
        }
    }

    // Preflight: gather world info metadata before showing confirmation
    let worldInfos = [];
    try {
        const resp = await fetch('/api/characters/delete-preflight', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ avatars: [avatarToDelete] }),
            cache: 'no-cache',
        });
        if (resp.ok) {
            const data = await resp.json();
            worldInfos = data.worldInfos ?? [];
        }
    } catch {
        // Preflight failure should not block deletion
    }

    // Build dialog content: original deleteConfirm template + world info section
    let content = await renderTemplateAsync('deleteConfirm');
    const inTempChat = state.this_chid === undefined && state.name2 === state.neutralCharacterName;
    if (inTempChat) {
        content += buildTemporaryChatDeleteWarningHtml();
    }
    const cascadeHtml = buildCascadeSectionHtml(worldInfos);
    if (cascadeHtml) {
        content += cascadeHtml;
    }

    // When world infos exist, use the integrated dialog with "Delete All" button;
    // otherwise fall back to the standard confirm dialog.
    if (cascadeHtml) {
        const dialogResult = await showDeleteConfirmWithCascade(deleteDialogTitle, content);
        if (!dialogResult.confirmed) {
            return;
        }
        await deleteCharacter(avatarToDelete, {
            deleteChats: dialogResult.deleteChats,
            temporaryChatAcknowledged: inTempChat,
            deleteWorlds: dialogResult.deleteWorlds,
        });
    } else {
        let deleteChats = false;
        const confirm = await Popup.show.confirm(deleteDialogTitle, content, {
            leftAlign: true,
            defaultResult: POPUP_RESULT.NEGATIVE,
            onClose: () => { deleteChats = Boolean(document.getElementById('del_char_checkbox')?.checked); },
        });
        if (!confirm) {
            return;
        }
        await deleteCharacter(avatarToDelete, {
            deleteChats,
            temporaryChatAcknowledged: inTempChat,
            deleteWorlds: [],
        });
    }
}

function buildTemporaryChatDeleteWarningHtml() {
    return `
        <div class="delete-dialog-info">
            <span>${t`temporary chat — unsaved messages will be lost`}</span>
        </div>`;
}

function getCharacterDeleteDialogTitle(characterName) {
    const safeCharacterName = escapeHtml(characterName || t`this character`);
    return t`Delete character "${safeCharacterName}"?`;
}

function shell() {
    return requireCharacterLifecycleShellContext();
}

export function toggleCharacterFormFavorite() {
    const { state, updateFavButtonState, updateCharacterRow, saveCharacterDebounced } = shell();
    const favorite = !state.fav_ch_checked;
    updateFavButtonState(favorite);
    if (state.menu_type !== 'create') {
        updateCharacterRow(state.this_chid, { fav: favorite });
        saveCharacterDebounced();
    }
}

let authoringMirror;

export function getCharacterAuthoringMirror() {
    return authoringMirror ??= createCharacterAuthoringMirror({
        document,
        getMode: () => shell().state.menu_type,
        getDraft: () => shell().state.create_save,
        getAvatar: () => shell().state.characters[shell().state.this_chid]?.avatar,
        save: () => shell().saveCharacterDebounced(),
        formatCreatorNotes: (...args) => shell().formatCreatorNotes(...args),
    });
}

const state = new Proxy({}, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});

const applyCharacterAuthoringSaveModel = (...args) => shell().applyCharacterAuthoringSaveModel(...args);
const callGenericPopup = (...args) => shell().callGenericPopup(...args);
const charSetAuxWorlds = (...args) => shell().charSetAuxWorlds(...args);
const charUpdatePrimaryWorld = (...args) => shell().charUpdatePrimaryWorld(...args);
const checkEmbeddedWorld = (...args) => shell().checkEmbeddedWorld(...args);
const flushDeletedWorldsFromUI = (...args) => shell().flushDeletedWorldsFromUI(...args);
const setWorldInfoButtonClass = (...args) => shell().setWorldInfoButtonClass(...args);
const showWorldInfoCascadeDialog = (...args) => shell().showWorldInfoCascadeDialog(...args);
const Popup = new Proxy(function () {}, {
    get: (_, key) => shell().Popup[key],
    construct: (_, args) => new (shell().Popup)(...args),
});
const POPUP_RESULT = new Proxy({}, { get: (_, key) => shell().POPUP_RESULT[key] });
const POPUP_TYPE = new Proxy({}, { get: (_, key) => shell().POPUP_TYPE[key] });
const t = (...args) => shell().t(...args);

let characterFiles;

export function installCharacterFileOperations({ importFromExternalUrl, importTags, tag_import_setting, scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices }) {
    if (characterFiles) return characterFiles;

    const imports = createCharacterImportExportOperations({
        toastr, t, fetch, getRequestHeaders,
        scanImportedCharacter, showUnifiedImportConfirm, applyImportChoices, buildSkipAllChoices,
        importTags, tag_import_setting, getCharacters,
        getCharactersList: () => state.characters,
        getThisChid: () => state.this_chid,
        getName1: () => shell().getUserName(),
        getIsSendPress: () => state.is_send_press,
        getThumbnailUrl: (...args) => shell().getThumbnailUrl(...args),
        select_rm_info: (...args) => shell().select_rm_info(...args),
        resetCharacterSearch: () => shell().resetCharacterSearch(),
    });
    const replacement = createCharacterCardOperations({
        toastr, t, escapeHtml, POPUP_RESULT, Popup, replaceCharacterCard, importFromExternalUrl,
        openCharacterChat: (...args) => shell().openCharacterChat(...args),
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

export function getCharacterCardTarget() {
    return shell().getCharacterCardTarget();
}

export function getCharacterPreparationCommands() {
    const { importFromURL, processDroppedFiles, chooseCharacterReplacement } = getCharacterFileOperations();
    return {
        importFromURL, processDroppedFiles, chooseCharacterReplacement,
        confirmCharacterDeletion, duplicateCharacter, openCharacterWorldPopup, renameCharacter,
        getCharacterCardTarget,
        getCharacterSource: () => shell().getCharacterSource(),
        setCharacterSettingsOverrides: () => shell().setCharacterSettingsOverrides(),
        saveCharacterDebounced: () => shell().saveCharacterDebounced(),
    };
}

export const openAlternateGreetings = createAlternateGreetingsEditor({
    toastr, t, Popup, POPUP_TYPE, POPUP_RESULT, callGenericPopup,
    document: { querySelector: selector => document.querySelector(selector) },
    unshallowCharacter, createOrEditCharacter,
    getCharactersList: () => state.characters,
    getCreateSave: () => state.create_save,
    getMenuType: () => state.menu_type,
});

const clearChat = (...args) => shell().clearChat(...args);
const closeCurrentChatForDelete = (...args) => shell().closeCurrentChatForDelete(...args);
const getDraftTagIds = (...args) => shell().getDraftTagIds(...args);
const assignTagIdsToAvatar = (...args) => shell().assignTagIdsToAvatar(...args);
const deleteTagKey = (...args) => shell().deleteTagKey(...args);
const delay = (...args) => shell().delay(...args);
const ensureImageFormatSupported = (...args) => shell().ensureImageFormatSupported(...args);
const formatCreatorNotes = (...args) => shell().formatCreatorNotes(...args);
const getCharaFilename = (...args) => shell().getCharaFilename(...args);
const getCharacterSource = (...args) => shell().getCharacterSource(...args);
const getCurrentCharacterAuthoringMode = (...args) => shell().getCurrentCharacterAuthoringMode(...args);
const getCurrentCharacterAuthoringSource = (...args) => shell().getCurrentCharacterAuthoringSource(...args);
const getFirstMessage = (...args) => shell().getFirstMessage(...args);
const getPastCharacterChats = (...args) => shell().getPastCharacterChats(...args);
const getThumbnailUrl = (...args) => shell().getThumbnailUrl(...args);

const markPerfInteractionMetric = (...args) => shell().markPerfInteractionMetric(...args);
const printMessages = (...args) => shell().printMessages(...args);
const queueReactCharacterAuthoringRemount = (...args) => shell().queueReactCharacterAuthoringRemount(...args);
const reloadCurrentChat = (...args) => shell().reloadCurrentChat(...args);
const removeCharacterFromUI = (...args) => shell().removeCharacterFromUI(...args);
const renamePastChats = (...args) => shell().renamePastChats(...args);
const renameTagKey = (...args) => shell().renameTagKey(...args);
const cancelCharacterSave = () => shell().cancelCharacterSave();
const saveChatConditional = (...args) => shell().saveChatConditional(...args);
const saveSettingsDebounced = (...args) => shell().saveSettingsDebounced(...args);
const setCharacterName = (...args) => shell().setCharacterName(...args);
const cancelTtsPlay = (...args) => shell().cancelTtsPlay(...args);
const getChat = (...args) => shell().getChat(...args);
const persistMainChatMessageListScrollSnapshotBeforeClear = (...args) => shell().persistMainChatMessageListScrollSnapshotBeforeClear(...args);
const closeWorkspaceChildSlotHost = (...args) => shell().closeWorkspaceChildSlotHost(...args);
const renderTemplateAsync = (...args) => shell().renderTemplateAsync(...args);
const select_rm_characters = (...args) => shell().select_rm_characters(...args);
const select_rm_create = (...args) => shell().select_rm_create(...args);
const select_rm_info = (...args) => shell().select_rm_info(...args);
const setCharacterId = (...args) => shell().setCharacterId(...args);
const setMenuType = (...args) => shell().setMenuType(...args);
const setTemporaryChatStatus = (...args) => shell().setTemporaryChatStatus(...args);
const timestampToMoment = (...args) => shell().timestampToMoment(...args);
const updateFavButtonState = (...args) => shell().updateFavButtonState(...args);

async function openCharacterDrawer() {
    const drawer = getInstalledWorkspaceDrawerService();
    if (!drawer) throw new Error('Workspace drawer service is not installed');
    await drawer.open(workspaceChildSlotHostIds.characterLibrary);
}

export function setLegacyCharacterShellVisibility(selector, visible) {
    const element = document.querySelector(selector);
    if (element instanceof HTMLElement) element.style.display = visible ? '' : 'none';
}

function showWorkspaceChildSlotContent(selectedMenuId, { animate = false } = {}) {
    const id = String(selectedMenuId ?? '').replace('#', '');
    setLegacyCharacterShellVisibility('#result_info', false);
    setLegacyCharacterShellVisibility('#rm_button_selected_ch h2', id !== 'rm_ch_create_block');
    for (const menu of document.querySelectorAll('#right-nav-panel .right_menu')) {
        if (!(menu instanceof HTMLElement)) continue;
        const selected = id === menu.id;
        menu.style.display = selected ? (id === 'rm_characters_block' ? 'flex' : 'block') : 'none';
        if (!animate) {
            if (selected) menu.style.opacity = '1';
            continue;
        }
        menu.style.transition = selected ? `opacity ${animation_duration}ms ${animation_easing}` : 'none';
        menu.style.opacity = '0';
        if (selected) requestAnimationFrame(() => {
            if (menu.isConnected && menu.style.display !== 'none') menu.style.opacity = '1';
        });
    }
}

export function selectRightMenuWithAnimation(selectedMenuId) {
    showWorkspaceChildSlotContent(selectedMenuId, { animate: true });
}

export async function openWorkspaceShellCharacterLibrary() {
    await openCharacterDrawer();
    if (state.menu_type !== 'characters') {
        state.selected_button = 'characters';
        setMenuType('characters');
        showWorkspaceChildSlotContent('rm_characters_block');
    }
    return createWorkspaceShellPanelResult('characterLibrary', true);
}

export async function openWorkspaceShellCharacterAuthoring() {
    await openCharacterDrawer();
    const hasSelectedCharacter = state.this_chid !== undefined && state.characters[state.this_chid];
    state.selected_button = hasSelectedCharacter ? 'character_edit' : 'create';
    setMenuType(state.selected_button);
    if (hasSelectedCharacter) {
        select_selected_character(state.this_chid, { switchMenu: false });
    } else {
        select_rm_create({ switchMenu: false });
    }
    showWorkspaceChildSlotContent('rm_ch_create_block');
    return createWorkspaceShellPanelResult('characterAuthoring', await shell().publishCharacterAuthoring());
}

/** @param {'characters' | 'back' | 'create' | 'current'} action */
export function runCharacterNavigation(action) {
    if (action === 'create') {
        state.selected_button = 'create';
        select_rm_create();
        queueReactCharacterAuthoringRemount();
        for (const heading of document.getElementById('rm_button_selected_ch')?.querySelectorAll(':scope > h2') ?? []) {
            heading.textContent = '';
        }
        shell().clearDraftCharacterTags();
        return;
    }

    if (action === 'current' && state.this_chid !== undefined && state.characters[state.this_chid]) {
        state.selected_button = 'character_edit';
        select_selected_character(state.this_chid);
    } else {
        state.selected_button = 'characters';
        select_rm_characters();
    }
    if (action === 'current') {
        shell().resetCharacterSearch?.();
        const searchInput = document.getElementById(['character', 'search', 'bar'].join('_'));
        if (searchInput instanceof HTMLInputElement && searchInput.value !== '') {
            searchInput.value = '';
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
        state.accountStorage.setItem('SelectedNavTab', 'rm_button_selected_ch');
    } else if (action === 'characters') {
        state.accountStorage.setItem('SelectedNavTab', 'rm_button_characters');
    }
}


export async function selectCharacterById(id, { switchMenu = true } = {}) {
    if (state.characters[id] === undefined) {
        return;
    }

    if (state.isChatSaving) {
        toastr.info(t`Please wait until the chat is saved before switching characters.`, t`Your chat is still saving...`);
        return;
    }

    if (String(state.this_chid) !== String(id)) {
        //if clicked on a different character from what was currently selected
        if (!state.is_send_press) {
            const scope = beginWorkspaceSessionScope({ kind: 'character', id: String(id) });
            persistMainChatMessageListScrollSnapshotBeforeClear();
            await clearChat({ clearData: true });
            if (!scope.isCurrent()) return;
            setCharacterId(undefined);
            setCharacterName('');
            cancelTtsPlay();
            state.this_edit_mes_id = undefined;
            state.selected_button = 'character_edit';
            setCharacterId(id);
            state.chat_metadata = {};
            try {
                await getChat();
            } catch (error) {
                if (isWorkspaceAbortError(error) || !scope.isCurrent()) {
                    return;
                }
                throw error;
            }
            if (!scope.isCurrent()) return;
            // On narrow screens the authoring drawer covers the chat surface
            // after selecting a character. Leave the chat entry points usable;
            // desktop keeps the existing authoring-panel behavior.
            if (window.matchMedia('(max-width: 640px)').matches) {
                closeWorkspaceChildSlotHost('right-nav-panel');
            }
        }
    } else {
        //if clicked on character that was already selected
        if (switchMenu) {
            state.selected_button = 'character_edit';
        }
        await unshallowCharacter(state.this_chid);
        select_selected_character(state.this_chid, { switchMenu });
    }
}

export async function duplicateCharacter({ avatar = null, silent = false } = {}) {
    // Determine the character to duplicate
    let targetAvatar;
    if (avatar) {
        const character = state.characters.find(c => c.avatar === avatar);
        if (!character) {
            toastr.warning(t`Character not found: ${avatar}`);
            return '';
        }
        targetAvatar = avatar;
    } else {
        if (state.this_chid === undefined || !state.characters[state.this_chid]) {
            toastr.warning(t`You must first select a character to duplicate!`);
            return '';
        }
        targetAvatar = state.characters[state.this_chid].avatar;
    }

    // Show confirmation unless silent
    if (!silent) {
        const confirmMessage = document.createElement('div');
        confirmMessage.innerHTML = await renderTemplateAsync('duplicateConfirm');
        const confirm = await callGenericPopup(confirmMessage, POPUP_TYPE.CONFIRM);

        if (!confirm) {
            console.log('User cancelled duplication');
            return '';
        }
    }

    const body = { avatar_url: targetAvatar };
    const response = await fetch('/api/characters/duplicate', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        toastr.error(t`Failed to duplicate character`);
        return '';
    }

    toastr.success(t`Character Duplicated`);
    const data = await response.json();
    await emitCharacterEvent('CHARACTER_DUPLICATED', { oldAvatar: targetAvatar, newAvatar: data.path });
    await getCharacters();

    return data.path;
}

function hasKnownGreetingIdentity(chat) {
    if (chat.length !== 1 || chat[0]?.is_user || chat[0]?.is_system) return false;
    const identity = chat[0]?.extra?.greeting_identity;
    return Number.isInteger(identity?.index) && identity.index >= 0 && typeof identity.text === 'string'
        && typeof identity.rendered === 'string' && identity.rendered === chat[0].mes;
}
/**
 * Draft fields whose change should fan out to display or prompt consumers:
 * the fav strip, chat projection, and CHARACTER_EDITED subscribers such as
 * PromptManager. Anything else (description, scenario, notes, world binding,
 * …) only needs the in-memory card refresh.
 */
const AUTHORING_FANOUT_FIELDS = new Set([
    'name',
    'avatar',
    'favorite',
    'tags',
    'characterVersion',
    'firstMessage',
    'alternateGreetings',
    'systemPrompt',
    'postHistoryInstructions',
    'depthPrompt',
]);

const pendingCharacterSaves = new Map();
const deletingCharacters = new Set();
let legacyFormVersion = { avatar: '', version: undefined };

// Rebase only from an acknowledged write based on this form's own snapshot.
// A roster refresh is not an acknowledgement and must not clear a conflict.
export function acknowledgeLegacyCharacterWrite(avatar, previousVersion, nextVersion, { favorite, chat, world } = {}) {
    if (!avatar || legacyFormVersion.avatar !== avatar || legacyFormVersion.version !== previousVersion
        || typeof previousVersion !== 'string' || !previousVersion || typeof nextVersion !== 'string' || !nextVersion
        || document.getElementById('form_create')?.getAttribute('actiontype') !== 'editcharacter') {
        return false;
    }

    const avatarField = document.getElementById('avatar_url_pole');
    if (avatarField && avatarField.value !== avatar) return false;

    legacyFormVersion = { avatar, version: nextVersion };
    // The version is the canonical card JSON. The legacy full edit uses this
    // mirror for fields not represented by individual form controls.
    const jsonField = document.getElementById('character_json_data');
    if (jsonField) {
        const card = parseCanonicalCardVersion(nextVersion);
        jsonField.value = typeof card?.json_data === 'string' ? card.json_data : nextVersion;
    }
    if (typeof favorite === 'boolean') updateFavButtonState(favorite);
    if (typeof world === 'string') {
        const worldField = document.getElementById('character_world');
        const previous = parseCanonicalCardVersion(previousVersion);
        if (worldField && worldField.value === String(previous?.data?.extensions?.world ?? previous?.world ?? '')) worldField.value = world;
    }
    if (typeof chat === 'string') {
        const chatField = document.getElementById('selected_chat_pole');
        // A new-chat or rename action can draft a different selection while the merge is in flight.
        if (chatField && chatField.value === String(parseCanonicalCardVersion(previousVersion)?.chat ?? '')) chatField.value = chat;
    }
    return true;
}

function parseCanonicalCardVersion(version) {
    try {
        return JSON.parse(version);
    } catch {
        return null;
    }
}

function beginCharacterSave(avatar) {
    if (!avatar) return () => {};
    if (deletingCharacters.has(avatar)) return null;
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const saves = pendingCharacterSaves.get(avatar) ?? new Set();
    saves.add(pending);
    pendingCharacterSaves.set(avatar, saves);
    return () => {
        saves.delete(pending);
        if (!saves.size) pendingCharacterSaves.delete(avatar);
        finish();
    };
}

export async function saveCharacterAuthoringFromPayload(saveModel = {}) {
    if (!state.settingsReady) {
        throw new Error('Settings not ready');
    }

    const mode = getCurrentCharacterAuthoringMode();
    const sourceCharacter = getCurrentCharacterAuthoringSource();
    const avatarUpload = mode === 'create' ? state.create_save.avatar : null;
    const draftTagIds = mode === 'create' ? getDraftTagIds() : [];
    const finishSave = beginCharacterSave(mode === 'edit' ? String(sourceCharacter?.avatar || saveModel?.fields?.avatar || '') : '');
    if (!finishSave) return { ok: false, mode };
    let transition;
    try {
        if (mode === 'edit' && (typeof saveModel?.expectedCardJson !== 'string' || !saveModel.expectedCardJson)) {
            toastr.error(t`The character has not finished loading. Your draft has been kept; reload the character before saving.`);
            throw new Error('Character not loaded');
        }
        const expectedName = String(saveModel?.fields?.name || '').trim();
        if (!expectedName) {
            toastr.error(t`Name is required`);
            throw new Error('Name is required');
        }
        if (mode === 'create' && state.is_send_press) {
            toastr.error(t`Cannot create characters while generating. Stop the request and try again.`, t`Creation aborted`);
            throw new Error('Creation aborted while generating');
        }
        if (mode === 'create') {
            try {
                transition = await shell().prepareChatTransition();
            } catch {
                return { ok: false, mode };
            }
        }

        const avatarFile = avatarUpload?.file;
        let preparedAvatarFile = null;
        if (avatarFile instanceof File) {
            preparedAvatarFile = await ensureImageFormatSupported(avatarFile);
        }

        const formData = buildCharacterAuthoringFormData(saveModel, {
            mode,
            existingAvatar: sourceCharacter?.avatar || saveModel?.fields?.avatar || '',
            chat: sourceCharacter?.chat || String(document.getElementById('selected_chat_pole')?.value || ''),
            createDate: sourceCharacter?.create_date
                ? timestampToMoment(sourceCharacter.create_date).toISOString()
                : String(document.getElementById('create_date_pole')?.value || ''),
            jsonData: sourceCharacter?.json_data || String(document.getElementById('character_json_data')?.value || ''),
            avatarFile: preparedAvatarFile,
        });

        // Keep create_save / legacy form mirrors in sync for remaining tool popups without submitting.
        applyCharacterAuthoringSaveModel(saveModel, { submit: false });

        let url = getCharacterAuthoringWriteUrl(mode);
        if (avatarUpload?.crop != undefined) {
            url = getCharacterAuthoringWriteUrl(mode, JSON.stringify(avatarUpload.crop));
        }

        const headers = getRequestHeaders({ omitContentType: true });
        const fetchResult = await fetch(url, {
            method: 'POST',
            headers,
            body: formData,
            cache: 'no-cache',
        });

        let committedProjectionVersion;
        if (!fetchResult.ok && fetchResult.status === 500 && mode === 'edit' && typeof saveModel?.expectedCardJson === 'string') {
            const failure = await fetchResult.json().catch(() => null);
            if (failure?.error === 'projection_failed' && failure.authority_committed === true && typeof failure.canonical_card_version === 'string') {
                committedProjectionVersion = failure.canonical_card_version;
            }
        }
        if (!fetchResult.ok && committedProjectionVersion === undefined) {
            const message = fetchResult.status === 409
                ? t`This character changed elsewhere. Your draft has been kept; copy your changes before reloading.`
                : mode === 'create'
                    ? t`Failed to create character`
                    : t`Something went wrong while saving the character, or the image file provided was in an invalid format. Double check that the image is not a webp.`;
            toastr.error(message);
            throw new Error(`Character authoring ${mode} failed with status ${fetchResult.status}`);
        }

        const savedVersion = mode === 'edit'
            ? committedProjectionVersion ?? (await fetchResult.json()).canonical_card_version
            : undefined;
        const editedAvatar = mode === 'edit' ? String(formData.get('avatar_url') || sourceCharacter?.avatar || '') : '';
        if (mode === 'edit' && acknowledgeLegacyCharacterWrite(editedAvatar, formData.get('expected_card_json'), savedVersion)) {
            // The legacy greeting popup reads the roster, not the hidden form.
            // This is also needed if the authority committed but projection failed.
            const character = state.characters[state.this_chid];
            if (character?.avatar === editedAvatar && character.data && Array.isArray(saveModel.fields?.alternate_greetings)) {
                character.data.alternate_greetings = [...saveModel.fields.alternate_greetings];
            }
        }
        if (committedProjectionVersion !== undefined) {
            toastr.warning(t`The character was saved, but its compatibility projection failed. Some exports may be outdated until it is repaired.`, '', { timeOut: 0 });
            // Chat loads repopulate the legacy form from the roster, so refresh
            // the committed card even when writing its compatibility file failed.
            if (shouldRefreshCharacterAfterEdit(state.characters, editedAvatar)) {
                try {
                    await getOneCharacter(editedAvatar);
                } catch (error) {
                    console.warn('Could not refresh the committed character card.', error);
                }
            }
            return { ok: true, mode, canonicalCardVersion: committedProjectionVersion, projectionFailed: true };
        }

        if (mode === 'create') {
            const avatarId = await fetchResult.text();
            if (state.create_save.avatar === avatarUpload) state.create_save.avatar = null;
            assignTagIdsToAvatar(avatarId, draftTagIds);
            await getCharacters();
            const createdIndex = state.characters.findIndex(character => character?.avatar === avatarId);
            if (createdIndex >= 0) {
                await unshallowCharacter(String(createdIndex));
                try {
                    await shell().prepareChatTransition(transition);
                } catch {
                    toastr.error('The character was created, but the chat could not be safely switched. Keep this page open and recover your edits.', 'Chat could not be switched', { timeOut: 0 });
                    return { ok: true, mode, avatar: avatarId, character: state.characters[createdIndex], switched: false };
                }
                // select_selected_character alone leaves this_chid/menu_type in
                // create-mode state — the authoring remount would rebuild an empty
                // edit draft (avatar_url-less saves → 400) and aux writes would
                // keep landing in create_save.
                setCharacterId(createdIndex);
                setMenuType('character_edit');
                if (Array.isArray(state.create_save.extra_books) && state.create_save.extra_books.length > 0) {
                    const fileName = getCharaFilename(null, { manualAvatarKey: avatarId });
                    const charLore = state.world_info.charLore ?? [];
                    charLore.push({ name: fileName, extraBooks: state.create_save.extra_books });
                    Object.assign(state.world_info, { charLore: charLore });
                    saveSettingsDebounced();
                }
                state.create_save.extra_books = [];
                select_selected_character(createdIndex, { switchMenu: false });
                await emitCharacterEvent('CHARACTER_EDITED', {
                    detail: { id: createdIndex, character: state.characters[createdIndex] },
                });
            } else {
                select_rm_info('char_create', avatarId, state.this_chid !== undefined ? state.characters[state.this_chid]?.avatar : null);
            }

            return {
                ok: true,
                mode,
                avatar: avatarId,
                character: createdIndex >= 0 ? state.characters[createdIndex] : null,
            };
        }


        if (shouldRefreshCharacterAfterEdit(state.characters, editedAvatar)) {
            await getOneCharacter(editedAvatar);
            // Only display-affecting edits justify the render fanout: favsToHotswap
            // rebuilds the top avatar strip and CHARACTER_EDITED re-projects the
            // whole chat. Pure-content autosaves (description, scenario, …) would
            // otherwise flicker the sidebar on every debounce.
            const changedFields = Array.isArray(saveModel?.changedFields) ? saveModel.changedFields : null;
            const needsFanout = !changedFields || changedFields.some(key => AUTHORING_FANOUT_FIELDS.has(key));
            if (needsFanout) {
                state.favsToHotswap();
                await emitCharacterEvent('CHARACTER_EDITED', {
                    detail: { id: state.this_chid, character: state.characters[state.this_chid] },
                });
            }
            // Parity with the legacy edit-save: a changed first message refreshes
            // the greeting of an untouched open chat.
            if (!changedFields || changedFields.includes('firstMessage')) {
                const message = getFirstMessage(undefined, { recordGreetingIdentity: hasKnownGreetingIdentity(state.chat) });
                if (
                    message.mes &&
                !state.chat_metadata.tainted &&
                !state.chat_metadata.greeting &&
                (state.chat.length === 0 || (state.chat.length === 1 && !state.chat[0].is_user && !state.chat[0].is_system))
                ) {
                    state.chat.splice(0, state.chat.length, message);
                    const messageId = (state.chat.length - 1);
                    await emitCharacterEvent('MESSAGE_RECEIVED', messageId, 'first_message');
                    await clearChat();
                    await printMessages();
                    await emitCharacterEvent('CHARACTER_MESSAGE_RENDERED', messageId, 'first_message');
                    await saveChatConditional();
                }
            }
        }

        return {
            ok: true,
            mode,
            avatar: editedAvatar,
            canonicalCardVersion: savedVersion,
            character: state.this_chid !== undefined ? state.characters[state.this_chid] : null,
        };
    } finally {
        finishSave();
    }
}


/**
 * Renames the currently selected character, updating relevant references and optionally renaming past chats.
 *
 * If no name is provided, a popup prompts for a new name. If the new name matches the current name,
 * the renaming process is aborted. The function sends a request to the server to rename the character
 * and handles updates to other related fields such as tags, lore, and author notes.
 *
 * If the renaming is successful, the character list is reloaded and the renamed character is selected.
 * Optionally, past chats can be renamed to reflect the new character name.
 *
 * @param {string?} [name=null] - The new name for the character. If not provided, a popup will prompt for it.
 * @param {object} [options] - Additional options.
 * @param {boolean} [options.silent=false] - If true, suppresses popups and warnings.
 * @param {boolean?} [options.renameChats=null] - If true, renames past chats to reflect the new character name.
 * @returns {Promise<boolean>} - Returns true if the character was successfully renamed, false otherwise.
 */

export async function renameCharacter(name = null, { silent = false, renameChats = null } = {}) {
    if (!name && silent) {
        toastr.warning(t`No character name provided.`, t`Rename Character`);
        return false;
    }
    if (state.this_chid === undefined) {
        toastr.warning(t`No character selected.`, t`Rename Character`);
        return false;
    }

    const oldAvatar = state.characters[state.this_chid].avatar;
    const newValue = name || await callGenericPopup('<h3>' + t`New name:` + '</h3>', POPUP_TYPE.INPUT, state.characters[state.this_chid].name);

    if (!newValue) {
        toastr.warning(t`No character name provided.`, t`Rename Character`);
        return false;
    }
    if (newValue === state.characters[state.this_chid].name) {
        toastr.info(t`Same character name provided, so name did not change.`, t`Rename Character`);
        return false;
    }

    const authorizationClock = captureCharacterAuthorizationClock(state.power_user);
    let transition;
    try {
        transition = await shell().prepareChatTransition();
    } catch {
        return false;
    }
    if (state.characters[state.this_chid]?.avatar !== oldAvatar) return false;

    const body = JSON.stringify({ avatar_url: oldAvatar, new_name: newValue });
    const response = await fetch('/api/characters/rename', {
        method: 'POST',
        headers: getRequestHeaders(),
        body,
    });

    try {
        if (response.ok) {
            const data = await response.json();
            const newAvatar = data.avatar;
            const snapshotIsCurrent = shell().observeSettingsRevision(data.settings_revision);

            const oldName = getCharaFilename(null, { manualAvatarKey: oldAvatar });
            const newName = getCharaFilename(null, { manualAvatarKey: newAvatar });

            // Retire the old avatar key before applying the snapshot. A pending
            // authorization request that fails after this point must not restore
            // the old key (or a locally mapped successor grant).
            const authorizationKeys = ['external_media_allowed_overrides', 'external_media_forbidden_overrides'];
            const snapshot = data.mediaAuthorization && typeof data.mediaAuthorization === 'object' && state.power_user
                ? data.mediaAuthorization
                : null;
            const canRenameLocalAuthorization = typeof oldAvatar === 'string' && oldAvatar
                && typeof newAvatar === 'string' && newAvatar && newAvatar !== oldAvatar;
            const successorChanged = characterAuthorizationChangedSince(state.power_user, newAvatar, authorizationClock);
            const pendingOldRevoke = hasPendingCharacterAuthorizationRevoke(state.power_user, oldAvatar);
            const oldRetired = isCharacterAuthorizationRetired(state.power_user, oldAvatar);
            const authorizationPlan = authorizationKeys.map(key => {
                const overrides = state.power_user?.[key];
                const locallyHoldsOldKey = Array.isArray(overrides) && overrides.includes(oldAvatar);
                if (snapshot && snapshotIsCurrent) return { key, mode: 'replace' };
                // A stale snapshot only proves that the rename transaction ran
                // before the local revision; it cannot be used to add a key the
                // client already retired (a newer revocation). Move/retire the
                // old key locally and keep unrelated overrides intact.
                if (locallyHoldsOldKey) {
                    const snapshotMovesOldKey = Boolean(snapshot && Array.isArray(snapshot[key]) && snapshot[key].includes(newAvatar));
                    if (!oldRetired && !successorChanged && canRenameLocalAuthorization && (snapshotMovesOldKey || !snapshot)) return { key, mode: 'rename' };
                    return { key, mode: 'retire' };
                }
                return { key, mode: 'keep' };
            });
            const mapsGrantedOldKeyToSuccessor = authorizationPlan.some(plan =>
                plan.key === 'external_media_allowed_overrides' && plan.mode === 'rename');
            invalidateCharacterExternalMediaAuthorization(state.power_user, oldAvatar, {
                newCharacterId: mapsGrantedOldKeyToSuccessor ? newAvatar : null,
            });
            for (const { key, mode } of authorizationPlan) {
                if (!state.power_user) break;
                if (mode === 'replace') {
                    // Merge each unrelated identity independently: a pending or
                    // newer local operation owns its membership in both lists.
                    const current = state.power_user[key];
                    const reported = snapshot[key];
                    if (Array.isArray(current) || Array.isArray(reported)) {
                        const local = Array.isArray(current) ? current : [];
                        const server = Array.isArray(reported) ? reported : [];
                        reconcileCharacterAuthorizationBaseline(state.power_user, key, server, authorizationClock, [oldAvatar, newAvatar]);
                        const ids = new Set([...local, ...server]);
                        state.power_user[key] = [...ids].filter(id => {
                            if (id === oldAvatar) return false;
                            if (id === newAvatar) return successorChanged ? local.includes(id)
                                : !oldRetired && !(pendingOldRevoke && key === 'external_media_allowed_overrides') && server.includes(id);
                            return characterAuthorizationChangedSince(state.power_user, id, authorizationClock)
                                ? local.includes(id) : server.includes(id);
                        });
                    } else if (!Object.hasOwn(snapshot, key)) {
                        delete state.power_user[key];
                    }
                } else if (mode === 'rename') {
                    state.power_user[key] = [...new Set(state.power_user[key].map(id => id === oldAvatar ? newAvatar : id))];
                } else if (mode === 'retire') {
                    state.power_user[key] = state.power_user[key].filter(id => id !== oldAvatar);
                }
            }
            if (state.power_user) {
                const identities = { ...state.power_user.external_media_authorization_canonical_ids };
                const oldIdentity = identities[oldAvatar];
                delete identities[oldAvatar];
                if (!successorChanged && state.power_user.external_media_allowed_overrides?.includes(newAvatar)) {
                    const identity = snapshot?.external_media_authorization_canonical_ids?.[newAvatar] ?? oldIdentity;
                    if (identity) identities[newAvatar] = identity;
                }
                state.power_user.external_media_authorization_canonical_ids = identities;
            }

            // Tag List
            renameTagKey(oldAvatar, newAvatar);

            // Additional lore books
            const charLore = state.world_info.charLore?.find(x => x.name == oldName);
            if (charLore) {
                charLore.name = newName;
                saveSettingsDebounced();
            }

            // Update active character, if the current one was the currently active one
            if (state.active_character === oldAvatar) {
                state.active_character = newAvatar;
                saveSettingsDebounced();
            }

            await emitCharacterEvent('CHARACTER_RENAMED', oldAvatar, newAvatar);

            // Unload current character
            try {
                await shell().prepareChatTransition(transition);
            } catch {
                toastr.error('The character was renamed, but the chat could not be safely switched. Keep this page open and recover your edits.', 'Chat could not be switched', { timeOut: 0 });
                return false;
            }
            if (state.characters[state.this_chid]?.avatar !== oldAvatar) return false;
            setCharacterId(undefined);
            // Reload characters list
            await getCharacters();

            // Find newly renamed character
            const newChId = state.characters.findIndex(c => c.avatar == data.avatar);

            if (newChId !== -1) {
                // Select the character after the renaming
                await selectCharacterById(newChId);

                // Async delay to update UI
                await delay(1);

                if (state.this_chid === undefined) {
                    throw new Error('New character not selected');
                }

                const renamePastChatsConfirm = renameChats !== null
                    ? renameChats
                    : silent
                        ? false
                        : await Popup.show.confirm(
                            t`Character renamed!`,
                            `<p>${t`Past chats will still contain the old character name. Would you like to update the character name in previous chats as well?`}</p>`,
                        ) == POPUP_RESULT.AFFIRMATIVE;

                if (renamePastChatsConfirm) {
                    await renamePastChats(oldAvatar, newAvatar, newValue);
                    await reloadCurrentChat();
                    toastr.success(t`Character renamed and past chats updated!`, t`Rename Character`);
                } else {
                    toastr.success(t`Character renamed!`, t`Rename Character`);
                }
            } else {
                throw new Error('Newly renamed character was lost?');
            }
        } else {
            throw new Error('Could not rename the character');
        }
    } catch (error) {
        try {
            await shell().prepareChatTransition(transition);
        } catch {
            toastr.error('The character rename failed and the chat could not be safely reloaded. Keep this page open and recover your edits.', 'Chat could not be reloaded', { timeOut: 0 });
            return false;
        }
        // Reloading to prevent data corruption
        if (!silent) await Popup.show.text(t`Rename Character`, t`Something went wrong. The page will be reloaded.`);
        else toastr.error(t`Something went wrong. The page will be reloaded.`, t`Rename Character`);

        console.log('Renaming character error:', error);
        try {
            await shell().prepareChatTransition(transition);
        } catch {
            return false;
        }
        location.reload();
        return false;
    }

    return true;
}


const characterControlDisplay = new WeakMap();
const characterControlDefaultDisplay = new Map();

/** Preserve the paired create/edit controls' previous inline display. */
export function setCharacterSelectionVisibility(selector, visible) {
    const elements = Array.from(document.querySelectorAll(selector));
    const values = [];
    for (let index = 0; index < elements.length; index++) {
        const element = elements[index];
        const display = element.style.display;
        if (!visible) {
            if (display !== 'none') {
                characterControlDisplay.set(element, display);
                values[index] = 'none';
            }
            continue;
        }
        if (display === 'none') {
            values[index] = characterControlDisplay.get(element) || null;
            if (!values[index]) element.style.display = '';
        }
        if (element.style.display === '' && element.isConnected && element.ownerDocument.defaultView.getComputedStyle(element).display === 'none') {
            const name = element.nodeName;
            if (!characterControlDefaultDisplay.has(name)) {
                const body = element.ownerDocument.body;
                const sample = body.appendChild(element.ownerDocument.createElement(name));
                const defaultDisplay = element.ownerDocument.defaultView.getComputedStyle(sample).display;
                body.removeChild(sample);
                characterControlDefaultDisplay.set(name, defaultDisplay === 'none' ? 'block' : defaultDisplay);
            }
            values[index] = characterControlDefaultDisplay.get(name);
        }
    }
    elements.forEach((element, index) => {
        if (values[index] != null) element.style.display = values[index];
    });
}

/**
 * Selects the right menu for displaying the character editor.
 * @param {string} chid Character array index
 * @param {object} [param1] Options for the switch
 * @param {boolean} [param1.switchMenu=true] Whether to switch the menu
 */
export function select_selected_character(chid, { switchMenu = true } = {}) {
    //character select
    //console.log('select_selected_character() -- starting with input of -- ' + chid + ' (name:' + characters[chid].name + ')');
    const character = state.characters[chid];
    if (!character) {
        if (switchMenu) {
            select_rm_characters();
        }
        return false;
    }

    legacyFormVersion = { avatar: character.avatar, version: character.canonical_card_version };
    setTemporaryChatStatus(false);
    if (document.getElementById('rm_print_characters_block')?.dataset.reactCharacterLibraryOwner === 'react') {
        // The existing panel snapshot derives its active row from this_chid.
        // Refresh that projection rather than mutating React-owned rows.
        void shell().syncReactCharacterLibraryToolbarState();
    } else {
        document.getElementById('rm_print_characters_block')?.querySelectorAll('.character_select').forEach(row => row.classList.remove('is_active'));
        document.getElementById(`CharID${chid}`)?.classList.add('is_active');
    }

    select_rm_create({ switchMenu });
    if (switchMenu) setMenuType('character_edit');
    // Selecting a character switches the right nav to rm_ch_create_block, which
    // hosts the sole-owner React authoring panel; mount it on this path too.
    if (switchMenu) queueReactCharacterAuthoringRemount();
    for (const id of ['delete_button', 'export_button', 'world_button']) {
        const button = document.getElementById(id);
        if (button) button.style.display = 'flex';
    }

    //create text poles
    const backButton = document.getElementById('rm_button_back');
    if (backButton) backButton.style.display = 'none';
    //$("#character_import_button").css("display", "none");
    document.getElementById('create_button')?.setAttribute('value', 'Save');              // what is the use case for this?
    setCharacterSelectionVisibility('#dupe_button', true);
    const createButtonLabel = document.getElementById('create_button_label');
    if (createButtonLabel) createButtonLabel.style.display = 'none';
    setCharacterSelectionVisibility('.character-detail-edit-action', true);

    setCharacterSelectionVisibility('#set_chat_character_settings', true);
    if (character.name !== undefined) {
        for (const heading of document.getElementById('rm_button_selected_ch')?.querySelectorAll(':scope > h2') ?? []) {
            heading.textContent = character.name ?? '';
        }
    }

    // jQuery .val(value) clears the field for both null and undefined.
    const setMirrorValue = (id, value) => {
        const field = document.getElementById(id);
        if (field) field.value = value == null ? '' : String(value);
    };


    const popupHeading = document.getElementById('character_popup-button-h3');
    if (popupHeading && character.name !== undefined) popupHeading.textContent = character.name ?? '';
    setMirrorValue('character_name_pole', character.name);
    setMirrorValue('description_textarea', character.description);
    setMirrorValue('character_world', character.data?.extensions?.world || '');
    setMirrorValue('creator_notes_textarea', character.data?.creator_notes || character.creatorcomment);
    const formattedCreatorNotes = formatCreatorNotes(character.data?.creator_notes || character.creatorcomment, character.avatar);
    const creatorNotesSpoiler = document.getElementById('creator_notes_spoiler');
    if (creatorNotesSpoiler) creatorNotesSpoiler.innerHTML = formattedCreatorNotes;
    setMirrorValue('character_version_textarea', character.data?.character_version || '');
    setMirrorValue('system_prompt_textarea', character.data?.system_prompt || '');
    setMirrorValue('post_history_instructions_textarea', character.data?.post_history_instructions || '');
    setMirrorValue('tags_textarea', Array.isArray(character.data?.tags) ? character.data.tags.join(', ') : '');
    setMirrorValue('creator_textarea', character.data?.creator);
    setMirrorValue('character_version_textarea', character.data?.character_version || '');
    setMirrorValue('firstmessage_textarea', character.first_mes);
    setMirrorValue('scenario_pole', character.scenario);
    setMirrorValue('depth_prompt_prompt', character.data?.extensions?.depth_prompt?.prompt ?? '');
    setMirrorValue('depth_prompt_depth', character.data?.extensions?.depth_prompt?.depth ?? state.depth_prompt_depth_default);
    setMirrorValue('depth_prompt_role', character.data?.extensions?.depth_prompt?.role ?? state.depth_prompt_role_default);
    setMirrorValue('selected_chat_pole', character.chat);
    setMirrorValue('create_date_pole', timestampToMoment(character.create_date).toISOString());
    setMirrorValue('avatar_url_pole', character.avatar);
    setMirrorValue('chat_import_avatar_url', character.avatar);
    setMirrorValue('chat_import_character_name', character.name);
    setMirrorValue('character_json_data', character.json_data);

    updateFavButtonState(character.fav || character.fav == 'true');

    const avatarUrl = character.avatar != 'none' ? getThumbnailUrl('avatar', character.avatar) : state.default_avatar;
    const avatarPreview = document.getElementById('avatar_load_preview');
    if (avatarPreview && avatarUrl !== undefined) {
        if (avatarUrl === null) avatarPreview.removeAttribute('src');
        else avatarPreview.setAttribute('src', avatarUrl);
    }
    if (chid !== undefined) {
        document.querySelectorAll('.open_alternate_greetings').forEach(control => { control.dataset.chid = String(chid); });
    }
    const worldControl = document.getElementById('set_character_world');
    if (worldControl && chid !== undefined) worldControl.dataset.chid = String(chid);
    setWorldInfoButtonClass(chid);
    checkEmbeddedWorld(chid, { prompt: switchMenu });

    const nameContainer = document.getElementById('name_div');
    nameContainer?.classList.remove('displayBlock');
    nameContainer?.classList.add('displayNone');
    const renameButton = document.getElementById('renameCharButton');
    if (renameButton) renameButton.style.display = '';

    document.getElementById('form_create')?.setAttribute('actiontype', 'editcharacter');
    setCharacterSelectionVisibility('.form_create_bottom_buttons_block .chat_lorebook_button', true);
    // Update some stuff about the char management dropdown
    const sourceAvailable = getCharacterSource(chid);
    const sourceControl = document.getElementById('character_source');
    if (!sourceAvailable) sourceControl?.setAttribute('disabled', 'disabled');
    else sourceControl?.removeAttribute('disabled');

    emitCharacterEvent('CHARACTER_EDITOR_OPENED', chid);

    saveSettingsDebounced();
}


export async function openCharacterWorldPopup() {
    const storedChid = document.getElementById('set_character_world')?.dataset.chid;
    const chid = storedChid === '-1' ? -1 : storedChid;
    const creating = state.menu_type === 'create';
    if (!creating && chid === undefined) {
        toastr.error('Does not have an Id for this character in world select menu.');
        return;
    }
    const draft = creating ? state.create_save : null;
    let draftIdentity;
    let character = creating ? null : state.characters[chid];
    const avatar = character?.avatar;
    const stale = () => new Error('Character changed. Close this dialog and reopen it.');
    const guard = () => {
        if (shell().getCharacterWorldDraftIdentity?.() !== draftIdentity) throw stale();
        if (creating) {
            if (state.menu_type !== 'create' || getCurrentCharacterAuthoringMode() !== 'create' || state.create_save !== draft || shell().getCharacterWorldDraftIdentity() !== draftIdentity) throw stale();
        } else {
            const current = state.characters[chid];
            if (state.menu_type === 'create' || String(state.this_chid) !== String(chid) || !avatar || current?.avatar !== avatar || getCurrentCharacterAuthoringSource() !== current) throw stale();
            character = current;
        }
    };
    try {
        draftIdentity = shell().getCharacterWorldDraftIdentity?.();
        if (creating) {
            if (draftIdentity == null) throw new Error('Character draft identity is unavailable. Close this dialog and reopen it.');
        }
        guard();
        if (!creating) {
            await unshallowCharacter(String(chid));
            guard();
        }
        const fileName = creating ? '' : getCharaFilename(chid);
        const workspacePanels = await loadWorkspacePanelsModule();
        guard();
        const host = document.createElement('div');
        const existingCharLore = state.world_info.charLore?.find(entry => entry.name === fileName);
        const props = {
            characterName: (creating ? draft.name : character?.data?.name) || 'Nameless',
            primaryWorld: (creating ? draft.world : character?.data?.extensions?.world) || '',
            auxWorlds: [...(creating ? draft.extra_books ?? [] : existingCharLore?.extraBooks ?? [])],
            worldNames: [...state.world_names],
            onPrimaryChange: async name => { guard(); await charUpdatePrimaryWorld(name); guard(); },
            onAuxChange: async names => { guard(); charSetAuxWorlds(fileName, names); },
        };
        const popup = new Popup(host, POPUP_TYPE.TEXT, '', { allowVerticalScrolling: true });
        let cleanup = () => {};
        try {
            cleanup = workspacePanels.publishCharacterWorldInfoEditorProps(host, props, () => { void popup.completeCancelled(); });
            await popup.show();
        } finally {
            cleanup();
        }
    } catch (error) {
        toastr.error(String(error?.message ?? error));
    }
}


/**
 * Creates or edits a character based on the form data.
 * @param {Event} [e] Event that triggered the function call.
 * @param {{file: File, crop: unknown}} [replacementAvatar] Confirmed avatar for this edit only.
 */
export async function createOrEditCharacter(e, replacementAvatar) {
    if (!state.settingsReady) {
        console.warn('Settings not ready, aborting character creation/editing.');
        return;
    }

    const draftTagIds = getDraftTagIds();
    const infoAvatar = document.getElementById('rm_info_avatar');
    if (infoAvatar) infoAvatar.innerHTML = '';
    const form = /** @type {HTMLFormElement} */ (document.getElementById('form_create'));
    const formData = new FormData(form || undefined);
    const formVersion = legacyFormVersion;
    const editTarget = {
        id: String(state.this_chid), avatar: formData.get('avatar_url'),
        identity: shell().getCharacterWorldDraftIdentity?.(),
        chat: state.chat, metadata: state.chat_metadata,
    };
    const isCurrentEdit = () => String(state.this_chid) === editTarget.id
        && state.characters[state.this_chid]?.avatar === editTarget.avatar
        && shell().getCharacterWorldDraftIdentity?.() === editTarget.identity
        && state.chat === editTarget.chat && state.chat_metadata === editTarget.metadata;
    const creating = form?.getAttribute('actiontype') === 'createcharacter';
    const avatarUpload = creating ? state.create_save.avatar : replacementAvatar;
    const finishSave = beginCharacterSave(creating ? '' : String(formData.get('avatar_url') || ''));
    if (!finishSave) return;
    try {
        formData.set('fav', String(state.fav_ch_checked));
        const isNewChat = e instanceof CustomEvent && e.type === 'newChat';

        const rawFile = avatarUpload?.file;
        if (rawFile instanceof File) {
            const convertedFile = await ensureImageFormatSupported(rawFile);
            formData.set('avatar', convertedFile);
        }
        if (replacementAvatar && !isCurrentEdit()) return;

        const headers = getRequestHeaders({ omitContentType: true });

        if (creating) {
            if (String(document.getElementById('character_name_pole')?.value).length === 0) {
                toastr.error(t`Name is required`);
                return;
            }
            if (state.is_send_press) {
                toastr.error(t`Cannot create characters while generating. Stop the request and try again.`, t`Creation aborted`);
                return;
            }
            try {
            //if the character name text area isn't empty (only posible when creating a new character)
                let url = '/api/characters/create';

                if (avatarUpload?.crop != undefined) {
                    url += `?crop=${encodeURIComponent(JSON.stringify(avatarUpload.crop))}`;
                }

                formData.delete('alternate_greetings');
                for (const value of state.create_save.alternate_greetings) {
                    formData.append('alternate_greetings', value);
                }

                formData.append('extensions', JSON.stringify(state.create_save.extensions));

                const fetchResult = await fetch(url, {
                    method: 'POST',
                    headers: headers,
                    body: formData,
                    cache: 'no-cache',
                });

                if (!fetchResult.ok) {
                    throw new Error('Fetch result is not ok');
                }

                const avatarId = await fetchResult.text();

                document.getElementById('character_cross')?.click(); // closes the advanced character editing popup
                const fields = [
                    { id: '#character_name_pole', callback: value => state.create_save.name = value },
                    { id: '#description_textarea', callback: value => state.create_save.description = value },
                    { id: '#creator_notes_textarea', callback: value => state.create_save.creator_notes = value },
                    { id: '#character_version_textarea', callback: value => state.create_save.character_version = value },
                    { id: '#post_history_instructions_textarea', callback: value => state.create_save.post_history_instructions = value },
                    { id: '#system_prompt_textarea', callback: value => state.create_save.system_prompt = value },
                    { id: '#tags_textarea', callback: value => state.create_save.tags = value },
                    { id: '#creator_textarea', callback: value => state.create_save.creator = value },
                    { id: '#firstmessage_textarea', callback: value => state.create_save.first_message = value },
                    { id: '#scenario_pole', callback: value => state.create_save.scenario = value },
                    { id: '#depth_prompt_prompt', callback: value => state.create_save.depth_prompt_prompt = value },
                    { id: '#depth_prompt_depth', callback: value => state.create_save.depth_prompt_depth = value, defaultValue: state.depth_prompt_depth_default },
                    { id: '#depth_prompt_role', callback: value => state.create_save.depth_prompt_role = value, defaultValue: state.depth_prompt_role_default },
                    { id: '#character_json_data', callback: () => { } },
                    { id: '#alternate_greetings_template', callback: value => state.create_save.alternate_greetings = value, defaultValue: [] },
                    { id: '#character_world', callback: value => state.create_save.world = value },
                    { id: '#_character_extensions_fake', callback: _value => state.create_save.extensions = {} },
                ];

                fields.forEach(field => {
                    const fieldValue = field.defaultValue !== undefined ? field.defaultValue : '';
                    const element = document.getElementById(field.id.slice(1));
                    if (element) element.value = String(fieldValue);
                    if (field.callback) field.callback(fieldValue);
                });

                if (Array.isArray(state.create_save.extra_books) && state.create_save.extra_books.length > 0) {
                    const fileName = getCharaFilename(null, { manualAvatarKey: avatarId });
                    const charLore = state.world_info.charLore ?? [];
                    charLore.push({ name: fileName, extraBooks: state.create_save.extra_books });
                    Object.assign(state.world_info, { charLore: charLore });
                    saveSettingsDebounced();
                }
                state.create_save.extra_books = [];

                const popupHeading = document.getElementById('character_popup-button-h3');
                if (popupHeading) popupHeading.textContent = 'Create character';

                if (state.create_save.avatar === avatarUpload) state.create_save.avatar = null;

                let oldSelectedChar = null;
                if (state.this_chid !== undefined) {
                    oldSelectedChar = state.characters[state.this_chid].avatar;
                }

                console.log(`new avatar id: ${avatarId}`);
                assignTagIdsToAvatar(avatarId, draftTagIds);
                await getCharacters();

                select_rm_info('char_create', avatarId, oldSelectedChar);
            } catch (error) {
                console.error('Error creating character', error);
                toastr.error(t`Failed to create character`);
            }
        } else {
            try {
                if (formVersion.avatar !== formData.get('avatar_url') || typeof formVersion.version !== 'string' || !formVersion.version) {
                    throw new Error('Character form version unavailable; reload before saving');
                }
                formData.set('expected_card_json', formVersion.version);
                let url = '/api/characters/edit';

                if (avatarUpload?.crop != undefined) {
                    url += `?crop=${encodeURIComponent(JSON.stringify(avatarUpload.crop))}`;
                }

                formData.delete('alternate_greetings');
                const storedChid = document.querySelector('.open_alternate_greetings')?.dataset.chid;
                const chid = storedChid === '-1' ? -1 : storedChid;
                if (state.characters[chid] && Array.isArray(state.characters[chid]?.data?.alternate_greetings)) {
                    for (const value of state.characters[chid].data.alternate_greetings) {
                        formData.append('alternate_greetings', value);
                    }
                }

                const fetchResult = await fetch(url, {
                    method: 'POST',
                    headers: headers,
                    body: formData,
                    cache: 'no-cache',
                });

                if (!fetchResult.ok) {
                    if (fetchResult.status === 409) toastr.error(t`This character changed elsewhere. Your draft has been kept; copy your changes before reloading.`);
                    throw new Error('Fetch result is not ok');
                }
                const { canonical_card_version } = await fetchResult.json();
                acknowledgeLegacyCharacterWrite(formData.get('avatar_url'), formVersion.version, canonical_card_version);

                const editedAvatar = formData.get('avatar_url');
                if (!shouldRefreshCharacterAfterEdit(state.characters, editedAvatar)) {
                    return;
                }

                await getOneCharacter(editedAvatar);
                // The card refresh belongs to the saved avatar. Form, greeting,
                // and chat completion effects belong only to its original session.
                if (!isCurrentEdit()) return;
                state.favsToHotswap(); // Update fav state

                document.getElementById('create_button')?.setAttribute('value', 'Save');
                await emitCharacterEvent('CHARACTER_EDITED', { detail: { id: state.this_chid, character: state.characters[state.this_chid] } });
                if (!isCurrentEdit()) return;

                // Recreate the chat if it hasn't been used at least once (i.e. with continue).
                const message = getFirstMessage(undefined, { recordGreetingIdentity: hasKnownGreetingIdentity(state.chat) });
                const shouldRegenerateMessage =
                !isNewChat &&
                message.mes &&
                !state.chat_metadata.tainted &&
                !state.chat_metadata.greeting &&
                (state.chat.length === 0 || (state.chat.length === 1 && !state.chat[0].is_user && !state.chat[0].is_system));

                if (shouldRegenerateMessage) {
                    state.chat.splice(0, state.chat.length, message);
                    const messageId = (state.chat.length - 1);
                    await emitCharacterEvent('MESSAGE_RECEIVED', messageId, 'first_message');
                    if (!isCurrentEdit()) return;
                    await clearChat();
                    if (!isCurrentEdit()) return;
                    await printMessages();
                    if (!isCurrentEdit()) return;
                    await emitCharacterEvent('CHARACTER_MESSAGE_RENDERED', messageId, 'first_message');
                    if (!isCurrentEdit()) return;
                    await saveChatConditional();
                }
                return true;
            } catch (error) {
                console.log(error);
                toastr.error(t`Something went wrong while saving the character, or the image file provided was in an invalid format. Double check that the image is not a webp.`);
            }
        }
    } finally {
        finishSave();
    }
}


/**
 * Deletes a character completely, including associated chats if specified
 *
 * @param {string|string[]} characterKey - The key (avatar) of the character to be deleted
 * @param {Object} [options] - Optional parameters for the deletion
 * @param {boolean} [options.deleteChats=true] - Whether to delete associated chats or not
 * @param {string[]} [options.deleteWorlds] - World info names to delete (from caller's preflight)
 * @param {boolean} [options.temporaryChatAcknowledged=false] - Whether the caller already confirmed the temporary-chat data loss warning
 * @return {Promise<number|false>} The number deleted, or false if canceled.
 */
export async function deleteCharacter(characterKey, { deleteChats = true, deleteWorlds, temporaryChatAcknowledged = false, deleteContext = null } = {}) {
    const deleteFlowStartedAt = performance.now();
    if (!Array.isArray(characterKey)) {
        characterKey = [characterKey];
    }
    const deleteCandidates = getCharacterDeleteCandidates(state.characters, characterKey);

    const inTempChat = state.this_chid === undefined && state.name2 === state.neutralCharacterName;
    if (inTempChat && !temporaryChatAcknowledged) {
        const confirmClose = await Popup.show.confirm(
            t`You are currently in a temporary chat.`,
            t`Deleting this character will close the chat and you will lose any unsaved messages. Do you want to proceed?`,
        );
        if (!confirmClose) {
            return false;
        }
    }

    cancelCharacterSave();
    for (const avatar of characterKey) deletingCharacters.add(avatar);
    state.isCharacterDeleteReconcileInProgress = true;
    try {
        await Promise.all(characterKey.flatMap(avatar => [...(pendingCharacterSaves.get(avatar) ?? [])]));
        const closeChatResult = await closeCurrentChatForDelete();
        if (!closeChatResult) {
            return false;
        }

        // World info cascade preflight — only when caller did not provide choices
        let resolvedDeleteWorlds = deleteWorlds ?? [];

        if (deleteWorlds === undefined) {
            try {
                const preflightResponse = await fetch('/api/characters/delete-preflight', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({ avatars: characterKey }),
                    cache: 'no-cache',
                });
                if (preflightResponse.ok) {
                    const preflightData = await preflightResponse.json();
                    if (preflightData.worldInfos && preflightData.worldInfos.length > 0) {
                        const cascadeResult = await showWorldInfoCascadeDialog(preflightData.worldInfos);
                        if (cascadeResult === null) {
                            return false;
                        }
                        resolvedDeleteWorlds = cascadeResult.deleteWorlds;
                    }
                }
            } catch {
                // Preflight failure should not block deletion
            }
        }

        const deletedAvatars = [];
        const deletedWorlds = new Set();
        let worldCleanupWarning = false;

        for (const { avatar, character, index: chid } of deleteCandidates) {
            const chatLookupStartedAt = performance.now();
            const pastChats = character ? await getPastCharacterChats(chid).catch(() => []) : [];
            markPerfInteractionMetric('preDeleteChatLookupMs', performance.now() - chatLookupStartedAt);

            const msg = { avatar_url: avatar, delete_chats: deleteChats, delete_worlds: resolvedDeleteWorlds };

            const deleteRequestStartedAt = performance.now();
            const response = await fetch('/api/characters/delete', {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify(msg),
                cache: 'no-cache',
            }).catch(error => {
                console.warn('Character deletion could not be confirmed:', error);
                return null;
            });
            markPerfInteractionMetric('deleteRequestMs', performance.now() - deleteRequestStartedAt);

            if (!response?.ok) {
                toastr.error(response ? `${response.status} ${response.statusText}` : avatar, t`Failed to delete character`);
                continue;
            }

            deletedAvatars.push(avatar);
            const outcome = await response.json().catch(() => null);
            for (const name of outcome?.deletedWorlds ?? []) deletedWorlds.add(name);
            worldCleanupWarning ||= outcome?.worldCleanupWarning || (!outcome && resolvedDeleteWorlds.length > 0);
            if (outcome?.projectionWarning) toastr.warning(t`Deleted '${avatar}', but cleanup of its files is incomplete.`);
            try {
                state.accountStorage.removeItem(`AlertWI_${avatar}`);
                state.accountStorage.removeItem(`AlertRegex_${avatar}`);
                state.accountStorage.removeItem(`mediaWarningShown:${avatar}`);
                // Retire in-flight authorization requests before dropping the local
                // grant so a late failure cannot resurrect a deleted avatar's key.
                invalidateCharacterExternalMediaAuthorization(state.power_user, avatar);
                for (const key of ['external_media_allowed_overrides', 'external_media_forbidden_overrides']) {
                    const overrides = state.power_user?.[key];
                    if (Array.isArray(overrides) && overrides.includes(avatar)) {
                        state.power_user[key] = overrides.filter(id => id !== avatar);
                    }
                }

                deleteTagKey(avatar);
                select_rm_info('char_delete', character?.name ?? avatar);

                if (deleteChats) {
                    for (const chat of pastChats) {
                        const name = chat.file_name.replace('.jsonl', '');
                        await emitCharacterEvent('CHAT_DELETED', name);
                    }
                }

                await emitCharacterEvent('CHARACTER_DELETED', { id: chid, character: character ?? { avatar } });
            } catch (error) {
                console.warn('Character delete UI callback failed:', error);
            }
        }

        if (worldCleanupWarning) toastr.warning(t`World book cleanup did not finish.`);
        const keptWorlds = resolvedDeleteWorlds.filter(name => !deletedWorlds.has(name));
        if (keptWorlds.length && deletedAvatars.length) toastr.info(t`World books not deleted: ${keptWorlds.join(', ')}`);
        if (deletedWorlds.size) {
            try {
                await flushDeletedWorldsFromUI([...deletedWorlds]);
            } catch (error) {
                console.warn('Could not refresh deleted world books:', error);
            }
        }
        await removeCharacterFromUI(deletedAvatars, { deleteContext });
        markPerfInteractionMetric('deleteFlowMs', performance.now() - deleteFlowStartedAt);
        return deletedAvatars.length;
    } finally {
        for (const avatar of characterKey) deletingCharacters.delete(avatar);
        state.isCharacterDeleteReconcileInProgress = false;
        state.characterDeleteReconcileGeneration++;
    }
}
