import toastr from '../notifications.ts';
import { workspaceDiagnostics } from '../workspace-diagnostics.ts';
import * as requestContext from '../request-context.ts';
import { getRequestHeaders, shell, state, compressRequest, cancelDebouncedChatSave, t, waitUntilCondition, Popup } from './chat-ops-shell.ts';
import { publishLocalWorkspaceEvent, withWorkspaceTabHeader } from '../realtime/workspace-realtime.ts';
import { activeCharacterChatLoad, failedCharacterChatLoad, chatSessionVersion, chatVersions, chatWriteQueues, pendingDeleteSaves, chatClearInProgress, chatSaveKey, currentChatSaveKey, type CharacterChatLoadRecord, type ChatVersionRecord } from './chat-ops-session.ts';
import { saveChatConditional } from './chat-ops-history.ts';

interface ChatWriteError extends Error {
    unknownChatWriteOutcome?: boolean;
    integrity?: boolean;
    overwriteIntegrity?: boolean;
}

export interface SaveChatOptions {
    chatName?: string;
    withMetadata?: Record<string, any>;
    mesId?: number;
    force?: boolean;
    chatData?: Array<Record<string, any>>;
    inheritMetadata?: boolean;
}

export function suspendCurrentChatSaveForDelete(identity: { avatar?: string; chat?: string } | null | undefined): (resume?: boolean) => void {
    if (!identity?.avatar || !identity?.chat) return () => undefined;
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

export function hasUnresolvedChatWrite(): boolean {
    const character = state.characters[state.this_chid];
    if (!character?.avatar || !character?.chat) return false;
    const key = chatSaveKey(character.avatar, character.chat);
    const record = chatVersions.get(key);
    return Boolean(chatWriteQueues.has(key) || (record && (record.pending || record.conflicted)));
}

export async function serializeChatWrite<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = chatWriteQueues.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(work);
    chatWriteQueues.set(key, next);
    try { return await next; } finally {
        if (chatWriteQueues.get(key) === next) chatWriteQueues.delete(key);
    }
}

export async function sendChatWrite(request: RequestInit, url = '/api/chats/save'): Promise<Response> {
    const send = async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            const transport = requestContext.fetchWithCsrfRecovery ?? fetch;
            return await transport(url, {
                ...request,
                headers: withWorkspaceTabHeader((request?.headers ?? {}) as Record<string, string>),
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
            (error as ChatWriteError).unknownChatWriteOutcome = true;
            throw error;
        }
    }
}

/**
 * Run a current-chat deletion under the same queue as saves. `remove` must
 * reject unless the deletion has been confirmed; it is responsible for its
 * own durable operation ID and retry. No fresh GET is performed.
 */
export async function withCurrentChatDeleteVersion<T>(
    identity: { avatar: string; chat: string },
    remove: (version: string) => Promise<T>,
    { suspendConditionalSaves = true }: { suspendConditionalSaves?: boolean } = {},
): Promise<T> {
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

export function saveChatDebounced(shouldSave: () => boolean = () => true): void {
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

        await saveChatConditional(stillCurrent);
    }, state.DEFAULT_SAVE_EDIT_TIMEOUT);
}

export async function saveChat(optionsOrChatName: SaveChatOptions | string = {}, ...legacyArgs: any[]): Promise<boolean | undefined> {
    if (chatClearInProgress) return false;
    let options: SaveChatOptions;
    if (typeof optionsOrChatName !== 'object' || optionsOrChatName === null) {
        workspaceDiagnostics.positionalCall('saveChat');
        options = {
            chatName: optionsOrChatName as string | undefined,
            withMetadata: legacyArgs[0],
            mesId: legacyArgs[1],
            force: legacyArgs[2],
        };
    } else {
        options = optionsOrChatName;
    }
    const { chatName, withMetadata, mesId, force = false, chatData = undefined, inheritMetadata = true } = options;
    return await saveChatImpl({ chatName, withMetadata, mesId, force, chatData, inheritMetadata });
}

