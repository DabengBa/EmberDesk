import toastr from '../../notifications.ts';
import { getCurrentUserHandle } from '../../user.ts';
import { deleteRecoveryChat, type RecoveryChatIdentity } from './chat-recovery-coordinator-delete.ts';
import { initializeChatRecoveryStorage } from './chat-recovery-coordinator-storage.ts';

export interface WorkspaceChatRecoveryPorts {
    snapshot: () => any;
    getSelectedCharacter: () => { avatar: string; chat?: string } | undefined;
    getChatSessionVersion: () => number;
    shouldPreserveCharacterChatTarget: (avatar: string, chat: string) => boolean;
    withCurrentChatDeleteVersion: (identity: RecoveryChatIdentity, remove: (version: any) => Promise<any>) => Promise<any>;
    suspendCurrentChatSaveForDelete?: (identity: RecoveryChatIdentity) => ((restore?: boolean) => void) | undefined;
    leaveTemporary: () => void;
    replaceCurrentChat: (isCurrent: () => boolean) => Promise<unknown>;
}

export interface CapturedChatSaveRecovery {
    account: string;
    snapshot: any;
}

type RecoveryStorageBundle = ReturnType<typeof initializeChatRecoveryStorage>;

export type WorkspaceChatRecoveryCoordinator = ReturnType<typeof createChatRecoveryCoordinator>;

let workspaceRecoveryCoordinator: WorkspaceChatRecoveryCoordinator | undefined;

export function configureWorkspaceChatRecovery(ports: WorkspaceChatRecoveryPorts): WorkspaceChatRecoveryCoordinator {
    workspaceRecoveryCoordinator ??= createChatRecoveryCoordinator(ports);
    return workspaceRecoveryCoordinator;
}

export function installChatRecovery(): void {
    if (!workspaceRecoveryCoordinator) throw new Error('Workspace chat recovery has not been configured');
    workspaceRecoveryCoordinator.initialize();
}

function createChatRecoveryCoordinator({
    snapshot,
    getSelectedCharacter,
    getChatSessionVersion,
    shouldPreserveCharacterChatTarget,
    withCurrentChatDeleteVersion,
    suspendCurrentChatSaveForDelete,
    leaveTemporary,
    replaceCurrentChat,
}: WorkspaceChatRecoveryPorts) {
    let chatRecoveryDrafts: RecoveryStorageBundle['chatRecoveryDrafts'] | undefined;
    let pendingChatRecovery: RecoveryStorageBundle['pendingChatRecovery'] | undefined;
    let conditionalHistoryDelete: RecoveryStorageBundle['conditionalHistoryDelete'] | undefined;

    function captureChatSaveRecovery(): CapturedChatSaveRecovery {
        return {
            account: getCurrentUserHandle(),
            snapshot: structuredClone(snapshot()),
        };
    }

    async function preserveChatSaveConflict(
        identity: RecoveryChatIdentity,
        captured: CapturedChatSaveRecovery | null | undefined,
        isCurrent: () => boolean,
    ): Promise<void> {
        if (!chatRecoveryDrafts || !pendingChatRecovery || !captured?.account) throw new Error('Recovery storage is unavailable');
        if (isCurrent() && captured.account === getCurrentUserHandle()) {
            await pendingChatRecovery.begin(identity);
            await pendingChatRecovery.checkpoint();
        } else {
            await chatRecoveryDrafts.create(captured.account, identity, captured.snapshot);
            window.dispatchEvent(new Event('emberdesk:recovery-drafts-changed'));
        }
    }

    function isLiveHistoryTarget(identity: RecoveryChatIdentity): boolean {
        const current = getSelectedCharacter();
        return (current?.avatar === identity.avatar && current?.chat === identity.chat)
            || shouldPreserveCharacterChatTarget(identity.avatar, identity.chat);
    }

    function initialize(): void {
        if (pendingChatRecovery) return;
        ({ chatRecoveryDrafts, pendingChatRecovery, conditionalHistoryDelete } = initializeChatRecoveryStorage({ snapshot, isLiveHistoryTarget }));
    }

    async function deleteHistoryChatConditional(identity: RecoveryChatIdentity, deferConfirmation = false): Promise<any> {
        if (!conditionalHistoryDelete) {
            throw new Error('Recovery storage is unavailable');
        }
        try {
            const account = getCurrentUserHandle();
            return await conditionalHistoryDelete(
                account,
                identity,
                isLiveHistoryTarget(identity) ? (remove: (version: any) => Promise<any>) => withCurrentChatDeleteVersion(identity, remove) : undefined,
                deferConfirmation,
            );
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

    async function beforeClearRecovery(): Promise<void> {
        try {
            await pendingChatRecovery?.beforeClear();
        } catch (error) {
            toastr.error('The recovery draft could not be saved. The current chat has not been cleared.', 'Recovery storage error', { timeOut: 0 });
            throw error;
        }
        leaveTemporary();
    }

    async function beginChatRecovery(identity: RecoveryChatIdentity): Promise<void> {
        if (!pendingChatRecovery) {
            throw new Error('Recovery storage is unavailable');
        }
        try {
            await pendingChatRecovery.begin(identity);
        } catch (error) {
            toastr.error('The recovery draft could not be saved. The chat was not deleted.', 'Recovery storage error', { timeOut: 0 });
            throw error;
        }
    }

    async function delChat(chatfile: string): Promise<void> {
        if (!conditionalHistoryDelete || !pendingChatRecovery) {
            throw new Error('Recovery storage is unavailable');
        }
        return deleteRecoveryChat(chatfile, {
            getSelectedCharacter,
            getCurrentUserHandle,
            getChatSessionVersion,
            suspendCurrentChatSaveForDelete,
            conditionalHistoryDelete,
            pendingChatRecovery,
            beginChatRecovery,
            deleteHistoryChatConditional,
            replaceCurrentChat,
        });
    }

    return {
        captureChatSaveRecovery,
        preserveChatSaveConflict,
        initialize,
        beforeClearRecovery,
        beginChatRecovery,
        deleteHistoryChatConditional,
        delChat,
        get drafts() { return chatRecoveryDrafts; },
        get conditionalDelete() { return conditionalHistoryDelete; },
    };
}
