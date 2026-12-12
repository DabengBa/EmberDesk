import { describe, expect, test } from '@jest/globals';
import { loadTsModule } from './helpers/load-ts-module.mjs';

test.each(['bridge', 'list', 'popup', 'stale'])('past chat failures notify only the active query: %s', async scenario => {
    const { createPastChatsPresenter } = await loadTsModule('app/lib/chat/history-ops.js');
    const errors = [];
    const presenter = createPastChatsPresenter({
        notifyError: message => errors.push(message),
        getCurrentChatDetails: () => ({}),
        getSelectChatListBridge() {
            if (scenario === 'bridge') throw new Error('missing bridge');
            return {
                setListState() {},
                controller: {
                    setSearchQuery() {},
                    displayChats: async () => false,
                    getSnapshot: () => ({ open: true, error: 'load failed', searchQuery: scenario === 'stale' ? 'new' : '' }),
                },
            };
        },
        debounce: fn => fn,
        refreshChatBackupsBrowser() {},
    });
    if (scenario === 'popup') await presenter.displayPastChats();
    else await presenter.displayHistoryCompat('');
    expect(errors).toEqual(scenario === 'stale' ? [] : ['Could not load chat data. Try reloading the page.']);
});

async function createRecoveryOps(overrides = {}) {
    const { createHistoryRecoveryOperations } = await loadTsModule('app/lib/chat/history-ops.js');
    const calls = [];
    let account = 'alice';
    let selected = { avatar: 'selected.png', chat: 'current' };
    const ops = createHistoryRecoveryOperations({
        getAccount: () => account,
        getSelectedIdentity: () => selected,
        getDrafts: () => ({
            list: async value => { calls.push(['drafts.list', value]); return [{ id: 'draft-1' }]; },
        }),
        getConditionalDelete: () => ({
            listPending: async value => { calls.push(['listPending', value]); return [{ avatar: 'old.png', chat: 'old' }]; },
        }),
        delChat: async value => { calls.push(['delChat', value]); },
        deleteHistoryChatConditional: async value => { calls.push(['deleteHistoryChatConditional', value]); },
        restoreDraft: async (draft, account, send) => {
            calls.push(['restore', draft.id, account]);
            await send({ create: true, file_name: `Recovered-${draft.id}`, messages: draft.messages });
            return 'restored';
        },
        fetch: async (...args) => { calls.push(['fetch', ...args]); return { ok: true }; },
        getRequestHeaders: () => ({ 'X-Test': '1' }),
        writeDraftDownload: (...args) => { calls.push(['writeDraftDownload', ...args]); },
        ...overrides,
    });
    return { ops, calls, setAccount: value => { account = value; }, setSelected: value => { selected = value; } };
}

describe('history recovery operations', () => {
    test('list and listPending reject an account change during storage awaits', async () => {
        let account = 'alice';
        const { ops } = await createRecoveryOps({
            getAccount: () => account,
            getDrafts: () => ({ list: async () => { account = 'bob'; return [{ id: 'secret' }]; } }),
            getConditionalDelete: () => ({ listPending: async () => [{ avatar: 'a', chat: 'c' }] }),
        });
        await expect(ops.list()).rejects.toThrow('Account changed');
        await expect(ops.listPendingDeletes()).resolves.toEqual([{ avatar: 'a', chat: 'c', account: 'bob' }]);
    });

    test('listPendingDeletes stamps the verified account and retryDelete honors conditional delete semantics', async () => {
        const { ops, calls, setAccount, setSelected } = await createRecoveryOps();
        expect(await ops.listPendingDeletes()).toEqual([{ avatar: 'old.png', chat: 'old', account: 'alice' }]);
        await ops.retryDelete({ avatar: 'old.png', chat: 'old', account: 'alice' });
        await ops.retryDelete({ avatar: 'selected.png', chat: 'current', account: 'alice' });
        expect(calls).toEqual([
            ['listPending', 'alice'],
            ['deleteHistoryChatConditional', { avatar: 'old.png', chat: 'old' }],
            ['delChat', 'current.jsonl'],
        ]);
        setSelected({ avatar: 'other.png', chat: 'current' });
        await ops.retryDelete({ avatar: 'selected.png', chat: 'current', account: 'alice' });
        expect(calls.at(-1)).toEqual(['deleteHistoryChatConditional', { avatar: 'selected.png', chat: 'current' }]);
        setAccount('bob');
        await expect(ops.retryDelete({ avatar: 'old.png', chat: 'old', account: 'alice' })).rejects.toThrow('Account changed');
        await expect(ops.retryDelete({ avatar: 'old.png', chat: 'old', account: 'bob' })).resolves.toBeUndefined();
    });

    test('retryDelete checks the account again after the awaited conditional delete', async () => {
        let account = 'alice';
        const { ops } = await createRecoveryOps({
            getAccount: () => account,
            deleteHistoryChatConditional: async () => { account = 'bob'; },
        });
        await expect(ops.retryDelete({ avatar: 'old.png', chat: 'old', account: 'alice' })).rejects.toThrow('Account changed');
    });

    test('restoreDraft and exportDraft use the existing transport and download boundary', async () => {
        const { ops, calls } = await createRecoveryOps();
        const draft = { id: 'draft-1', messages: ['kept'] };
        await expect(ops.restoreDraft(draft)).resolves.toBe('restored');
        expect(calls).toEqual([
            ['restore', 'draft-1', 'alice'],
            ['fetch', '/api/chats/save', { method: 'POST', headers: { 'X-Test': '1' }, body: JSON.stringify({ create: true, file_name: 'Recovered-draft-1', messages: ['kept'] }) }],
        ]);
        ops.exportDraft(draft);
        expect(calls.at(-1)).toEqual(['writeDraftDownload', 'chat-recovery-draft-1.json', JSON.stringify(draft, null, 2)]);
    });
});
