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

export function createChatPublicationAccessors(ports) {
    const {
        getName1 = () => undefined,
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
        cancelDebouncedMetadataSave = () => {},
        refreshChat,
        clearTimeout,
        getChat,
        reloadChat,
        ...reloadPorts
    } = ports;

    const reloadOperations = createReloadOperations({ getChat: reloadChat, ...reloadPorts });
    const chatSaveGuard = createChatSaveGuard({
        getChatSaveTimeout: reloadPorts.getChatSaveTimeout,
        setChatSaveTimeout: reloadPorts.setChatSaveTimeout,
        clearTimeout,
    });

    let reloadBusy = false;

    async function reloadCurrentChatUnsafe() {
        return reloadOperations.reloadCurrentChatUnsafe();
    }

    async function reloadCurrentChat() {
        if (reloadBusy) return;
        reloadBusy = true;
        try {
            return await reloadCurrentChatUnsafe();
        } finally {
            reloadBusy = false;
        }
    }

    async function refreshAfterCharacterTextReplace() {
        if (reloadBusy) return false;
        reloadBusy = true;
        try {
            chatSaveGuard.cancelDebouncedChatSave();
            cancelDebouncedMetadataSave();
            const result = await refreshChat();
            return result !== false;
        } catch {
            return false;
        } finally {
            reloadBusy = false;
        }
    }

    const userMessageService = createUserMessageService({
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
        reload: reloadCurrentChat,
        addMessage,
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
        reloadCurrentChat,
        reloadCurrentChatUnsafe,
        refreshAfterCharacterTextReplace,
        cancelDebouncedChatSave: chatSaveGuard.cancelDebouncedChatSave,
    };
}
