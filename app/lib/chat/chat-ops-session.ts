import toastr from '../notifications.ts';
import { workspaceDiagnostics } from '../workspace-diagnostics.ts';
import { debounce_timeout } from '../constants.ts';
import { getRequestHeaders, shell, state, publishChatEvent, cancelDebouncedChatSave, cancelDebouncedMetadataSave, closeMessageEditor, delay, getChatResult, mountReactMainChatMessageListPanel, persistMainChatMessageListScrollSnapshotBeforeClear, queueMainChatMessageListScrollRestore, t, unshallowCharacter, uuidv4 } from './chat-ops-shell.ts';
import { getComposerSnapshot, requestComposerFocus, subscribeComposerState } from '../../stores/composer-store.ts';
import { getWorkspaceBulkDeleteController } from '../dialogue-service.ts';
import { getCurrentWorkspaceSessionScope, isWorkspaceAbortError } from '../workspace-session-scope.ts';
import { reconcileReloadedMessages } from './chat-reloaded-messages.ts';

export interface CharacterChatLoadRecord {
    avatar: string | undefined;
    chat: string | undefined;
    session: number;
    chatReference: Array<Record<string, any>>;
    ready?: boolean;
}

export interface ChatVersionRecord {
    version: string | null;
    pending: RequestInit | null;
    conflicted: boolean;
    session: number;
    chatReference: Array<Record<string, any>>;
    recoveryFailed?: boolean;
    deleting?: boolean;
}

export interface ChatTransitionSnapshot {
    session: number;
    chat: Array<Record<string, any>>;
    avatar: string | undefined;
    name: string | undefined;
    recovery: unknown;
}

export let activeCharacterChatLoad: CharacterChatLoadRecord | undefined;

let activeChatLoadController: AbortController | null = null;

export let failedCharacterChatLoad: CharacterChatLoadRecord | undefined;

let loadedChatIdentity: { avatar: string | undefined; chat: string | undefined } | null = null;

export let chatSessionVersion = 0;

export const getChatSessionVersion = (): number => chatSessionVersion;

export const chatVersions = new Map<string, ChatVersionRecord>();

export const chatWriteQueues = new Map<string, Promise<unknown>>();

export const pendingDeleteSaves = new Map<string, number>();

export let chatClearInProgress = false;

export function shouldPreserveCharacterChatTarget(avatar: string | undefined, chat: string | undefined): boolean {
    return [activeCharacterChatLoad, failedCharacterChatLoad].some(load => load && load.avatar === avatar && load.chat === chat);
}

/**
 * Visually removes all chat message elements.
 */
function beginChatTransition(): void {
    if (chatClearInProgress || chatWriteQueues.has(currentChatSaveKey())) {
        toastr.info('Wait for the current chat save to finish before switching.', 'Chat is still saving');
        throw new Error('Current chat write has not finished');
    }
    chatClearInProgress = true;
}

