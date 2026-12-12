import toastr from '../../../public/scripts/notifications.js';
import { CHAT_TRUNCATION, debounce_timeout } from '../../../public/scripts/constants.js';
import * as requestContext from '../../../public/scripts/request-context.js';
import { preserveMessageUid } from '../../../public/scripts/message-uid.js';

const getRequestHeaders = (...args) => requestContext.getRequestHeaders(...args);
import { createOrEditCharacter } from '../../../public/scripts/character-lifecycle-service.js';
import { getCharacterPatchVersion } from '../../../public/scripts/character-version.js';
import { acknowledgeLegacyCharacterWrite } from '../../../public/scripts/character-lifecycle-service.js';
import { ensureMessageMediaIsArray, scrollChatToBottom } from '../../../public/scripts/message-service.js';
import { runDeleteCharacterClosePreflight } from '../../../public/scripts/delete-character-preflight.js';
import { getChatOpsShellContext, requireChatOpsShellContext } from '../../../public/scripts/chat-ops-shell-context.js';
import { buildGreetingOptions, canSwitchGreeting, replaceGreeting } from '../../../public/scripts/main-chat-greetings.js';
import { getComposerSnapshot, renameComposerDraftContext, requestComposerFocus, subscribeComposerState } from '../../../public/scripts/main-chat-composer-service.js';
import { getWorkspaceBulkDeleteController } from '../dialogue-service.ts';
import { publishLocalWorkspaceEvent, withWorkspaceTabHeader } from '../../../public/scripts/workspace-realtime.js';
import { beginWorkspaceSessionScope, getCurrentWorkspaceSessionScope, isWorkspaceAbortError } from '../../../public/scripts/workspace-session-scope.js';
import { renameChat as renameChatOperation } from './chat-operations.js';
export { getFirstDisplayedMessageId } from './view-commands.js';


function shell() {
    return requireChatOpsShellContext();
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


const publishChatEvent = (...args) => shell().publishChatEvent?.(...args);
const compressRequest = (...args) => shell().compressRequest(...args);
const cancelDebouncedChatSave = (...args) => shell().cancelDebouncedChatSave(...args);
const cancelDebouncedMetadataSave = (...args) => shell().cancelDebouncedMetadataSave(...args);

const closeMessageEditor = (...args) => shell().closeMessageEditor(...args);
const getChatMessageCommands = (...args) => shell().getChatMessageCommands(...args);

const delay = (...args) => shell().delay(...args);
const deleteMainChatMessageListScrollSnapshot = (...args) => shell().deleteMainChatMessageListScrollSnapshot(...args);
const equalsIgnoreCaseAndAccents = (...args) => shell().equalsIgnoreCaseAndAccents(...args);

const getChatResult = (...args) => shell().getChatResult(...args);
const getCurrentChatId = (...args) => shell().getCurrentChatId(...args);

const getMainChatReactVisibleWindow = (...args) => shell().getMainChatReactVisibleWindow(...args);
const hasMainChatMessageListScrollRestore = (...args) => shell().hasMainChatMessageListScrollRestore(...args);
const humanizedDateTime = (...args) => shell().humanizedDateTime(...args);

const mountReactMainChatMessageListPanel = (...args) => shell().mountReactMainChatMessageListPanel(...args);
const persistMainChatMessageListScrollSnapshotBeforeClear = (...args) => shell().persistMainChatMessageListScrollSnapshotBeforeClear(...args);
const queueMainChatMessageListScrollRestore = (...args) => shell().queueMainChatMessageListScrollRestore(...args);

export async function reloadCurrentChat() {
    return getChatOpsShellContext()?.reloadCurrentChat();
}


let activeCharacterChatLoad;
let activeChatLoadController = null;
let failedCharacterChatLoad;
let loadedChatIdentity = null;
let chatSessionVersion = 0;
export const getChatSessionVersion = () => chatSessionVersion;
// Each record belongs to a particular successful read (or explicit creation),
// not merely to a character: reopening a file replaces the record.
const chatVersions = new Map();
const chatWriteQueues = new Map();
const pendingDeleteSaves = new Map();
let chatClearInProgress = false;

export function suspendCurrentChatSaveForDelete(identity) {
    if (!identity?.avatar || !identity?.chat) return () => {};
    const key = chatSaveKey(identity.avatar, identity.chat);
    const hadTimeout = Boolean(state.chatSaveTimeout && key === currentChatSaveKey());
    if (key === currentChatSaveKey()) cancelDebouncedChatSave();
    pendingDeleteSaves.set(key, (pendingDeleteSaves.get(key) ?? 0) + 1);
    let released = false;
    return (resume = false) => {
        if (released) return;
        released = true;
        const remaining = (pendingDeleteSaves.get(key) ?? 1) - 1;
        if (remaining > 0) {
            pendingDeleteSaves.set(key, remaining);
        } else {
            pendingDeleteSaves.delete(key);
        }
        if (resume && hadTimeout && !pendingDeleteSaves.has(key) && key === currentChatSaveKey()) {
            saveChatDebounced();
        }
    };
}

export function hasUnresolvedChatWrite() {
    const character = state.characters[state.this_chid];
    if (!character?.avatar || !character?.chat) return false;
    const key = chatSaveKey(character.avatar, character.chat);
    const record = chatVersions.get(key);
    return Boolean(chatWriteQueues.has(key) || (record && (record.pending || record.conflicted)));
}

async function serializeChatWrite(key, work) {
    const previous = chatWriteQueues.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(work);
    chatWriteQueues.set(key, next);
    try { return await next; } finally {
        if (chatWriteQueues.get(key) === next) chatWriteQueues.delete(key);
    }
}

async function sendChatWrite(request, url = '/api/chats/save') {
    const send = async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            const transport = requestContext.fetchWithCsrfRecovery ?? fetch;
            return await transport(url, {
                ...request,
                headers: withWorkspaceTabHeader(request?.headers ?? {}),
                signal: controller.signal,
            });
        } finally {
            clearTimeout(timer);
        }
    };
    try {
        return await send();
    } catch {
        // The first request may already have committed. Replay the exact body.
        try {
            return await send();
        } catch (error) {
            error.unknownChatWriteOutcome = true;
            throw error;
        }
    }
}

/**
 * Run a current-chat deletion under the same queue as saves. `remove` must
 * reject unless the deletion has been confirmed; it is responsible for its
 * own durable operation ID and retry. No fresh GET is performed.
 * @template T
 * @param {{avatar: string, chat: string}} identity
 * @param {(version: string) => Promise<T>} remove
 * @param {{suspendConditionalSaves?: boolean}} [options]
 * @returns {Promise<T>}
 */
