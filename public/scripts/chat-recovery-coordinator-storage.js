import { localforage } from '/react/login/workspace/foundation.js';
import toastr from '/react/login/workspace/notifications.js';
import { getRequestHeaders } from '/react/login/workspace/foundation.js';
import { getCurrentUserHandle } from '/react/login/workspace/foundation.js';
import { createChatRecoveryDrafts, createPendingChatRecovery, createConditionalHistoryDelete, createIndexedDbDeleteAtomic } from '/react/login/workspace/chat.js';

export function initializeChatRecoveryStorage({ snapshot, isLiveHistoryTarget }) {
    const storage = localforage.createInstance({ name: 'EmberDesk_ChatRecovery' });
    const chatRecoveryDrafts = createChatRecoveryDrafts({ storage, newId: () => crypto.randomUUID(), now: () => Date.now() });
    const atomic = createIndexedDbDeleteAtomic('EmberDesk_ChatRecovery', 'keyvaluepairs', async () => {
        await storage.ready();
        if (storage.driver() !== localforage.INDEXEDDB) throw new Error('IndexedDB recovery storage is unavailable');
    });
    const conditionalHistoryDelete = createConditionalHistoryDelete({
        storage,
        atomic,
        newId: () => crypto.randomUUID(),
        readVersion: async identity => {
            // The live session's version must come from the owner of its save queue,
            // never from a fresh GET that could approve deleting unseen remote edits.
            if (isLiveHistoryTarget(identity)) throw new Error('The loaded chat version is not available to history deletion');
            const response = await fetch('/api/chats/get', {
                method: 'POST', headers: getRequestHeaders(), cache: 'no-cache',
                body: JSON.stringify({ avatar_url: identity.avatar, file_name: identity.chat }),
            });
            if (!response.ok) throw new Error(`Could not read chat version (${response.status})`);
            const version = response.headers.get('X-Chat-Version');
            if (!version) throw new Error('Chat version is unavailable');
            return version;
        },
        send: (request, context) => {
            const name = request.chatfile.replace(/\.jsonl$/, '');
            if (context.account !== getCurrentUserHandle()) throw new Error('Account changed');
            if (isLiveHistoryTarget({ avatar: request.avatar_url, chat: name }) && !context.replay && !context.versionLocked) throw new Error('The loaded chat version is not available to history deletion');
            return fetch('/api/chats/delete', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(request) });
        },
    });
    const changed = () => window.dispatchEvent(new Event('emberdesk:recovery-drafts-changed'));
    const pendingChatRecovery = createPendingChatRecovery({
        account: getCurrentUserHandle,
        snapshot,
        create: async (identity, snapshot, account) => {
            const draft = await chatRecoveryDrafts.create(account, identity, snapshot);
            changed();
            return draft.id;
        },
        update: async (id, snapshot, account) => {
            await chatRecoveryDrafts.update(account, id, snapshot);
            changed();
        },
    });
        // While a deletion is unresolved the user can keep editing the loaded
        // session. Persist those changes without waiting for a chat switch.
    let checkpointRunning = false;
    let checkpointWarning = false;
    setInterval(() => {
        if (checkpointRunning) return;
        checkpointRunning = true;
        void pendingChatRecovery.checkpointIfChanged().then(() => {
            checkpointWarning = false;
        }, error => {
            console.error('Recovery checkpoint failed', error);
            if (!checkpointWarning) {
                checkpointWarning = true;
                toastr.error('Recent edits could not be saved to the recovery draft. Keep this chat open and export your work after storage is available.', 'Recovery storage error', { timeOut: 0 });
            }
        }).finally(() => { checkpointRunning = false; });
    }, 1000);
    return { chatRecoveryDrafts, pendingChatRecovery, conditionalHistoryDelete };
}
