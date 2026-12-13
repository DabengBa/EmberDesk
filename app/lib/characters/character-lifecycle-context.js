import { requireCharacterLifecycleShellContext } from '../../../public/scripts/character-lifecycle-shell-context.js';
import { workspaceDiagnostics } from '../workspace-diagnostics.ts';
import { animation_duration, animation_easing } from '../workspace-motion.ts';
import { escapeHtml } from '../../../public/scripts/utils.js';
import { loadWorkspacePanelsModule } from '../../../public/scripts/workspace-panels-react-bridge.js';
import { getRequestHeaders } from '../../../public/scripts/request-context.js';

export function noop() {}

export const lifecycleEvents = { emit: noop };
export const emitCharacterEvent = (...args) => lifecycleEvents.emit(...args);

export function installCharacterLifecycleEvents(emit) {
    lifecycleEvents.emit = emit;
}

export const lifecyclePorts = { current: null };

export function installCharacterReadPorts(ports) {
    lifecyclePorts.current = ports;
}

export function getCharacterReadPorts() {
    if (!lifecyclePorts.current) throw new Error('Character read ports are not installed.');
    return lifecyclePorts.current;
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
        return;
    }

    const character = getCharacterReadPorts().getCharacters()[characterId];
    if (!character) {
        return;
    }
    if (!character.shallow) return;
    if (!character.avatar) {
        return;
    }
    await getOneCharacter(character.avatar);
}

export function shell() {
    return requireCharacterLifecycleShellContext();
}

export const state = new Proxy({}, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});

export const applyCharacterAuthoringSaveModel = (...args) => shell().applyCharacterAuthoringSaveModel(...args);
export const callGenericPopup = (...args) => shell().callGenericPopup(...args);
export const charSetAuxWorlds = (...args) => shell().charSetAuxWorlds(...args);
export const charUpdatePrimaryWorld = (...args) => shell().charUpdatePrimaryWorld(...args);
export const checkEmbeddedWorld = (...args) => shell().checkEmbeddedWorld(...args);
export const flushDeletedWorldsFromUI = (...args) => shell().flushDeletedWorldsFromUI(...args);
export const setWorldInfoButtonClass = (...args) => shell().setWorldInfoButtonClass(...args);
export const showWorldInfoCascadeDialog = (...args) => shell().showWorldInfoCascadeDialog(...args);
export const Popup = new Proxy(function () {}, {
    get: (_, key) => shell().Popup[key],
    construct: (_, args) => new (shell().Popup)(...args),
});
export const POPUP_RESULT = new Proxy({}, { get: (_, key) => shell().POPUP_RESULT[key] });
export const POPUP_TYPE = new Proxy({}, { get: (_, key) => shell().POPUP_TYPE[key] });
export const t = (...args) => shell().t(...args);