export async function withCurrentChatDeleteVersion(identity, remove, { suspendConditionalSaves = true } = {}) {
    const character = state.characters[state.this_chid];
    const chat = state.chat;
    const session = chatSessionVersion;
    const key = chatSaveKey(identity.avatar, identity.chat);
    const current = () => state.characters[state.this_chid] === character && character?.avatar === identity.avatar
        && character?.chat === identity.chat && state.chat === chat && chatSessionVersion === session;
    if (!current()) throw new Error('The requested chat is not the current session');
    // A conditional save may have taken the UI save lock but not yet entered
    // the per-file queue. Let it finish before placing the delete in that queue.
    if (state.isChatSaving) {
        await waitUntilCondition(() => !state.isChatSaving, state.DEFAULT_SAVE_EDIT_TIMEOUT, 100);
        if (!current()) throw new Error('The requested chat is not the current session');
    }
    return serializeChatWrite(key, async () => {
        const record = chatVersions.get(key);
        if (!current() || !record?.version || record.pending || record.conflicted || record.session !== session || record.chatReference !== chat) {
            throw new Error('The loaded chat version is unavailable or its save is unresolved');
        }
        // A rejected transport can have committed remotely. Fail closed until
        // recovery explicitly reloads, even when the delete result is unknown.
        record.conflicted = true;
        record.deleting = suspendConditionalSaves;
        try {
            return await remove(record.version);
        } finally {
            record.deleting = false;
        }
    });
}

export function shouldPreserveCharacterChatTarget(avatar, chat) {
    return [activeCharacterChatLoad, failedCharacterChatLoad].some(load => load && load.avatar === avatar && load.chat === chat);
}
const saveTokenCache = (...args) => shell().saveTokenCache(...args);

const select_rm_characters = (...args) => shell().select_rm_characters(...args);
const setActiveCharacter = (...args) => shell().setActiveCharacter(...args);
const setCharacterId = (...args) => shell().setCharacterId(...args);
const setCharacterName = (...args) => shell().setCharacterName(...args);
const sortMoments = (...args) => shell().sortMoments(...args);
const t = (...args) => shell().t(...args);
const timestampToMoment = (...args) => shell().timestampToMoment(...args);
const unshallowCharacter = (...args) => shell().unshallowCharacter(...args);
const uuidv4 = (...args) => shell().uuidv4(...args);
const waitUntilCondition = (...args) => shell().waitUntilCondition(...args);
const Popup = new Proxy(function () {}, {
    get: (_, key) => shell().Popup[key],
    construct: (_, args) => new (shell().Popup)(...args),
});

/**
 * Deletes a character chat by its name.
 * @param {string} characterId Character ID to delete chat for
 * @param {string} fileName Name of the chat file to delete (without .jsonl extension)
 * @returns {Promise<void>} A promise that resolves when the chat is deleted.
 */
export async function deleteCharacterChatByName(characterId, fileName) {
    // Make sure all the data is loaded.
    await unshallowCharacter(characterId);

    /** @type {Character} */
    const character = state.characters[characterId];
    if (!character) {
        console.warn(`Character with ID ${characterId} not found.`);
        return;
    }

    if (String(characterId) === String(state.this_chid) && fileName === character.chat) {
        await shell().deleteCurrentChatWithRecovery(`${fileName}.jsonl`);
        return;
    }

    await shell().deleteHistoryChatConditional({ avatar: character.avatar, chat: fileName });

    if (fileName === character.chat) {
        const chatsResponse = await fetch('/api/characters/chats', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ avatar_url: character.avatar }),
        });
        const chats = Object.values(await chatsResponse.json());
        chats.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));
        const newChatName = chats.length && typeof chats[0] === 'object' ? chats[0].file_name.replace('.jsonl', '') : `${character.name} - ${humanizedDateTime()}`;
        await updateRemoteChatName(characterId, newChatName);
    }

    await publishChatEvent('CHAT_DELETED', fileName);
}


/**
 * React-owned long-chat load-earlier command.
 * Expands the immutable projection window; React renders the resulting rows.
 * @param {number|null} [messagesToLoad=null]
 * @returns {Promise<void>}
 */
export async function loadEarlierChatMessages(messagesToLoad = null) {
    const visibleWindow = getMainChatReactVisibleWindow(state.reactMainChatProjectionCleared ? [] : state.chat);
    const count = Number.isInteger(messagesToLoad) && messagesToLoad > 0
        ? messagesToLoad
        : CHAT_TRUNCATION;
    state.mainChatVisibleStartIndices.set(getCurrentChatId(), Math.max(
        0,
        (visibleWindow.visibleMessageIds.length > 0
            ? Number(visibleWindow.visibleMessageIds[0])
            : state.chat.length) - count,
    ));
    await publishChatEvent('MORE_MESSAGES_LOADED');
    void mountReactMainChatMessageListPanel();
}


export async function printMessages() {
    state.mainChatMessageUiState.clear();
    state.reactMainChatProjectionCleared = false;
    const shouldRestore = hasMainChatMessageListScrollRestore();
    void mountReactMainChatMessageListPanel();
    if (!shouldRestore && !document.getElementById('chat')?.hasAttribute('data-reply-viewport-following')) {
        scrollChatToBottom({ waitForFrame: true });
    }
}


/**
 * Visually removes all chat message elements.
 * @param {object} [options] Options
 * @param {boolean} [options.clearData=false] Optionally clear the chat array's contents.
 */
function beginChatTransition() {
    if (chatClearInProgress || chatWriteQueues.has(currentChatSaveKey())) {
        toastr.info('Wait for the current chat save to finish before switching.', 'Chat is still saving');
        throw new Error('Current chat write has not finished');
    }
    chatClearInProgress = true;
}

async function checkpointChatTransition() {
    const recoveryRecord = chatVersions.get(currentChatSaveKey());
    if (recoveryRecord?.recoveryFailed && recoveryRecord.session === chatSessionVersion && recoveryRecord.chatReference === state.chat) {
        toastr.error('The recovery draft is not saved. Keep this chat open and retry saving after storage is available.', 'Recovery storage error', { timeOut: 0 });
        throw new Error('Chat conflict recovery has not been saved');
    }
    if (recoveryRecord?.pending && recoveryRecord.session === chatSessionVersion && recoveryRecord.chatReference === state.chat) {
        const character = state.characters[state.this_chid];
        try {
            const captured = shell().captureChatSaveRecovery?.();
            if (!captured || !shell().preserveChatSaveConflict) throw new Error('Recovery storage is unavailable');
            await shell().preserveChatSaveConflict({ avatar: character.avatar, chat: character.chat }, captured, () => true);
        } catch (error) {
            toastr.error('The unconfirmed save could not be preserved. Keep this chat open and retry after storage is available.', 'Recovery storage error', { timeOut: 0 });
            throw error;
        }
    }
    await shell().beforeClearRecovery?.();
}