async function saveChatImpl({
    chatName,
    withMetadata,
    mesId,
    force = false,
    chatData,
    inheritMetadata = true,
}: SaveChatOptions): Promise<boolean | undefined> {
    // A cleared or failed load has no reliable metadata for an integrity-safe save.
    const current = state.characters[state.this_chid];
    const matchesCurrent = (load: CharacterChatLoadRecord | undefined): boolean => Boolean(load && current && load.avatar === current.avatar && load.chat === current.chat);
    if ((matchesCurrent(activeCharacterChatLoad) && !activeCharacterChatLoad?.ready) || matchesCurrent(failedCharacterChatLoad)) {
        console.warn('Cannot save a chat that has not been loaded successfully.');
        return false;
    }

    const metadata = { ...(inheritMetadata ? state.chat_metadata : {}), ...withMetadata };
    const fileName = chatName ?? state.characters[state.this_chid]?.chat;

    if (!fileName && state.name2 === state.neutralCharacterName) {
        // A temporary chat without a character has no durable save target.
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
    let recovery: unknown = null;

    if (!explicitCreate) {
        try { recovery = shell().captureChatSaveRecovery?.(); } catch { /* Recovery failure is reported if the save conflicts. */ }
    }
    character.date_last_chat = Date.now();

    const trimmedChat = Array.isArray(chatData)
        ? chatData
        : (mesId !== undefined && mesId >= 0 && mesId < state.chat.length)
            ? state.chat.slice(0, Number(mesId) + 1)
            : state.chat.slice();

    const chatHeader = {
        chat_metadata: metadata,
        user_name: 'unused',
        character_name: 'unused',
    };

    try {
        return await serializeChatWrite(key, () => writeChatSnapshot({
            key, isCurrent, session, chatReference, character, fileName, recovery, explicitCreate, force, chatHeader, trimmedChat,
        }));
    } catch (error) {
        if ((error as ChatWriteError)?.overwriteIntegrity) {
            if (!isCurrent()) return false;
            return await saveChat({ chatName, withMetadata, mesId, force: true, chatData, inheritMetadata });
        }
        console.error(error);
        toastr.error('Chat could not be saved. Keep this page open and copy your work before leaving.', 'Chat could not be saved', { timeOut: 0 });
        return false;
    }
}

interface SaveRecoveryContext {
    record: ChatVersionRecord;
    character: Record<string, any>;
    fileName: string;
    recovery: unknown;
    isCurrent: () => boolean;
    explicitCreate: boolean;
}

function createSaveRecovery({ record, character, fileName, recovery, isCurrent }: SaveRecoveryContext) {
    const preserveConflict = async (): Promise<void> => {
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
    const handleUnknownSaveOutcome = async (): Promise<boolean> => {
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
    return { preserveConflict, handleUnknownSaveOutcome };
}

async function handleChatIntegrityError(error: ChatWriteError, { explicitCreate, record, isCurrent, recovery, character, fileName }: SaveRecoveryContext): Promise<boolean> {
    if (explicitCreate) {
        toastr.error('The chat could not be saved. Keep this page open and copy your work before leaving.', 'Chat integrity error', { timeOut: 0 });
        return false;
    }
    const checkpoint = async (): Promise<boolean> => {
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

async function writeChatSnapshot({
    key,
    isCurrent,
    session,
    chatReference,
    character,
    fileName,
    recovery,
    explicitCreate,
    force,
    chatHeader,
    trimmedChat,
}: {
    key: string;
    isCurrent: () => boolean;
    session: number;
    chatReference: Array<Record<string, any>>;
    character: Record<string, any>;
    fileName: string;
    recovery: unknown;
    explicitCreate: boolean;
    force: boolean;
    chatHeader: Record<string, any>;
    trimmedChat: Array<Record<string, any>>;
}): Promise<boolean> {
    if (!isCurrent()) return false;
    let record = chatVersions.get(key);
    if (!record && explicitCreate) {
        record = { version: null, pending: null, conflicted: false, session, chatReference };
        chatVersions.set(key, record);
    }
    if (!record) {
        toastr.error('Chat version is unavailable or conflicted. Reload the chat before saving.', 'Chat could not be saved', { timeOut: 0 });
        return false;
    }
    const recoveryContext: SaveRecoveryContext = { record, character, fileName, recovery, isCurrent, explicitCreate };
    const { preserveConflict, handleUnknownSaveOutcome } = createSaveRecovery(recoveryContext);
    if (record.conflicted && record.recoveryFailed && !explicitCreate && record.session === session && record.chatReference === chatReference) {
        await preserveConflict();
        return false;
    }
    if (record.conflicted || record.session !== session || record.chatReference !== chatReference) {
        toastr.error('Chat version is unavailable or conflicted. Reload the chat before saving.', 'Chat could not be saved', { timeOut: 0 });
        return false;
    }
    if (record.pending && record.recoveryFailed && !explicitCreate && !await handleUnknownSaveOutcome()) return false;
    const finishRequest = async (request: RequestInit): Promise<boolean> => {
        const result = await sendChatWrite(request);
        return await finishChatSaveResponse({ result, explicitCreate, force, record, preserveConflict, character, fileName });
    };
    const finish = async (request: RequestInit): Promise<boolean> => {
        try {
            return await finishRequest(request);
        } catch (error) {
            const writeError = error as ChatWriteError;
            if (writeError?.integrity) {
                return await handleChatIntegrityError(writeError, recoveryContext);
            }
            if (writeError?.unknownChatWriteOutcome && !explicitCreate) {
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
    const saveChatRequest: RequestInit = await compressRequest({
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
}

async function finishChatSaveResponse({
    result,
    explicitCreate,
    force,
    record,
    preserveConflict,
    character,
    fileName,
}: {
    result: Response;
    explicitCreate: boolean;
    force: boolean;
    record: ChatVersionRecord;
    preserveConflict: () => Promise<void>;
    character: Record<string, any>;
    fileName: string;
}): Promise<boolean> {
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
            const error: ChatWriteError = new Error('Chat integrity check failed');
            error.integrity = true;
            throw error;
        }
        const error: ChatWriteError = new Error(result.statusText || 'Chat save failed');
        if (result.status >= 500) error.unknownChatWriteOutcome = true;
        throw error;
    }
    const data = await result.json().catch(() => null);
    if (typeof data?.version !== 'string' || !data.version) {
        const error: ChatWriteError = new Error('Chat save response is missing its version');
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
}