async function checkpointChatTransition(): Promise<void> {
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

export async function prepareChatTransition(previous?: ChatTransitionSnapshot): Promise<ChatTransitionSnapshot> {
    beginChatTransition();
    try {
        const capture = (): ChatTransitionSnapshot => {
            const character = state.characters[state.this_chid];
            return {
                session: chatSessionVersion,
                chat: state.chat,
                avatar: character?.avatar,
                name: character?.chat,
                recovery: character ? shell().captureChatSaveRecovery() : null,
            };
        };
        const check = (current: ChatTransitionSnapshot): void => {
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

export async function clearChat({
    clearData = false,
    preserveMainChatScrollSnapshot = true,
    isCurrent = () => true,
}: {
    clearData?: boolean;
    preserveMainChatScrollSnapshot?: boolean;
    isCurrent?: () => boolean;
} = {}): Promise<boolean | undefined> {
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

        if (typeof document !== 'undefined' && document) {
            document.querySelectorAll('.zoomed_avatar[forChar]').forEach(avatar => avatar.remove());
        }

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

export const chatSaveKey = (avatar: string | undefined, name: string | undefined): string => JSON.stringify([avatar, name]);

export const currentChatSaveKey = (): string => chatSaveKey(state.characters[state.this_chid]?.avatar, state.characters[state.this_chid]?.chat);

export function getCurrentChatGenerationTarget(): { avatar_url: string; file_name: string; version: string | undefined } | null {
    const character = state.characters[state.this_chid];
    if (!character?.avatar || !character.chat || state.selected_group) return null;
    const key = currentChatSaveKey();
    const record = chatVersions.get(key);
    if (!record || record.session !== chatSessionVersion || record.chatReference !== state.chat
        || record.pending || record.conflicted || chatWriteQueues.has(key)) return null;
    return { avatar_url: character.avatar, file_name: character.chat, version: record.version ?? undefined };
}

export async function getChat({
    strictReload = false,
    reconciledChatVersion = undefined,
    signal = undefined,
}: {
    strictReload?: boolean;
    reconciledChatVersion?: number | null;
    signal?: AbortSignal;
} = {}): Promise<boolean> {
    const character = state.characters[state.this_chid];
    const load: CharacterChatLoadRecord = { avatar: character?.avatar, chat: character?.chat, session: chatSessionVersion, chatReference: state.chat };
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
    const isCurrent = (): boolean => {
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

        const result = await readChatSnapshot({ load, controller, isCurrent });
        if (!result || !isCurrent()) return false;
        const { data, version } = result;
        const sameLoadedChat = loadedChatIdentity?.avatar === load.avatar && loadedChatIdentity?.chat === load.chat;
        const previousMessages = sameLoadedChat ? [...state.chat] : [];
        if (reconciledChatVersion !== undefined) persistMainChatMessageListScrollSnapshotBeforeClear(load.chat);
        chatVersions.set(chatSaveKey(load.avatar, load.chat), { version: version || null, pending: null, conflicted: false, session: load.session, chatReference: load.chatReference });
        if (Array.isArray(data) && data.length > 0) {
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

        scheduleLoadedChatFocus();
        return true;
    } catch (error) {
        if (isWorkspaceAbortError(error) || controller.signal.aborted || !isCurrent()) return false;
        if (!load.ready) failedCharacterChatLoad = load;
        if (strictReload) throw error;
        workspaceDiagnostics.operationFailed('Reload chat', error);
        toastr.error(t`The chat could not be reloaded. Retry before closing.`);
        return false;
    } finally {
        parentSignal?.removeEventListener?.('abort', onParentAbort);
        if (activeChatLoadController === controller) activeChatLoadController = null;
        if (activeCharacterChatLoad === load) activeCharacterChatLoad = undefined;
    }
}

async function readChatSnapshot({
    load,
    controller,
    isCurrent,
}: {
    load: CharacterChatLoadRecord;
    controller: AbortController;
    isCurrent: () => boolean;
}): Promise<{ data: any; version: string | null } | false> {
    const key = chatSaveKey(load.avatar, load.chat);
    const hasUnresolvedWrite = (): boolean => {
        const record = chatVersions.get(key);
        return Boolean(record && record.session === load.session && record.chatReference === load.chatReference
            && (record.pending || record.conflicted));
    };
    const pendingWrite = chatWriteQueues.get(key);
    if (pendingWrite) await pendingWrite.catch(() => {});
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
    return { data, version };
}

function scheduleLoadedChatFocus(): void {
    const focusContext = getComposerSnapshot().contextKey;
    let focusContextChanged = false;
    const unsubscribeFocus = subscribeComposerState(() => {
        if (getComposerSnapshot().contextKey !== focusContext) focusContextChanged = true;
    });
    delay(debounce_timeout.short).then(() => {
        unsubscribeFocus();
        if (focusContextChanged) return;
        const activeElement = typeof document !== 'undefined' && document ? (document.activeElement as HTMLElement | null) : null;
        if (activeElement?.matches('input, textarea, select, button, a, [contenteditable]')
            && (activeElement.offsetWidth || activeElement.offsetHeight || activeElement.getClientRects().length)) {
            return;
        }
        requestComposerFocus();
    });
}
