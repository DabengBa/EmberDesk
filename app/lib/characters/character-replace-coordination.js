// Browser client for the canonical character replacement coordination API.
// A failed/unavailable fence is reported as unavailable; it never asserts that
// a write did not happen.
const BASE = '/api/character-replace-coordination';

export function createCharacterReplaceCoordination({ fetch, getRequestHeaders, randomUUID, getCurrentChatId = () => '', consoleRef = console }) {
    async function post(path, body) {
        const response = await fetch(`${BASE}${path}`, {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify(body),
            cache: 'no-cache',
        });
        return { response, data: response.ok ? await response.json().catch(() => null) : null };
    }

    async function createReplaceIntent({ avatarUrl, chatFile = '', worldName = '', card = false, chatSelected = false, worldSelected = false }) {
        try {
            const session = await post('/sessions/create', {});
            const sessionId = session.data?.sessionId;
            if (!sessionId) return null;
            const intentId = randomUUID();
            const intent = await post('/intents/create', {
                sessionId, intentId,
                target: { avatar: avatarUrl, chat: chatFile, world: worldName, card, chatSelected, worldSelected },
            });
            if (!intent.response.ok) return null;
            const ready = await post('/intents/ready', { sessionId, intentId });
            if (!ready.response.ok || ready.data?.status !== 'ready') return null;
            return { sessionId, intentId };
        } catch {
            return null;
        }
    }

    async function queryReplaceIntentOutcome({ sessionId, intentId }) {
        try {
            const { response, data } = await post('/intents/status', { sessionId, intentId });
            const intent = data?.intent;
            return response.ok && intent?.status === 'finished'
                ? { outcome: intent.outcome, areas: intent.result?.areas ?? {} }
                : null;
        } catch {
            return null;
        }
    }

    async function requestCharacterTextReplace(endpoint, payload) {
        const body = {
            avatar_url: String(payload?.fields?.avatar ?? payload?.draft?.avatar ?? ''),
            areas: payload?.areas ?? {},
            cardFields: Array.isArray(payload?.cardFields) ? payload.cardFields : undefined,
            worldFields: Array.isArray(payload?.worldFields) ? payload.worldFields : undefined,
            chatFields: Array.isArray(payload?.chatFields) ? payload.chatFields : undefined,
            chatFileName: String(getCurrentChatId() ?? ''),
            query: String(payload?.query ?? ''),
            replacement: String(payload?.replacement ?? ''),
            options: payload?.options ?? {},
            excluded: Array.isArray(payload?.excluded) ? payload.excluded : undefined,
            previewVersions: payload?.previewVersions,
        };
        try {
            const headers = getRequestHeaders();
            if (payload?.coordination?.sessionId && payload?.coordination?.intentId) {
                headers['x-emberdesk-write-session'] = payload.coordination.sessionId;
                headers['x-emberdesk-replace-intent'] = payload.coordination.intentId;
            }
            const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-cache' });
            const data = await response.json().catch(() => null);
            if (!response.ok) {
                return { ok: false, status: response.status, reason: data?.reason ?? data?.error ?? `http_${response.status}`, ...data };
            }
            return typeof data?.ok === 'boolean' ? data : { ok: false, reason: 'empty_response' };
        } catch (error) {
            consoleRef.error('Text replace request failed:', error);
            return { ok: false, reason: 'network_error' };
        }
    }

    return { createReplaceIntent, queryReplaceIntentOutcome, requestCharacterTextReplace };
}