export async function prepareChatTransition(previous) {
    beginChatTransition();
    try {
        const capture = () => {
            const character = state.characters[state.this_chid];
            return {
                session: chatSessionVersion,
                chat: state.chat,
                avatar: character?.avatar,
                name: character?.chat,
                recovery: character ? shell().captureChatSaveRecovery() : null,
            };
        };
        const check = current => {
            if (previous && (previous.session !== current.session || previous.chat !== current.chat
                || previous.avatar !== current.avatar || previous.name !== current.name
                || JSON.stringify(previous.recovery) !== JSON.stringify(current.recovery))) {
                toastr.warning('The chat changed while the character request was in progress. Keep this page open and save or recover your edits before switching.', 'Chat could not be switched', { timeOut: 0 });
                throw new Error('Chat changed during character transition');
            }
        };
        check(capture());
        await checkpointChatTransition();
        const current = capture();
        check(current);
        return current;
    } finally {
        chatClearInProgress = false;
    }
}

export async function clearChat({ clearData = false, preserveMainChatScrollSnapshot = true, isCurrent = () => true } = {}) {
    beginChatTransition();
    try {
        await checkpointChatTransition();
        if (!isCurrent()) return false;
        chatSessionVersion++;
        if (clearData && activeChatLoadController) {
            const abortReason = typeof DOMException === 'function' ? new DOMException('Workspace session aborted', 'AbortError') : new Error('Workspace session aborted');
            activeChatLoadController.abort(abortReason);
        }
        cancelDebouncedChatSave();
        cancelDebouncedMetadataSave();
        closeMessageEditor();
        if (preserveMainChatScrollSnapshot) {
            persistMainChatMessageListScrollSnapshotBeforeClear();
        }
        state.extension_prompts = {};
        if (state.is_delete_mode) {
            getWorkspaceBulkDeleteController().finish();
        }

        const zoomedAvatars = document.querySelectorAll('.zoomed_avatar[forChar]');
        if (zoomedAvatars.length) {
            console.debug('saw avatars to remove');
            zoomedAvatars.forEach(avatar => avatar.remove());
        } else { console.debug('saw no avatars'); }

        if (clearData) {
            state.chat.length = 0;
            loadedChatIdentity = null;
        }
        state.reactMainChatProjectionCleared = true;
        void mountReactMainChatMessageListPanel();
    } finally {
        chatClearInProgress = false;
    }
}


export async function renamePastChats(oldAvatar, newAvatar, newName) {
    const pastChats = await getPastCharacterChats();

    for (const { file_name } of pastChats) {
        try {
            const fileNameWithoutExtension = file_name.replace('.jsonl', '');
            const getChatResponse = await fetch('/api/chats/get', {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify({
                    ch_name: newName,
                    file_name: fileNameWithoutExtension,
                    avatar_url: newAvatar,
                }),
                cache: 'no-cache',
            });

            if (getChatResponse.ok) {
                const currentChat = await getChatResponse.json();
                const version = getChatResponse.headers.get('X-Chat-Version');
                if (!version || !Array.isArray(currentChat)) throw new Error('Past chat version is unavailable');

                for (const message of currentChat) {
                    if (message.is_user || message.is_system || message.extra?.type == state.system_message_types.NARRATOR) {
                        continue;
                    }

                    if (message.name !== undefined) {
                        message.name = newName;
                    }
                }

                await publishChatEvent('CHARACTER_RENAMED_IN_PAST_CHAT', currentChat, oldAvatar, newAvatar);

                const saveChatRequest = await compressRequest({
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({
                        ch_name: newName,
                        file_name: fileNameWithoutExtension,
                        chat: currentChat,
                        avatar_url: newAvatar,
                        version,
                        operationId: crypto.randomUUID(),
                    }),
                    cache: 'no-cache',
                });
                const key = chatSaveKey(newAvatar, fileNameWithoutExtension);
                await serializeChatWrite(key, async () => {
                    // Do this inside the queue, before the request: even an
                    // ambiguous network failure must not leave the old token
                    // available to a queued save of the in-memory chat.
                    const loaded = chatVersions.get(key);
                    if (loaded) loaded.conflicted = true;
                    const response = await sendChatWrite(saveChatRequest);
                    if (!response.ok) throw new Error('Could not save chat');
                    const result = await response.json();
                    if (typeof result?.version !== 'string' || !result.version) throw new Error('Chat save response is missing its version');
                });
            } else {
                throw new Error('Past chat could not be loaded');
            }
        } catch (error) {
            toastr.error(t`Past chat could not be updated: ${file_name}`);
            console.error(error);
        }
    }
}


export function saveChatDebounced(shouldSave = () => true) {
    const chid = state.this_chid;
    const key = currentChatSaveKey();
    const chat = state.chat;
    const session = chatSessionVersion;
    const stillCurrent = () => chid === state.this_chid && key === currentChatSaveKey() && chat === state.chat && session === chatSessionVersion && !pendingDeleteSaves.has(key) && shouldSave();

    cancelDebouncedChatSave();

    state.chatSaveTimeout = setTimeout(async () => {
        if (!stillCurrent()) {
            console.warn('Chat save timeout triggered, but chid changed. Aborting.');
            return;
        }

        console.debug('Chat save timeout triggered');
        await saveChatConditional(stillCurrent);
        console.debug('Chat saved');
    }, state.DEFAULT_SAVE_EDIT_TIMEOUT);
}


/**
 * Saves the chat to the server.
 * @param {object} [options] - Additional options.
 * @param {string} [options.chatName] The name of the chat file to save to
 * @param {object} [options.withMetadata] Additional metadata to save with the chat
 * @param {number} [options.mesId] The message ID to save the chat up to
 * @param {boolean} [options.force] Force the saving despite the integrity check result
 * @param {ChatMessage[]} [options.chatData] Chat snapshot to save instead of the current in-memory chat
 *
 * @returns {Promise<boolean|undefined>}
 */
const chatSaveKey = (avatar, name) => JSON.stringify([avatar, name]);
const currentChatSaveKey = () => chatSaveKey(state.characters[state.this_chid]?.avatar, state.characters[state.this_chid]?.chat);

export function getCurrentChatGenerationTarget() {
    const character = state.characters[state.this_chid];
    if (!character?.avatar || !character.chat || state.selected_group) return null;
    const key = currentChatSaveKey();
    const record = chatVersions.get(key);
    if (!record || record.session !== chatSessionVersion || record.chatReference !== state.chat
        || record.pending || record.conflicted || chatWriteQueues.has(key)) return null;
    return { avatar_url: character.avatar, file_name: character.chat, version: record.version ?? undefined };
}