export const clearChat = (...args) => shell().clearChat(...args);
export const closeCurrentChatForDelete = (...args) => shell().closeCurrentChatForDelete(...args);
export const getDraftTagIds = (...args) => shell().getDraftTagIds(...args);
export const assignTagIdsToAvatar = (...args) => shell().assignTagIdsToAvatar(...args);
export const deleteTagKey = (...args) => shell().deleteTagKey(...args);
export const delay = (...args) => shell().delay(...args);
export const ensureImageFormatSupported = (...args) => shell().ensureImageFormatSupported(...args);
export const renderCreatorNotesFragment = (...args) => shell().renderCreatorNotesFragment(...args);
export const getCharaFilename = (...args) => shell().getCharaFilename(...args);
export const getCharacterSource = (...args) => shell().getCharacterSource(...args);
export const getCurrentCharacterAuthoringMode = (...args) => shell().getCurrentCharacterAuthoringMode(...args);
export const getCurrentCharacterAuthoringSource = (...args) => shell().getCurrentCharacterAuthoringSource(...args);
export const getFirstMessage = (...args) => shell().getFirstMessage(...args);
export const getPastCharacterChats = (...args) => shell().getPastCharacterChats(...args);
export const getThumbnailUrl = (...args) => shell().getThumbnailUrl(...args);
export const markPerfInteractionMetric = (...args) => shell().markPerfInteractionMetric(...args);
export const printMessages = (...args) => shell().printMessages(...args);
export const queueReactCharacterAuthoringRemount = (...args) => shell().queueReactCharacterAuthoringRemount(...args);
export const reloadCurrentChat = (...args) => shell().reloadCurrentChat(...args);
export const removeCharacterFromUI = (...args) => shell().removeCharacterFromUI(...args);
export const renamePastChats = (...args) => shell().renamePastChats(...args);
export const renameTagKey = (...args) => shell().renameTagKey(...args);
export const cancelCharacterSave = () => shell().cancelCharacterSave();
export const saveChatConditional = (...args) => shell().saveChatConditional(...args);
export const saveCharacterDebounced = (...args) => shell().saveCharacterDebounced(...args);
export const saveSettingsDebounced = (...args) => shell().saveSettingsDebounced(...args);
export const setCharacterName = (...args) => shell().setCharacterName(...args);
export const cancelTtsPlay = (...args) => shell().cancelTtsPlay(...args);
export const stopGeneration = (...args) => shell().stopGeneration(...args);
export const getUserName = (...args) => shell().getUserName(...args);
export const resetCharacterSearch = (...args) => shell().resetCharacterSearch(...args);
export const prepareChatTransition = (...args) => shell().prepareChatTransition(...args);
export const observeSettingsRevision = (...args) => shell().observeSettingsRevision(...args);
export const renderTemplateFragment = (...args) => shell().renderTemplateFragment(...args);
export const getChat = (...args) => shell().getChat(...args);
export const persistMainChatMessageListScrollSnapshotBeforeClear = (...args) => shell().persistMainChatMessageListScrollSnapshotBeforeClear(...args);
export const closeWorkspaceChildSlotHost = (...args) => shell().closeWorkspaceChildSlotHost(...args);
export const renderTemplateAsync = (...args) => shell().renderTemplateAsync(...args);
export { animation_duration, animation_easing };
export const select_rm_characters = (...args) => shell().select_rm_characters(...args);
export const select_rm_create = (...args) => shell().select_rm_create(...args);
export const select_rm_info = (...args) => shell().select_rm_info(...args);
export const setCharacterId = (...args) => shell().setCharacterId(...args);
export const setMenuType = (...args) => shell().setMenuType(...args);
export const setTemporaryChatStatus = (...args) => shell().setTemporaryChatStatus(...args);
export const timestampToMoment = (...args) => shell().timestampToMoment(...args);
export const updateFavButtonState = (...args) => shell().updateFavButtonState(...args);
export const clearDraftCharacterTags = (...args) => shell().clearDraftCharacterTags(...args);
export const publishCharacterAuthoring = (...args) => shell().publishCharacterAuthoring(...args);
export const updateCharacterRow = (...args) => shell().updateCharacterRow(...args);
export const setCharacterSettingsOverrides = (...args) => shell().setCharacterSettingsOverrides(...args);
export const getCharacterWorldDraftIdentity = (...args) => shell().getCharacterWorldDraftIdentity(...args);
export const syncReactCharacterLibraryToolbarState = (...args) => shell().syncReactCharacterLibraryToolbarState(...args);
export const openCharacterChat = (...args) => shell().openCharacterChat(...args);
export const getCharacterCardTarget = (...args) => shell().getCharacterCardTarget(...args);

export const pendingCharacterSaves = new Map();
export const deletingCharacters = new Set();
export const characterControlDisplay = new WeakMap();
export const characterControlDefaultDisplay = new Map();
export const escapeHtmlForLifecycle = escapeHtml;
export { loadWorkspacePanelsModule, getRequestHeaders };

export const AUTHORING_FANOUT_FIELDS = new Set([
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

export { workspaceDiagnostics };
