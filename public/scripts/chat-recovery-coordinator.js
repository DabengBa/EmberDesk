import toastr from '/react/login/workspace/notifications.js';
import { getCurrentUserHandle } from '/react/login/workspace/foundation.js';
import { deleteRecoveryChat } from './chat-recovery-coordinator-delete.js';
import { initializeChatRecoveryStorage } from './chat-recovery-coordinator-storage.js';

let workspaceRecoveryCoordinator;

export function configureWorkspaceChatRecovery(ports) {
    workspaceRecoveryCoordinator ??= createChatRecoveryCoordinator(ports);
    return workspaceRecoveryCoordinator;
}

export function installChatRecovery() {
    if (!workspaceRecoveryCoordinator) throw new Error('Workspace chat recovery has not been configured');
    workspaceRecoveryCoordinator.initialize();
}

function createChatRecoveryCoordinator({ snapshot, getSelectedCharacter, getChatSessionVersion, shouldPreserveCharacterChatTarget, withCurrentChatDeleteVersion, suspendCurrentChatSaveForDelete, leaveTemporary, replaceCurrentChat }) {
    let chatRecoveryDrafts;
    let pendingChatRecovery;
    let conditionalHistoryDelete;

    function captureChatSaveRecovery() {
        return {
            account: getCurrentUserHandle(),
            snapshot: structuredClone(snapshot()),
        };
    }

    async function preserveChatSaveConflict(identity, captured, isCurrent) {
        if (!chatRecoveryDrafts || !pendingChatRecovery || !captured?.account) throw new Error('Recovery storage is unavailable');
        if (isCurrent() && captured.account === getCurrentUserHandle()) {
            await pendingChatRecovery.begin(identity);
            await pendingChatRecovery.checkpoint();
        } else {
            await chatRecoveryDrafts.create(captured.account, identity, captured.snapshot);
            window.dispatchEvent(new Event('emberdesk:recovery-drafts-changed'));
        }
    }

    function isLiveHistoryTarget(identity) {
        const current = getSelectedCharacter();
        return (current?.avatar === identity.avatar && current?.chat === identity.chat)
            || shouldPreserveCharacterChatTarget(identity.avatar, identity.chat);
    }

    function initialize() {
        if (pendingChatRecovery) return;
        ({ chatRecoveryDrafts, pendingChatRecovery, conditionalHistoryDelete } = initializeChatRecoveryStorage({ snapshot, isLiveHistoryTarget }));
    }

    async function deleteHistoryChatConditional(identity, deferConfirmation = false) {
        try {
            const account = getCurrentUserHandle();
            return await conditionalHistoryDelete(account, identity, isLiveHistoryTarget(identity) ? remove => withCurrentChatDeleteVersion(identity, remove) : undefined, deferConfirmation);
        } catch (error) {
            if (error instanceof Error && error.message === 'Chat deletion failed (409)') {
                toastr.error('A newer version or conflicting operation prevented deletion. Open Chat History → Recovery drafts to restore your local messages as a new chat or export your draft. Retrying the same request will not overwrite the newer version.', 'Chat deletion conflict', { timeOut: 0 });
            } else {
                toastr.error('The chat was not confirmed deleted. Retry later; any saved recovery draft remains available to export.', 'Chat deletion could not be confirmed', { timeOut: 0 });
            }
            throw error;
        } finally {
            window.dispatchEvent(new Event('emberdesk:recovery-drafts-changed'));
        }
    }

    async function beforeClearRecovery() {
        try {
            await pendingChatRecovery?.beforeClear();
        } catch (error) {
            toastr.error('The recovery draft could not be saved. The current chat has not been cleared.', 'Recovery storage error', { timeOut: 0 });
            throw error;
        }
        leaveTemporary();
    }

    async function beginChatRecovery(identity) {
        try {
            await pendingChatRecovery.begin(identity);
        } catch (error) {
            toastr.error('The recovery draft could not be saved. The chat was not deleted.', 'Recovery storage error', { timeOut: 0 });
            throw error;
        }
    }

    async function delChat(chatfile) {
        return deleteRecoveryChat(chatfile, { getSelectedCharacter, getCurrentUserHandle, getChatSessionVersion, suspendCurrentChatSaveForDelete, conditionalHistoryDelete, pendingChatRecovery, beginChatRecovery, deleteHistoryChatConditional, replaceCurrentChat });
    }

    return {
        captureChatSaveRecovery, preserveChatSaveConflict, initialize, beforeClearRecovery, beginChatRecovery,
        deleteHistoryChatConditional, delChat,
        get drafts() { return chatRecoveryDrafts; },
        get conditionalDelete() { return conditionalHistoryDelete; },
    };
}
