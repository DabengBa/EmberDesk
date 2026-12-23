/**
 * Chat-owned publication/reload accessors.
 *
 * The shell supplies ports for canonical state and side effects; this owner
 * owns the single reload guard, the quiet user-message service, and the
 * guarded refresh used after an external write. It does not write storage
 * directly and does not touch the DOM.
 */
import { createChatSaveGuard, createReloadOperations, type ChatSaveGuardPorts, type ReloadOperationsPorts } from './reload-ops.ts';
import { createUserMessageService, type UserMessageServiceDeps } from './user-message-service.ts';

export interface ChatPublicationAccessorsPorts
    extends Omit<ReloadOperationsPorts, 'getChat'>,
        Omit<UserMessageServiceDeps, 'reload'>,
        ChatSaveGuardPorts {
    getName1?: () => string | undefined;
    reloadChat: () => Promise<unknown>;
    cancelDebouncedMetadataSave: () => void;
    refreshChat: () => Promise<unknown>;
}

function createUserMessagePorts(
    ports: ChatPublicationAccessorsPorts,
    _reloadPorts: ChatSaveGuardPorts,
    reload: () => Promise<unknown>,
): UserMessageServiceDeps {
    const {
        getChat,
        getComposerSnapshot,
        regexUserInput,
        timestamp,
        substitute,
        uuid,
        removeMacros,
        populateAttachment,
        taint,
        save,
        emitSent,
        emitRendered,
        addMessage,
    } = ports;
    return {
        getChat, getComposerSnapshot, regexUserInput, timestamp, substitute, uuid,
        removeMacros, populateAttachment, taint, save, emitSent, emitRendered,
        addMessage, reload,
    };
}

function createReloadCoordinator({
    reloadChat,
    cancelDebouncedMetadataSave,
    clearTimeout,
    refreshChat,
    ...reloadPorts
}: ChatPublicationAccessorsPorts) {
    const reloadOperations = createReloadOperations({ ...reloadPorts, getChat: reloadChat });
    const chatSaveGuard = createChatSaveGuard({
        getChatSaveTimeout: reloadPorts.getChatSaveTimeout,
        setChatSaveTimeout: reloadPorts.setChatSaveTimeout,
        clearTimeout,
    });

    let reloadBusy = false;

    async function reloadCurrentChatUnsafe(): Promise<unknown> {
        return reloadOperations.reloadCurrentChatUnsafe();
    }

    async function withGuard<T>(work: () => Promise<T>, busyValue: T): Promise<T> {
        if (reloadBusy) return busyValue;
        reloadBusy = true;
        try {
            return await work();
        } finally {
            reloadBusy = false;
        }
    }

    return {
        reloadCurrentChatUnsafe,
        reloadCurrentChat: () => withGuard(reloadCurrentChatUnsafe, undefined),
        refreshAfterCharacterTextReplace: () => withGuard(async () => {
            try {
                chatSaveGuard.cancelDebouncedChatSave();
                cancelDebouncedMetadataSave();
                const result = await refreshChat();
                return result !== false;
            } catch {
                return false;
            }
        }, false),
        cancelDebouncedChatSave: chatSaveGuard.cancelDebouncedChatSave,
    };
}

export function createChatPublicationAccessors(ports: ChatPublicationAccessorsPorts) {
    const {
        getName1 = () => undefined,
        reloadChat,
        cancelDebouncedMetadataSave = () => {},
        refreshChat,
        clearTimeout,
        ...reloadPorts
    } = ports;

    const reloadCoordinator = createReloadCoordinator({
        reloadChat,
        cancelDebouncedMetadataSave,
        clearTimeout,
        refreshChat,
        ...reloadPorts,
    });

    const userMessageService = createUserMessageService({
        ...createUserMessagePorts(ports, reloadPorts, reloadCoordinator.reloadCurrentChat),
    });

    async function buildUserMessage(
        messageText: string,
        messageBias: string,
        { compact = false, name = getName1() }: { compact?: boolean; name?: string } = {},
    ) {
        return userMessageService.buildUserMessage(messageText, messageBias, { compact, name });
    }

    async function sendMessageAsUser(
        messageText: string,
        messageBias: string,
        insertAt: number | null = null,
        compact = false,
        name = getName1(),
        { signal }: { signal?: AbortSignal } = {},
    ) {
        return userMessageService.sendMessageAsUser(messageText, messageBias, insertAt, compact, name, { signal });
    }

    return {
        buildUserMessage,
        sendMessageAsUser,
        reloadCurrentChat: reloadCoordinator.reloadCurrentChat,
        reloadCurrentChatUnsafe: reloadCoordinator.reloadCurrentChatUnsafe,
        refreshAfterCharacterTextReplace: reloadCoordinator.refreshAfterCharacterTextReplace,
        cancelDebouncedChatSave: reloadCoordinator.cancelDebouncedChatSave,
    };
}
