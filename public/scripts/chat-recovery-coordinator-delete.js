import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import toastr from '/react/login/workspace/notifications.js';

export async function deleteRecoveryChat(chatfile, { getSelectedCharacter, getCurrentUserHandle, getChatSessionVersion, suspendCurrentChatSaveForDelete, conditionalHistoryDelete, pendingChatRecovery, beginChatRecovery, deleteHistoryChatConditional, replaceCurrentChat }) {
    const avatar = getSelectedCharacter().avatar;
    const name = chatfile.replace('.jsonl', '');
    const current = name === getSelectedCharacter().chat;
    const account = getCurrentUserHandle();
    const identity = { avatar, chat: name };
    const session = getChatSessionVersion();
    const isCurrent = () => account === getCurrentUserHandle() && getChatSessionVersion() === session
        && getSelectedCharacter()?.avatar === avatar && getSelectedCharacter()?.chat === name;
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