export async function saveChat({ chatName, withMetadata, mesId, force = false, chatData = undefined, inheritMetadata = true } = {}) {
    if (chatClearInProgress) return false;
    if (arguments.length > 0 && typeof arguments[0] !== 'object') {
        console.trace('saveChat called with positional arguments. Please use an object instead.');
        [chatName, withMetadata, mesId, force] = arguments;
    }

    // A cleared or failed load has no reliable metadata for an integrity-safe save.
    const current = state.characters[state.this_chid];
    const matchesCurrent = load => Boolean(load && current && load.avatar === current.avatar && load.chat === current.chat);
    if ((matchesCurrent(activeCharacterChatLoad) && !activeCharacterChatLoad.ready) || matchesCurrent(failedCharacterChatLoad)) {
        console.warn('Cannot save a chat that has not been loaded successfully.');
        return false;
    }

    const metadata = { ...(inheritMetadata ? state.chat_metadata : {}), ...withMetadata };
    const fileName = chatName ?? state.characters[state.this_chid]?.chat;

    if (!fileName && state.name2 === state.neutralCharacterName) {
        // TODO: Do something for a temporary chat with no character.
        return;
    }

    if (!fileName) {
        console.warn('saveChat called without chat_name and no chat file found');
        return;
    }

    const character = state.characters[state.this_chid];
    const key = chatSaveKey(character.avatar, fileName);
    const explicitCreate = Boolean(chatName && chatName !== character.chat);
    const session = chatSessionVersion;
    const chatReference = state.chat;
    const currentName = character.chat;
    const isCurrent = () => session === chatSessionVersion && state.chat === chatReference
        && state.characters[state.this_chid]?.avatar === character.avatar
        && state.characters[state.this_chid]?.chat === currentName;
    let recovery = null;

    if (!explicitCreate) {
        try { recovery = shell().captureChatSaveRecovery?.(); } catch { /* Recovery failure is reported if the save conflicts. */ }
    }
    character.date_last_chat = Date.now();

    const trimmedChat = Array.isArray(chatData)
        ? chatData
        : (mesId !== undefined && mesId >= 0 && mesId < state.chat.length)
            ? state.chat.slice(0, Number(mesId) + 1)
            : state.chat.slice();

    /** @type {ChatHeader} */
    const chatHeader = {
        chat_metadata: metadata,
        user_name: 'unused',
        character_name: 'unused',
    };

    try {
        return await serializeChatWrite(key, async () => {
            if (!isCurrent()) return false;
            let record = chatVersions.get(key);
            if (!record && explicitCreate) {
                record = { version: null, pending: null, conflicted: false, session, chatReference };
                chatVersions.set(key, record);
            }
            const preserveConflict = async () => {
                record.recoveryFailed = true;
                try {
                    if (!shell().preserveChatSaveConflict || !recovery) throw new Error('Recovery storage is unavailable');
                    await shell().preserveChatSaveConflict({ avatar: character.avatar, chat: fileName }, recovery, isCurrent);
                    record.recoveryFailed = false;
                    toastr.error('This chat changed elsewhere. Local edits were saved in Chat History → Recovery drafts; restore them as a new chat or export them.', 'Chat save conflict', { timeOut: 0 });
                } catch (error) {
                    record.recoveryFailed = true;
                    console.error('Chat save conflict recovery failed', error);
                    toastr.error('Local edits could not be saved to a recovery draft. Keep this chat open and retry saving after storage is available.', 'Recovery storage error', { timeOut: 0 });
                }
            };
            const handleUnknownSaveOutcome = async () => {
                record.recoveryFailed = true;
                try {
                    const latest = isCurrent() ? shell().captureChatSaveRecovery?.() : recovery;
                    if (!latest || !shell().preserveChatSaveConflict) throw new Error('Recovery storage is unavailable');
                    await shell().preserveChatSaveConflict({ avatar: character.avatar, chat: fileName }, latest, isCurrent);
                    record.recoveryFailed = false;
                    toastr.error('The save result is unknown. Your current edits were saved in Chat History → Recovery drafts. Verify the draft there before refreshing.', 'Chat save outcome unknown', { timeOut: 0 });
                    return true;
                } catch (storageError) {
                    record.recoveryFailed = true;
                    console.error('Unknown chat save outcome recovery failed', storageError);
                    toastr.error('The save result is unknown and your recovery draft could not be saved. Do not refresh or leave this chat. Keep this page open; your edits remain here. Copy your work and retry after storage is available.', 'Recovery storage error', { timeOut: 0 });
                    return false;
                }
            };
            if (record?.conflicted && record.recoveryFailed && !explicitCreate && record.session === session && record.chatReference === chatReference) {
                await preserveConflict();
                return false;
            }
            if (!record || record.conflicted || record.session !== session || record.chatReference !== chatReference) {
                toastr.error('Chat version is unavailable or conflicted. Reload the chat before saving.', 'Chat could not be saved', { timeOut: 0 });
                return false;
            }
            if (record?.pending && record.recoveryFailed && !explicitCreate && !await handleUnknownSaveOutcome()) return false;
            const finishRequest = async request => {
                const result = await sendChatWrite(request);
                if (result.status === 409 || result.status === 428) {
                    record.pending = null;
                    record.conflicted = true;
                    if (!explicitCreate) {
                        await preserveConflict();
                    } else {
                        toastr.error('A chat with this name already exists. Choose another name.', 'Chat creation conflict', { timeOut: 0 });
                    }
                    return false;
                }
                if (!result.ok) {
                    if (result.status < 500) record.pending = null;
                    const data = await result.json().catch(() => ({}));
                    if (data?.error === 'integrity' && !force) {
                        const error = new Error('Chat integrity check failed');
                        error.integrity = true;
                        throw error;
                    }
                    const error = new Error(result.statusText || 'Chat save failed');
                    if (result.status >= 500) error.unknownChatWriteOutcome = true;
                    throw error;
                }
                const data = await result.json().catch(() => null);
                if (typeof data?.version !== 'string' || !data.version) {
                    const error = new Error('Chat save response is missing its version');
                    error.unknownChatWriteOutcome = true;
                    throw error;
                }
                record.version = data.version;
                record.pending = null;
                publishLocalWorkspaceEvent({
                    type: 'chat.updated',
                    avatar: character.avatar,
                    chat: fileName,
                    version: data.version,
                    action: 'save',
                });
                return true;
            };
            const finish = async request => {
                try {
                    return await finishRequest(request);
                } catch (error) {
                    if (error.integrity) {
                        if (explicitCreate) {
                            toastr.error('The chat could not be saved. Keep this page open and copy your work before leaving.', 'Chat integrity error', { timeOut: 0 });
                            return false;
                        }
                        const checkpoint = async () => {
                            record.recoveryFailed = true;
                            try {
                                const latest = isCurrent() ? shell().captureChatSaveRecovery?.() : recovery;
                                if (!latest || !shell().preserveChatSaveConflict) throw new Error('Recovery storage is unavailable');
                                await shell().preserveChatSaveConflict({ avatar: character.avatar, chat: fileName }, latest, isCurrent);
                                record.recoveryFailed = false;
                                return true;
                            } catch (storageError) {
                                console.error('Chat integrity recovery failed', storageError);
                                toastr.error('Your recovery draft could not be saved. Do not refresh or leave this chat. Keep this page open, copy your work, and retry after storage is available.', 'Recovery storage error', { timeOut: 0 });
                                return false;
                            }
                        };
                        if (!await checkpoint()) return false;
                        const answer = await Popup.show.input(
                            t`ERROR: Chat integrity check failed while saving the file.`,
                            t`<p>Your current edits were saved in Chat History → Recovery drafts. After you click OK, the page will reload.</p><p>To confirm an overwrite (and potentially <b>LOSE YOUR DATA</b>), enter <code>OVERWRITE</code> (in all caps) in the box below before clicking OK.</p>`,
                            '', { okButton: 'OK', cancelButton: false },
                        );
                        if (answer !== 'OVERWRITE') {
                            if (await checkpoint()) window.location.reload();
                            return false;
                        }
                        if (!isCurrent()) return false;
                        error.overwriteIntegrity = true;
                        throw error;
                    }
                    if (error.unknownChatWriteOutcome && !explicitCreate) {
                        await handleUnknownSaveOutcome();
                        return false;
                    }
                    throw error;
                }
            };
            if (record.pending) {
                if (!await finish(record.pending)) return false;
                if (!isCurrent() || chatVersions.get(key) !== record) return false;
            }
            if (explicitCreate && record.version) {
                toastr.error('A chat with this name already exists. Choose another name.', 'Chat creation conflict');
                return false;
            }
            const saveChatRequest = await compressRequest({
                method: 'POST',
                cache: 'no-cache',
                headers: getRequestHeaders(),
                body: JSON.stringify({
                    ch_name: character.name,
                    file_name: fileName,
                    chat: [chatHeader, ...trimmedChat],
                    avatar_url: character.avatar,
                    force: force,
                    ...(record.version ? { version: record.version } : { create: true }),
                    operationId: crypto.randomUUID(),
                }),
            });
            if (!isCurrent() || chatVersions.get(key) !== record) return false;
            record.pending = saveChatRequest;
            return await finish(saveChatRequest);
        });
    } catch (error) {
        if (error.overwriteIntegrity) {
            if (!isCurrent()) return false;
            return await saveChat({ chatName, withMetadata, mesId, force: true, chatData, inheritMetadata });
        }
        console.error(error);
        toastr.error('Chat could not be saved. Keep this page open and copy your work before leaving.', 'Chat could not be saved', { timeOut: 0 });
        return false;
    }
}

