import { describe, expect, jest, test } from '@jest/globals';
import { getMessageUid, preserveMessageUid } from '../public/scripts/message-uid.js';
import { fetchWithCsrfRecovery, loadCsrfToken } from '../public/scripts/request-context.js';
import { createWorkspaceConnectivityController } from '../public/scripts/workspace-connectivity.js';

jest.unstable_mockModule('../public/scripts/notifications.js', () => ({ default: { error() {}, warning() {}, info() {}, clear() {} } }));
jest.unstable_mockModule('../public/scripts/events.js', () => ({ eventSource: { on() {}, emit: async () => {} }, event_types: {} }));
jest.unstable_mockModule('../public/scripts/character-lifecycle-service.js', () => ({ createOrEditCharacter: async () => {}, acknowledgeLegacyCharacterWrite: jest.fn() }));
jest.unstable_mockModule('../public/scripts/message-service.js', () => ({
    ensureMessageMediaIsArray(message) {
        if (message && typeof message === 'object') {
            message.extra ??= {};
            if (!Array.isArray(message.extra.media)) message.extra.media = [];
        }
    },
    scrollChatToBottom() {},
}));
jest.unstable_mockModule('../public/scripts/delete-character-preflight.js', () => ({ runDeleteCharacterClosePreflight: async () => {} }));
jest.unstable_mockModule('../public/scripts/chat-ops-shell-context.js', () => ({ requireChatOpsShellContext: () => ({ state: {} }) }));
jest.unstable_mockModule('../public/scripts/main-chat-greetings.js', () => ({ buildGreetingOptions: () => [], canSwitchGreeting: () => false, replaceGreeting: x => x }));
jest.unstable_mockModule('../public/scripts/main-chat-composer-service.js', () => ({
    getComposerSnapshot: () => ({}),
    renameComposerDraftContext() {},
    requestComposerFocus() {},
    subscribeComposerState: () => () => {},
}));
jest.unstable_mockModule('../public/scripts/workspace-interaction-commands.js', () => ({ runDeleteMessageCommand() {} }));

const { reconcileReloadedMessages } = await import('../app/lib/chat/chat-ops-service.js');

describe('Phase 1 recovery and UID reuse', () => {
    test('preserveMessageUid copies UID onto replacement and does not overwrite an existing UID', () => {
        const oldRow = { name: 'A', mes: 'hi', extra: { media: [] } };
        const replacement = { name: 'A', mes: 'hi', extra: { media: [], token_count: 3 } };
        const oldUid = getMessageUid(oldRow);

        expect(preserveMessageUid(oldRow, replacement)).toBe(oldUid);
        expect(getMessageUid(replacement)).toBe(oldUid);

        const unrelated = { name: 'B', mes: 'other' };
        const unrelatedUid = getMessageUid(unrelated);
        expect(preserveMessageUid(oldRow, unrelated)).toBe(unrelatedUid);
        expect(getMessageUid(unrelated)).toBe(unrelatedUid);
    });

    test('reconcileReloadedMessages keeps identical refs, preserves UID on metadata-only updates, and handles diverged entries independently', () => {
        const prev0 = { name: 'User', mes: 'q1', is_user: true, is_system: false, send_date: 't1', extra: { media: [] } };
        const prev1 = { name: 'Assistant', mes: 'a1', is_user: false, is_system: false, send_date: 't2', extra: { media: [] } };
        const uid0 = getMessageUid(prev0);
        const uid1 = getMessageUid(prev1);

        const next0 = { name: 'User', mes: 'q1', is_user: true, is_system: false, send_date: 't1', extra: {} };
        const next1 = { name: 'Assistant', mes: 'a1', is_user: false, is_system: false, send_date: 't2', extra: { token_count: 10 } };
        const next2 = { name: 'User', mes: 'q2', is_user: true, is_system: false, send_date: 't3', extra: {} };

        const reconciled = reconcileReloadedMessages([prev0, prev1], [next0, next1, next2]);
        expect(reconciled[0]).toBe(prev0);
        expect(getMessageUid(reconciled[0])).toBe(uid0);
        expect(reconciled[1]).toBe(next1);
        expect(getMessageUid(reconciled[1])).toBe(uid1);
        expect(reconciled[2]).toBe(next2);
        expect(getMessageUid(reconciled[2])).not.toBe(uid1);

        const macroExpandedPrev0 = { name: 'System', mes: 'Hello Alice', is_user: false, is_system: false, send_date: 't0', extra: { media: [] } };
        const rawReloadedNext0 = { name: 'System', mes: 'Hello {{user}}', is_user: false, is_system: false, send_date: 't0', extra: {} };
        const afterMacroDivergence = reconcileReloadedMessages([macroExpandedPrev0, prev1], [rawReloadedNext0, { name: 'Assistant', mes: 'a1', is_user: false, is_system: false, send_date: 't2', extra: {} }]);
        expect(afterMacroDivergence[0]).toBe(rawReloadedNext0);
        expect(afterMacroDivergence[1]).toBe(prev1);
        expect(getMessageUid(afterMacroDivergence[1])).toBe(uid1);
    });

    test('fetchWithCsrfRecovery refreshes token once on CSRF 403 and skips non-CSRF 403', async () => {
        let tokenCount = 0;
        const calls = [];
        const fetchMock = async (url, init = {}) => {
            calls.push({ url, token: init?.headers?.['X-CSRF-Token'] });
            if (url === '/csrf-token') {
                tokenCount += 1;
                return new Response(JSON.stringify({ token: `fresh-${tokenCount}` }), { status: 200 });
            }
            if (url === '/api/test' && init?.headers?.['X-CSRF-Token'] === 'stale-0') {
                return new Response('Invalid CSRF token. Please refresh the page and try again.', { status: 403 });
            }
            if (url === '/api/forbidden') {
                return new Response('forbidden_by_policy', { status: 403 });
            }
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        };

        await loadCsrfToken(fetchMock);
        const okRes = await fetchWithCsrfRecovery('/api/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': 'stale-0' },
        }, { fetchImpl: fetchMock });
        expect(okRes.status).toBe(200);
        expect(calls.filter(c => c.url === '/api/test').map(c => c.token)).toEqual(['stale-0', 'fresh-2']);

        const nonCsrf = await fetchWithCsrfRecovery('/api/forbidden', {
            method: 'POST',
            headers: { 'X-CSRF-Token': 'fresh-2' },
        }, { fetchImpl: fetchMock });
        expect(nonCsrf.status).toBe(403);
        expect(tokenCount).toBe(2);
    });

    test('createWorkspaceConnectivityController recovers session in order when server is reachable', async () => {
        const order = [];
        const statuses = [];
        let reachable = false;
        const controller = createWorkspaceConnectivityController({
            ping: async () => reachable,
            refreshCsrf: async () => { order.push('csrf'); },
            resyncGeneration: async () => { order.push('resync'); },
            retryPendingChats: async () => { order.push('chats'); },
            onStatusChange: state => statuses.push(state),
            retryBaseDelayMs: 50,
            retryMaxDelayMs: 100,
        });

        controller.notifyDisconnect();
        expect(controller.getState()).toBe('reconnecting');

        expect(await controller.triggerRecovery('test')).toBe(false);
        expect(order).toEqual([]);

        reachable = true;
        expect(await controller.triggerRecovery('online')).toBe(true);
        expect(order).toEqual(['csrf', 'resync', 'chats']);
        expect(controller.getState()).toBe('online');
        expect(statuses).toEqual(['reconnecting', 'online']);
        controller.stop();
    });
});
