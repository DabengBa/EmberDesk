/**
 * Chat-owned publication/reload accessors.
 *
 * The shell supplies ports for canonical state and side effects; this owner
 * owns the single reload guard, the quiet user-message service, and the
 * guarded refresh used after an external write. It does not write storage
 * directly and does not touch the DOM.
 */
import { createChatSaveGuard, createReloadOperations } from './reload-ops.js';
import { createUserMessageService } from './user-message-service.js';

function createUserMessagePorts(ports, reloadPorts, reload) {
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
        getChatSaveTimeout: reloadPorts.getChatSaveTimeout,
        setChatSaveTimeout: reloadPorts.setChatSaveTimeout,
    };
}

function createReloadCoordinator({ reloadChat, cancelDebouncedMetadataSave, clearTimeout, refreshChat, ...reloadPorts }) {
    const reloadOperations = createReloadOperations({ ...reloadPorts, getChat: reloadChat });
    const chatSaveGuard = createChatSaveGuard({
        getChatSaveTimeout: reloadPorts.getChatSaveTimeout,
        setChatSaveTimeout: reloadPorts.setChatSaveTimeout,
        clearTimeout,
    });

    let reloadBusy = false;

    async function reloadCurrentChatUnsafe() {
        return reloadOperations.reloadCurrentChatUnsafe();
    }

    async function withGuard(work, busyValue) {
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

export function createChatPublicationAccessors(ports) {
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

    async function buildUserMessage(messageText, messageBias, { compact = false, name = getName1() } = {}) {
        return userMessageService.buildUserMessage(messageText, messageBias, { compact, name });
    }

    async function sendMessageAsUser(messageText, messageBias, insertAt = null, compact = false, name = getName1(), { signal } = {}) {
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
