import { requireCharacterLifecycleShellContext } from './lifecycle-shell-context.ts';
import { workspaceDiagnostics } from '../workspace-diagnostics.ts';
import { animation_duration, animation_easing } from '../workspace-motion.ts';
import { escapeHtml } from '../utils/index.ts';
import { getRequestHeaders } from '../request-context.ts';

type AnyRecord = Record<string, any>;
type AnyFn = (...args: any[]) => any;

export interface CharacterReadPorts {
    refreshCharacters: AnyFn;
    startRealtime: AnyFn;
    getCharacters: () => AnyRecord[];
    readCharacter: (avatarUrl: string) => Promise<AnyRecord | null | undefined>;
    preserveLoadedCharacterChat: (data: AnyRecord) => void;
    replaceCharacterAt: (index: number, data: AnyRecord) => void;
    warnCharacterMissingFromList: (avatarUrl: string) => void;
}

export function noop(..._args: any[]) {}

const lifecycleEvents: { emit: AnyFn } = { emit: noop };
export const emitCharacterEvent = (...args: any[]) => lifecycleEvents.emit(...args);

export function installCharacterLifecycleEvents(emit: AnyFn) {
    lifecycleEvents.emit = emit;
}

const lifecyclePorts: { current: CharacterReadPorts | null } = { current: null };

export function installCharacterReadPorts(ports: CharacterReadPorts) {
    lifecyclePorts.current = ports;
}

function getCharacterReadPorts(): CharacterReadPorts {
    if (!lifecyclePorts.current) throw new Error('Character read ports are not installed.');
    return lifecyclePorts.current;
}

export function getCharacters(...args: any[]) {
    return getCharacterReadPorts().refreshCharacters(...args);
}

export function startCharacterRealtime() {
    return getCharacterReadPorts().startRealtime();
}

export async function getOneCharacter(avatarUrl: string) {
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

export async function unshallowCharacter(characterId: number | string | undefined) {
    if (characterId === undefined) {
        return;
    }

    const character = getCharacterReadPorts().getCharacters()[Number(characterId)];
    if (!character) {
        return;
    }
    if (!character.shallow) return;
    if (!character.avatar) {
        return;
    }
    await getOneCharacter(character.avatar);
}

function shell(): AnyRecord {
    return requireCharacterLifecycleShellContext();
}

export const state: AnyRecord = new Proxy({}, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});

export const applyCharacterAuthoringSaveModel = (...args: any[]) => shell().applyCharacterAuthoringSaveModel(...args);
export const callGenericPopup = (...args: any[]) => shell().callGenericPopup(...args);
export const charSetAuxWorlds = (...args: any[]) => shell().charSetAuxWorlds(...args);
export const charUpdatePrimaryWorld = (...args: any[]) => shell().charUpdatePrimaryWorld(...args);
export const checkEmbeddedWorld = (...args: any[]) => shell().checkEmbeddedWorld(...args);
export const flushDeletedWorldsFromUI = (...args: any[]) => shell().flushDeletedWorldsFromUI(...args);
export const setWorldInfoButtonClass = (...args: any[]) => shell().setWorldInfoButtonClass(...args);
export const showWorldInfoCascadeDialog = (...args: any[]) => shell().showWorldInfoCascadeDialog(...args);
export const Popup: AnyRecord & (new (...args: any[]) => any) = new Proxy(function () {} as unknown as (new (...args: any[]) => any) & AnyRecord, {
    get: (_, key) => shell().Popup[key],
    construct: (_, args) => new (shell().Popup)(...args),
});
export const POPUP_RESULT: AnyRecord = new Proxy({}, { get: (_, key) => shell().POPUP_RESULT[key] });
export const POPUP_TYPE: AnyRecord = new Proxy({}, { get: (_, key) => shell().POPUP_TYPE[key] });
export const t = (...args: any[]) => shell().t(...args);