export async function selectChatGreeting({ index, characterId, chatId }) {
    if (
        String(state.this_chid) !== String(characterId)
        || getCurrentChatId() !== chatId
        || state.is_send_press
        || state.generationPending
        || state.this_edit_mes_id !== undefined
        || state.chat_metadata.tainted === true
    ) {
        return false;
    }
    const eligible = state.chat.length === 0
        ? state.chat_metadata.tainted !== true
        : canSwitchGreeting({
            characterId,
            chat: state.chat,
            metadata: state.chat_metadata,
            isGenerating: state.is_send_press,
            isChatSaving: state.isChatSaving,
            isEditing: state.this_edit_mes_id !== undefined,
        });
    if (!eligible || state.isChatSaving) return false;

    const character = state.characters[state.this_chid];
    const selected = buildGreetingOptions(character).find(option => option.index === index);
    if (!character || !selected) {
        return false;
    }

    const metadata = state.chat_metadata;
    const original = state.chat[0];
    const message = shell().getFirstMessage(selected.text);
    const nextChat = original
        ? replaceGreeting({ characterId, chat: state.chat, metadata, message }).chat
        : [message];
    const nextMetadata = { ...metadata, greeting: { index, text: selected.text } };

    cancelDebouncedChatSave();
    state.isChatSaving = true;
    try {
        const saved = await saveChat({ chatData: nextChat, withMetadata: nextMetadata });
        if (saved !== true || getCurrentChatId() !== chatId || String(state.this_chid) !== String(characterId)
            || state.chat_metadata !== metadata || state.chat[0] !== original || state.chat.length > 1
            || metadata.tainted || state.is_send_press) {
            return false;
        }

        state.chat.splice(0, state.chat.length, ...nextChat);
        state.chat_metadata = nextMetadata;
        state.reactMainChatProjectionCleared = false;
        state.isChatSaving = false;
        await publishChatEvent('CHARACTER_FIRST_MESSAGE_SELECTED', index);
        await publishChatEvent('MESSAGE_RECEIVED', 0, 'first_message');
        await mountReactMainChatMessageListPanel();
        await publishChatEvent('CHARACTER_MESSAGE_RENDERED', 0, 'first_message');
        return true;
    } finally {
        state.isChatSaving = false;
        await mountReactMainChatMessageListPanel();
    }
}


