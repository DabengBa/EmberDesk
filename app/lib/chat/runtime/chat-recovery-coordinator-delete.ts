import { eventSource, event_types } from '../../events.ts';
import toastr from '../../notifications.ts';

export interface RecoveryChatIdentity {
    avatar: string;
    chat: string;
}

export interface DeleteRecoveryChatDeps {
    getSelectedCharacter: () => { avatar: string; chat?: string } | undefined;
    getCurrentUserHandle: () => string;
    getChatSessionVersion: () => number;
    suspendCurrentChatSaveForDelete?: (identity: RecoveryChatIdentity) => ((restore?: boolean) => void) | undefined;
    conditionalHistoryDelete: {
        hasPending: (account: string, identity: RecoveryChatIdentity) => Promise<boolean>;
        confirm: (account: string, identity: RecoveryChatIdentity, operationId: any) => Promise<unknown>;
    };
    pendingChatRecovery: {
        isActive: (identity: RecoveryChatIdentity) => boolean;
        checkpoint: () => Promise<unknown>;
    };
    beginChatRecovery: (identity: RecoveryChatIdentity) => Promise<void>;
    deleteHistoryChatConditional: (identity: RecoveryChatIdentity, deferConfirmation?: boolean) => Promise<any>;
    replaceCurrentChat: (isCurrent: () => boolean) => Promise<unknown>;
}

export async function deleteRecoveryChat(
    chatfile: string,
    {
        getSelectedCharacter,
        getCurrentUserHandle,
        getChatSessionVersion,
        suspendCurrentChatSaveForDelete,
        conditionalHistoryDelete,
        pendingChatRecovery,
        beginChatRecovery,
        deleteHistoryChatConditional,
        replaceCurrentChat,
    }: DeleteRecoveryChatDeps,
): Promise<void> {
    const selected = getSelectedCharacter();
    if (!selected) throw new Error('No character is selected');
    const avatar = selected.avatar;
    const name = chatfile.replace('.jsonl', '');
    const current = name === selected.chat;
    const account = getCurrentUserHandle();
    const identity: RecoveryChatIdentity = { avatar, chat: name };
    const session = getChatSessionVersion();
    const isCurrent = (): boolean => account === getCurrentUserHandle()
        && getChatSessionVersion() === session
        && getSelectedCharacter()?.avatar === avatar
        && getSelectedCharacter()?.chat === name;
    const releaseSaveSuspension = current ? suspendCurrentChatSaveForDelete?.(identity) : undefined;
    try {
        // A persisted replay can belong to an earlier loaded session, even if the
        // same file name is now selected. Never clear that newer session on replay.
        const earlierSession = current && await conditionalHistoryDelete.hasPending(account, identity) && !pendingChatRecovery.isActive(identity);
        if (current) {
            if (!isCurrent()) {
                throw new Error('The selected chat changed before recovery could be saved');
            }
            await beginChatRecovery(identity);
            if (!isCurrent()) throw new Error('The selected chat changed before deletion');
        }
        const operationId = await deleteHistoryChatConditional(identity, current);
        {
            // choose another chat if current was deleted
            if (current && !earlierSession && isCurrent()) {
                await replaceCurrentChat(isCurrent);
            } else if (current && earlierSession) {
                await pendingChatRecovery.checkpoint();
                toastr.warning('The earlier deletion was confirmed. The current session was kept; switch chats or reload to refresh it. A recovery copy is available.', 'Chat deletion', { timeOut: 0 });
            }
            if (current) {
                if (account !== getCurrentUserHandle()) throw new Error('Account changed');
                await conditionalHistoryDelete.confirm(account, identity, operationId);
                window.dispatchEvent(new Event('emberdesk:recovery-drafts-changed'));
            }
            await eventSource.emit(event_types.CHAT_DELETED, name);
        }
    } finally {
        releaseSaveSuspension?.(false);
    }
}