export const clearChat = (...args: any[]) => shell().clearChat(...args);
export const closeCurrentChatForDelete = (...args: any[]) => shell().closeCurrentChatForDelete(...args);
export const getDraftTagIds = (...args: any[]) => shell().getDraftTagIds(...args);
export const assignTagIdsToAvatar = (...args: any[]) => shell().assignTagIdsToAvatar(...args);
export const deleteTagKey = (...args: any[]) => shell().deleteTagKey(...args);
export const delay = (...args: any[]) => shell().delay(...args);
export const ensureImageFormatSupported = (...args: any[]) => shell().ensureImageFormatSupported(...args);
export const renderCreatorNotesFragment = (...args: any[]) => shell().renderCreatorNotesFragment(...args);
export const getCharaFilename = (...args: any[]) => shell().getCharaFilename(...args);
export const getCharacterSource = (...args: any[]) => shell().getCharacterSource(...args);
export const getCurrentCharacterAuthoringMode = (...args: any[]) => shell().getCurrentCharacterAuthoringMode(...args);
export const getCurrentCharacterAuthoringSource = (...args: any[]) => shell().getCurrentCharacterAuthoringSource(...args);
export const getFirstMessage = (...args: any[]) => shell().getFirstMessage(...args);
export const getPastCharacterChats = (...args: any[]) => shell().getPastCharacterChats(...args);
export const getThumbnailUrl = (...args: any[]) => shell().getThumbnailUrl(...args);
export const markPerfInteractionMetric = (...args: any[]) => shell().markPerfInteractionMetric(...args);
export const printMessages = (...args: any[]) => shell().printMessages(...args);
export const queueReactCharacterAuthoringRemount = (...args: any[]) => shell().queueReactCharacterAuthoringRemount(...args);
export const reloadCurrentChat = (...args: any[]) => shell().reloadCurrentChat(...args);
export const removeCharacterFromUI = (...args: any[]) => shell().removeCharacterFromUI(...args);
export const renamePastChats = (...args: any[]) => shell().renamePastChats(...args);
export const renameTagKey = (...args: any[]) => shell().renameTagKey(...args);
export const cancelCharacterSave = () => shell().cancelCharacterSave();
export const saveChatConditional = (...args: any[]) => shell().saveChatConditional(...args);
export const saveCharacterDebounced = (...args: any[]) => shell().saveCharacterDebounced(...args);
export const saveSettingsDebounced = (...args: any[]) => shell().saveSettingsDebounced(...args);
export const setCharacterName = (...args: any[]) => shell().setCharacterName(...args);
export const cancelTtsPlay = (...args: any[]) => shell().cancelTtsPlay(...args);
export const stopGeneration = (...args: any[]) => shell().stopGeneration(...args);
export const getUserName = (...args: any[]) => shell().getUserName(...args);
export const resetCharacterSearch = (...args: any[]) => shell().resetCharacterSearch(...args);
export const prepareChatTransition = (...args: any[]) => shell().prepareChatTransition(...args);
export const observeSettingsRevision = (...args: any[]) => shell().observeSettingsRevision(...args);
export const renderTemplateFragment = (...args: any[]) => shell().renderTemplateFragment(...args);
export const getChat = (...args: any[]) => shell().getChat(...args);
export const persistMainChatMessageListScrollSnapshotBeforeClear = (...args: any[]) => shell().persistMainChatMessageListScrollSnapshotBeforeClear(...args);
export const closeWorkspaceChildSlotHost = (...args: any[]) => shell().closeWorkspaceChildSlotHost(...args);
export const renderTemplateAsync = (...args: any[]) => shell().renderTemplateAsync(...args);
export { animation_duration, animation_easing };
export const select_rm_characters = (...args: any[]) => shell().select_rm_characters(...args);
export const select_rm_create = (...args: any[]) => shell().select_rm_create(...args);
export const select_rm_info = (...args: any[]) => shell().select_rm_info(...args);
export const setCharacterId = (...args: any[]) => shell().setCharacterId(...args);
export const setMenuType = (...args: any[]) => shell().setMenuType(...args);
export const setTemporaryChatStatus = (...args: any[]) => shell().setTemporaryChatStatus(...args);
export const timestampToMoment = (...args: any[]) => shell().timestampToMoment(...args);
export const updateFavButtonState = (...args: any[]) => shell().updateFavButtonState(...args);
export const clearDraftCharacterTags = (...args: any[]) => shell().clearDraftCharacterTags(...args);
export const publishCharacterAuthoring = (...args: any[]) => shell().publishCharacterAuthoring(...args);
export const updateCharacterRow = (...args: any[]) => shell().updateCharacterRow(...args);
export const setCharacterSettingsOverrides = (...args: any[]) => shell().setCharacterSettingsOverrides(...args);
export const getCharacterWorldDraftIdentity = (...args: any[]) => shell().getCharacterWorldDraftIdentity(...args);
export const syncReactCharacterLibraryToolbarState = (...args: any[]) => shell().syncReactCharacterLibraryToolbarState(...args);
export const openCharacterChat = (...args: any[]) => shell().openCharacterChat(...args);
export const getCharacterCardTarget = (...args: any[]) => shell().getCharacterCardTarget(...args);

export const pendingCharacterSaves = new Map<string, Set<Promise<unknown>>>();
export const deletingCharacters = new Set<string>();
export const characterControlDisplay = new WeakMap<object, string>();
export const characterControlDefaultDisplay = new Map<string, string>();
export const escapeHtmlForLifecycle = escapeHtml;
export { getRequestHeaders };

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