export async function getChat({ strictReload = false, reconciledChatVersion = undefined, signal = undefined } = {}) {
    const character = state.characters[state.this_chid];
    const load = { avatar: character?.avatar, chat: character?.chat, session: chatSessionVersion, chatReference: state.chat };
    activeCharacterChatLoad = load;
    const parentSignal = signal ?? getCurrentWorkspaceSessionScope().signal;
    const controller = new AbortController();
    if (activeChatLoadController) {
        const abortReason = typeof DOMException === 'function' ? new DOMException('Superseded chat load', 'AbortError') : new Error('Superseded chat load');
        activeChatLoadController.abort(abortReason);
    }
    activeChatLoadController = controller;
    const onParentAbort = () => controller.abort(parentSignal.reason);
    if (parentSignal?.aborted) {
        controller.abort(parentSignal.reason);
    } else if (parentSignal) {
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
    const isCurrent = () => {
        const current = state.characters[state.this_chid];
        return !controller.signal.aborted
            && activeCharacterChatLoad === load
            && current?.avatar === load.avatar
            && current?.chat === load.chat
            && chatSessionVersion === load.session
            && state.chat === load.chatReference;
    };
    try {
        if (!isCurrent()) return false;
        await unshallowCharacter(state.this_chid);
        if (!isCurrent()) return false;

        const key = chatSaveKey(load.avatar, load.chat);
        const hasUnresolvedWrite = () => {
            const record = chatVersions.get(key);
            return Boolean(record && record.session === load.session && record.chatReference === load.chatReference
                && (record.pending || record.conflicted));
        };
        if (chatWriteQueues.has(key)) await chatWriteQueues.get(key).catch(() => {});
        if (!isCurrent()) return false;
        if (hasUnresolvedWrite()) {
            toastr.error('This chat has an unresolved save. Preserve or retry your local edits before reloading.', 'Chat could not be reloaded');
            return false;
        }

        const response = await fetch('/api/chats/get', {
            method: 'POST',
            headers: getRequestHeaders(),
            cache: 'no-cache',
            signal: controller.signal,
            body: JSON.stringify({
                ch_name: state.characters[state.this_chid].name,
                file_name: state.characters[state.this_chid].chat,
                avatar_url: state.characters[state.this_chid].avatar,
            }),
        });

        if (!response.ok) {
            throw new Error('Chat could not be loaded');
        }

        const data = await response.json();
        if (!isCurrent()) return false;
        if (hasUnresolvedWrite() || chatWriteQueues.has(key)) {
            toastr.error('This chat has an unresolved save. Preserve or retry your local edits before reloading.', 'Chat could not be reloaded');
            return false;
        }
        const version = response.headers.get('X-Chat-Version');
        if (!version && (Array.isArray(data) || !data || typeof data !== 'object' || Object.keys(data).length)) {
            throw new Error('Chat response is missing its version');
        }
        const sameLoadedChat = loadedChatIdentity?.avatar === load.avatar && loadedChatIdentity?.chat === load.chat;
        const previousMessages = sameLoadedChat ? [...state.chat] : [];
        if (reconciledChatVersion !== undefined) persistMainChatMessageListScrollSnapshotBeforeClear(load.chat);
        chatVersions.set(chatSaveKey(load.avatar, load.chat), { version: version || null, pending: null, conflicted: false, session: load.session, chatReference: load.chatReference });
        if (Array.isArray(data) && data.length > 0) {
            /** @type {ChatHeader} */
            const chatHeader = data.shift();
            state.chat_metadata = chatHeader?.chat_metadata ?? {};
            const reconciled = reconcileReloadedMessages(previousMessages, data);
            state.chat.splice(0, state.chat.length, ...reconciled);
        } else {
            // An empty/corrupted chat file
            state.chat.splice(0, state.chat.length);
            state.chat_metadata = {};
        }
        loadedChatIdentity = { avatar: load.avatar, chat: load.chat };
        state.reactMainChatProjectionCleared = false;
        if (!state.chat_metadata.integrity) {
            state.chat_metadata.integrity = uuidv4();
        }
        load.ready = true;
        failedCharacterChatLoad = undefined;
        queueMainChatMessageListScrollRestore(state.characters[state.this_chid].chat);
        await getChatResult({ switchMenu: !strictReload, reconciledChatVersion });
        if (!isCurrent()) return false;
        publishChatEvent('CHAT_LOADED', { detail: { id: state.this_chid, character: state.characters[state.this_chid], reconciledChatVersion } });

        // Focus on the textarea if not already focused on a visible interactive
        // element — a button/control the user just activated (e.g. an opened
        // preview's close button) must not lose focus to this delayed refocus.
        const focusContext = getComposerSnapshot().contextKey;
        let focusContextChanged = false;
        const unsubscribeFocus = subscribeComposerState(() => {
            if (getComposerSnapshot().contextKey !== focusContext) focusContextChanged = true;
        });
        delay(debounce_timeout.short).then(() => {
            unsubscribeFocus();
            if (focusContextChanged) return;
            const activeElement = document.activeElement;
            if (activeElement?.matches('input, textarea, select, button, a, [contenteditable]')
                && (activeElement.offsetWidth || activeElement.offsetHeight || activeElement.getClientRects().length)) {
                return;
            }
            requestComposerFocus();
        });
        return true;
    } catch (error) {
        if (isWorkspaceAbortError(error) || controller.signal.aborted || !isCurrent()) return false;
        if (!load.ready) failedCharacterChatLoad = load;
        if (strictReload) throw error;
        console.log(error);
        toastr.error(t`The chat could not be reloaded. Retry before closing.`);
        return false;
    } finally {
        parentSignal?.removeEventListener?.('abort', onParentAbort);
        if (activeChatLoadController === controller) activeChatLoadController = null;
        if (activeCharacterChatLoad === load) activeCharacterChatLoad = undefined;
    }
}


export async function openCharacterChat(file_name, isCurrent = () => true) {
    return shell().openCharacterChat(file_name, isCurrent);
}

export async function openCharacterChatLegacy(file_name, isCurrent = () => true) {
    const scope = beginWorkspaceSessionScope({ kind: 'chat', chat: file_name });
    const stillCurrent = () => scope.isCurrent() && isCurrent();
    await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
    if (!stillCurrent()) return;
    const currentChatId = getCurrentChatId();
    const isReopeningCurrentChat = typeof currentChatId === 'string' && currentChatId === file_name;
    if (isReopeningCurrentChat) {
        deleteMainChatMessageListScrollSnapshot(file_name);
        state.mainChatVisibleStartIndices.delete(file_name);
    }

    if (await clearChat({ clearData: true, preserveMainChatScrollSnapshot: !isReopeningCurrentChat, isCurrent: stillCurrent }) === false || !stillCurrent()) return;
    state.characters[state.this_chid].chat = file_name;
    state.chat_metadata = {};
    if (await getChat({ signal: scope.signal }) === false || !stillCurrent()) return;
    const selectedChatInput = globalThis.document?.getElementById('selected_chat_pole');
    if (selectedChatInput) selectedChatInput.value = file_name ?? '';
    await createOrEditCharacter(new CustomEvent('newChat'));
}


/**
 * Fetches the metadata of all past chats related to a specific character based on its avatar URL.
 * The function sends a POST request to the server to retrieve all chats for the character. It then
 * processes the received data, sorts it by the file name, and returns the sorted data.
 *
 * @param {null|number} [characterId=null] - When set, the function will use this character id instead of this_chid.
 *
 * @returns {Promise<Array>} - An array containing metadata of all past chats of the character, sorted
 * in descending order by file name. Returns an empty array if the fetch request is unsuccessful or the
 * response is an object with an `error` property set to `true`.
 */
export async function getPastCharacterChats(characterId = null) {
    characterId = characterId ?? parseInt(state.this_chid);
    if (!state.characters[characterId]) return [];

    const response = await fetch('/api/characters/chats', {
        method: 'POST',
        body: JSON.stringify({ avatar_url: state.characters[characterId].avatar }),
        headers: getRequestHeaders(),
    });

    if (!response.ok) {
        return [];
    }

    const data = await response.json();
    if (typeof data === 'object' && data.error === true) {
        return [];
    }

    const chats = Object.values(data);
    return chats.sort((a, b) => a.file_name.localeCompare(b.file_name)).reverse();
}


export async function fetchChatHistory(searchQuery) {
    const response = await fetch('/api/chats/search', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ query: searchQuery, avatar_url: state.characters[state.this_chid].avatar }),
    });
    if (!response.ok) throw new Error('Search failed');
    return response.json();
}

export async function loadChatHistory(searchQuery) {
    const filteredData = await fetchChatHistory(searchQuery);
    filteredData.sort((a, b) => sortMoments(timestampToMoment(a.last_mes), timestampToMoment(b.last_mes)));
    return filteredData.map(chat => ({
        fileName: String(chat.file_name ?? ''),
        fileSize: String(chat.file_size ?? ''),
        messageCount: Number(chat.message_count) || 0,
        preview: String(chat.preview_message ?? ''),
        dateLabel: timestampToMoment(chat.last_mes).format('lll'),
    }));
}

export async function displayChats(searchQuery, currentChat, displayName, avatarImg, highlightNames) {
    return shell().displayHistoryCompat(searchQuery, String(currentChat ?? ''), String(avatarImg ?? ''), Array.isArray(highlightNames) ? highlightNames : []);
}


export async function saveMetadata() {
    return await saveChatConditional();
}

export async function saveChatConditional(shouldSave = () => true) {
    const key = currentChatSaveKey();
    if (pendingDeleteSaves.has(key) || chatVersions.get(key)?.deleting) return false;
    try {
        await waitUntilCondition(() => !state.isChatSaving, state.DEFAULT_SAVE_EDIT_TIMEOUT, 100);
    } catch {
        console.warn('Timeout waiting for chat to save');
        return false;
    }

    try {
        if (key !== currentChatSaveKey() || pendingDeleteSaves.has(key) || chatVersions.get(key)?.deleting || !shouldSave()) return false;
        cancelDebouncedChatSave();

        state.isChatSaving = true;

        if (!shouldSave()) return false;
        const saved = await saveChat();
        if (saved !== true) return false;

        // Save token cache to IndexedDB storage
        saveTokenCache();
        return true;
    } catch (error) {
        console.error('Error saving chat', error);
        return false;
    } finally {
        state.isChatSaving = false;
    }
}

export async function renameChat(oldFileName, newName) {
    return await renameChatOperation(renameCharacterChat, state.this_chid, oldFileName, newName);
}

export async function deleteLastMessage() {
    const chat = state.chat;
    return getChatMessageCommands().deleteRange(chat.length - 1, 1, { taint: false });
}

export async function deleteMessage(id, askConfirmation = false) {
    return getChatMessageCommands().deleteMessage(id, askConfirmation);
}

export async function deleteMessagesFrom(index) {
    return getChatMessageCommands().deleteFrom(index);
}


/**
 * Renames a character chat.
 * @param {object} param Parameters for renaming chat
 * @param {string} [param.characterId] Character ID to rename chat for
 * @param {string} param.oldFileName Old name of the chat (no JSONL extension)
 * @param {string} param.newFileName New name for the chat (no JSONL extension)
 * @param {boolean} [param.loader=true] Whether to show loader during the operation
 */
export async function renameCharacterChat({ characterId, oldFileName, newFileName, loader: showLoader }) {
    const currentChatId = getCurrentChatId();
    const character = state.characters[characterId];
    const activeCharacter = state.characters[state.this_chid];
    const activeName = activeCharacter?.chat;
    const chatReference = state.chat;
    const session = chatSessionVersion;
    const isTargetCurrent = () => state.characters[state.this_chid] === character && character?.chat === oldFileName;
    const wasCurrent = isTargetCurrent();

    const body = {
        avatar_url: state.characters[characterId]?.avatar,
        original_file: `${oldFileName}.jsonl`,
        renamed_file: `${newFileName.trim()}.jsonl`,
    };

    if (body.original_file === body.renamed_file) {
        console.debug('Chat rename cancelled, old and new names are the same');
        return;
    }
    if (equalsIgnoreCaseAndAccents(body.original_file, body.renamed_file)) {
        toastr.warning(t`Name not accepted, as it is the same as before (ignoring case and accents).`, t`Rename Chat`);
        return;
    }

    const loaderHandle = showLoader ? state.loader.show({
        slug: 'chat-rename',
        title: t`Rename Chat`,
        message: t`Renaming chat…`,
        toastMode: state.loader.ToastMode.STATIC,
    }) : null;

    try {
        const rename = async version => sendChatWrite({
            method: 'POST', headers: getRequestHeaders(),
            body: JSON.stringify({ ...body, version, operationId: crypto.randomUUID() }),
        }, '/api/chats/rename');
        const response = wasCurrent
            ? await withCurrentChatDeleteVersion({ avatar: body.avatar_url, chat: oldFileName }, rename, { suspendConditionalSaves: false })
            : await serializeChatWrite(chatSaveKey(body.avatar_url, oldFileName), async () => {
                if (isTargetCurrent()) throw new Error('Chat became current before rename');
                const read = await fetch('/api/chats/get', {
                    method: 'POST', headers: getRequestHeaders(),
                    body: JSON.stringify({ avatar_url: body.avatar_url, file_name: oldFileName, ch_name: character?.name }),
                });
                const version = read.headers.get('X-Chat-Version');
                if (!read.ok || !version || isTargetCurrent()) throw new Error('Chat version unavailable for rename');
                const record = chatVersions.get(chatSaveKey(body.avatar_url, oldFileName));
                if (record) record.conflicted = true;
                return rename(version);
            });

        if (!response.ok) {
            throw new Error('Unsuccessful request.');
        }

        const data = await response.json();

        if (data.error || !data.version) {
            throw new Error('Server returned an error.');
        }

        if (state.characters[state.this_chid] !== activeCharacter || activeCharacter?.chat !== activeName
            || state.chat !== chatReference || chatSessionVersion !== session) {
            // The server may have renamed the file; do not modify or reload a
            // different chat after the request completes.
            return true;
        }

        if (data.sanitizedFileName) {
            newFileName = data.sanitizedFileName;
        }

        // Move the draft before the reload publishes CHAT_CHANGED for the new name.
        renameComposerDraftContext(oldFileName, newFileName, body.avatar_url);

        if (characterId !== undefined && String(characterId) === String(state.this_chid) && state.characters[characterId]?.chat === oldFileName) {
            state.characters[characterId].chat = newFileName;
            const selectedChatInput = globalThis.document?.getElementById('selected_chat_pole');
            if (selectedChatInput) selectedChatInput.value = state.characters[characterId].chat ?? '';
            await createOrEditCharacter();
        }

        if (currentChatId) {
            await reloadCurrentChat();
        }

        const eventData = { avatarId: body.avatar_url, oldFileName: body.original_file, newFileName: body.renamed_file };
        await publishChatEvent('CHAT_RENAMED', eventData);
        return true;
    } catch {
        toastr.error(t`Chat was not renamed. Check the name and connection, then try again.`);
        return false;
    } finally {
        await loaderHandle?.hide();
    }
}


export async function closeCurrentChatForDelete() {
    return await runDeleteCharacterClosePreflight({
        isGenerationInProgress: () => state.is_send_press !== false,
        onGenerationBlocked: () => {
            toastr.info(t`Please stop the message generation first.`);
        },
        waitForPendingChatSave: async () => {
            await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
        },
        clearCurrentChat: async () => {
            await clearChat({ clearData: true });
        },
        resetSelectionState: () => {
            setCharacterId(undefined);
            setCharacterName('');
            setActiveCharacter(null);
            state.this_edit_mes_id = undefined;
            state.chat_metadata = {};
            state.selected_button = 'characters';
        },
        selectCharactersView: () => {
            const selectedCharacterButton = globalThis.document?.getElementById('rm_button_selected_ch');
            for (const child of selectedCharacterButton?.children ?? []) {
                if (child.tagName === 'H2') child.textContent = '';
            }
            select_rm_characters();
        },
        emitChatChanged: async () => {
            await publishChatEvent('CHAT_CHANGED', getCurrentChatId());
        },
    });
}

export async function createDetachedCharacterChat() {
    const character = state.characters[state.this_chid];
    if (!character?.avatar || state.menu_type === 'create' || state.is_send_press) return null;
    const chatId = `${character.name} - ${humanizedDateTime()}`;
    if (chatId === character.chat) return null;
    const saved = await saveChat({ chatName: chatId, chatData: [], inheritMetadata: false });
    return saved === true ? { characterAvatar: character.avatar, chatId } : null;
}

export async function doNewChat({ deleteCurrentChat = false } = {}) {
    // Make a new chat for the selected character.
    if (state.this_chid === undefined || state.menu_type == 'create') {
        return;
    }

    await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
    await clearChat({ clearData: true });

    const chatFileForDelete = shell().getCurrentChatDetails()?.sessionName;

    // Make it easier to find in backups.
    if (deleteCurrentChat) {
        await saveChatConditional();
    }

    state.chat_metadata = {};
    const character = state.characters[state.this_chid];
    character.chat = `${state.name2} - ${humanizedDateTime()}`;

    const chatField = globalThis.document?.getElementById('selected_chat_pole');
    if (chatField) chatField.value = character.chat;
    await getChat();
    await createOrEditCharacter(new globalThis.CustomEvent('newChat'));
    if (deleteCurrentChat) await shell().deleteCurrentChatWithRecovery(`${chatFileForDelete}.jsonl`);

    // A new chat has multiple authored greetings: expose the choice immediately
    // instead of requiring the user to discover the small header selector. A
    // greeting selection can update the chat while this frame is pending, so
    // check the metadata both before and after waiting. A user interaction
    // with the newly rendered picker should not be interrupted by auto-open.
    if (!state.chat_metadata.greeting) {
        await new Promise(resolve => globalThis.requestAnimationFrame(resolve));
        const trigger = globalThis.document?.querySelector('[data-greeting-picker-trigger]');
        const picker = trigger?.closest('[data-testid="main-chat-greeting-picker"]');
        if (!state.chat_metadata.greeting && picker?.dataset.userInteracted !== 'true') {
            trigger?.click();
        }
    }
}

/**
 * Closes the current chat, clearing all associated data and resetting the UI.
 * If a message generation is in progress, it prompts the user to stop it first.
 * @returns {Promise<boolean>} True if the chat was successfully closed, false otherwise.
 */
export async function closeCurrentChat() {
    if (state.is_send_press == false) {
        await waitUntilCondition(() => !state.isChatSaving, debounce_timeout.extended, 10);
        await clearChat({ clearData: true });
        setCharacterId(undefined);
        setCharacterName('');
        setActiveCharacter(null);
        shell().syncWorkspaceSessionFromRuntime({ replace: false });
        state.this_edit_mes_id = undefined;
        state.chat_metadata = {};
        state.selected_button = 'characters';
        const selectedCharacterButton = globalThis.document?.getElementById('rm_button_selected_ch');
        for (const heading of selectedCharacterButton?.children ?? []) {
            if (heading.tagName !== 'H2') continue;
            heading.textContent = '';
        }
        select_rm_characters();
        await publishChatEvent('CHAT_CHANGED', getCurrentChatId());
        return true;
    }
    toastr.info(t`Please stop the message generation first.`);
    return false;
}

/**
 * Forces the update of the chat name for a remote character.
 * @param {string|number} characterId Character ID to update chat name for
 * @param {string} newName New name for the chat
 * @returns {Promise<void>}
 */
export async function updateRemoteChatName(characterId, newName) {
    const character = state.characters[characterId];
    if (!character) {
        console.warn(`Character not found for ID: ${characterId}`);
        return;
    }
    character.chat = newName;
    const mergeRequest = {
        avatar: character.avatar,
        chat: newName,
        expected_card_json: await getCharacterPatchVersion(character),
    };
    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(mergeRequest),
    });
    if (!mergeResponse.ok) {
        console.error('Failed to save extension field', mergeResponse.statusText);
    } else {
        character.canonical_card_version = (await mergeResponse.json()).canonical_card_version;
        acknowledgeLegacyCharacterWrite(mergeRequest.avatar, mergeRequest.expected_card_json, character.canonical_card_version, { chat: mergeRequest.chat });
    }
}

function sameReloadedMessageIdentity(previous, next) {
    return Boolean(previous)
        && typeof previous === 'object'
        && Boolean(next)
        && typeof next === 'object'
        && Boolean(previous.is_user) === Boolean(next.is_user)
        && Boolean(previous.is_system) === Boolean(next.is_system)
        && previous.name === next.name
        && previous.mes === next.mes
        && previous.send_date === next.send_date;
}

function serializedReloadedMessageEqual(previous, next) {
    try {
        return JSON.stringify(previous) === JSON.stringify(next);
    } catch {
        return false;
    }
}

/**
 * Reconcile reloaded chat rows against the previously mounted chat array so
 * unchanged historical rows retain their exact object reference (and WeakMap UID),
 * preventing React from unmounting/reloading historical DOM and HTML card iframes.
 * @param {object[]} previousMessages
 * @param {object[]} incomingMessages
 * @returns {object[]}
 */
export function reconcileReloadedMessages(previousMessages, incomingMessages) {
    const prior = Array.isArray(previousMessages) ? previousMessages : [];
    const nextList = Array.isArray(incomingMessages) ? incomingMessages : [];
    return nextList.map((entry, index) => {
        ensureMessageMediaIsArray(entry);
        const prev = prior[index];
        if (!prev || typeof prev !== 'object') {
            return entry;
        }
        if (serializedReloadedMessageEqual(prev, entry)) {
            return prev;
        }
        if (sameReloadedMessageIdentity(prev, entry)) {
            preserveMessageUid(prev, entry);
            return entry;
        }
        return entry;
    });
}

/**
 * Retry a failed initial chat load or flush a pending idempotent save after
 * network recovery when the active session is still open.
 */
export async function retryPendingChatOperations() {
    const character = state.characters[state.this_chid];
    if (
        failedCharacterChatLoad
        && character?.avatar === failedCharacterChatLoad.avatar
        && character?.chat === failedCharacterChatLoad.chat
        && !activeCharacterChatLoad
    ) {
        return await getChat();
    }
    if (!character?.avatar || !character.chat) return false;
    const key = currentChatSaveKey();
    const record = chatVersions.get(key);
    if (
        record?.pending
        && !record.conflicted
        && !chatWriteQueues.has(key)
        && record.session === chatSessionVersion
        && record.chatReference === state.chat
    ) {
        return await saveChatConditional();
    }
    return false;
}
