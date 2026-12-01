const TAB_ID_STORAGE_KEY = 'emberdesk:tab-id';
const DEFAULT_CHANNEL_NAME = 'emberdesk-tab-sync';
const DEDUPE_WINDOW_MS = 2000;

let fallbackTabId = '';

function generateId() {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }
    return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Returns the stable per-tab identifier stored in `sessionStorage` so each
 * browser tab stays isolated across reloads without sharing across tabs.
 * @returns {string}
 */
export function getWorkspaceTabId() {
    try {
        const storage = globalThis.sessionStorage;
        if (storage) {
            const existing = storage.getItem(TAB_ID_STORAGE_KEY);
            if (existing && existing.trim()) {
                return existing;
            }
            const created = generateId();
            storage.setItem(TAB_ID_STORAGE_KEY, created);
            return created;
        }
    } catch {
        // Ignore restricted sessionStorage access (e.g. unit tests / sandboxed origins)
    }
    if (!fallbackTabId) {
        fallbackTabId = generateId();
    }
    return fallbackTabId;
}

/**
 * Returns a cloned headers object carrying `X-Tab-Id` without mutating caller objects.
 * @param {Record<string, string>} [headers]
 * @returns {Record<string, string>}
 */
export function withWorkspaceTabHeader(headers = {}) {
    return {
        ...headers,
        'X-Tab-Id': getWorkspaceTabId(),
    };
}

let activeLocalBroadcaster = null;

/**
 * Publishes an event on the currently active local BroadcastChannel bridge if started.
 * Safe no-op when called before startup or in headless unit tests.
 * @param {Record<string, unknown>} event
 * @returns {boolean}
 */
export function publishLocalWorkspaceEvent(event) {
    if (!activeLocalBroadcaster || !event || typeof event !== 'object') {
        return false;
    }
    return activeLocalBroadcaster(event);
}

/**
 * Creates a multiplexed workspace realtime sync client combining server SSE (`/api/workspace/events`)
 * and same-browser `BroadcastChannel` notifications with ping watchdog + backoff reconnect.
 * @param {object} [options]
 */
export function createWorkspaceRealtimeClient({
    url = '/api/workspace/events',
    channelName = DEFAULT_CHANNEL_NAME,
    tabId = getWorkspaceTabId(),
    createEventSource = targetUrl => (typeof EventSource === 'function' ? new EventSource(targetUrl) : null),
    createBroadcastChannel = name => (typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null),
    onEvent = () => {},
    onConnected = () => {},
    onDisconnected = () => {},
    pingTimeoutMs = 45_000,
    backoffMs = [1000, 2000, 4000, 8000, 10_000],
} = {}) {
    let source = null;
    let channel = null;
    let watchdogTimer = null;
    let reconnectTimer = null;
    let attempt = 0;
    let started = false;
    let connected = false;
    const recentEvents = new Map();

    const clearWatchdog = () => {
        if (watchdogTimer != null) {
            clearTimeout(watchdogTimer);
            watchdogTimer = null;
        }
    };

    const clearReconnect = () => {
        if (reconnectTimer != null) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    };

    const scheduleReconnect = () => {
        if (!started || reconnectTimer != null) {
            return;
        }
        const delay = backoffMs[Math.min(attempt, Math.max(0, backoffMs.length - 1))] ?? 1000;
        attempt += 1;
        reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            if (started) {
                connectSse();
            }
        }, delay);
        reconnectTimer.unref?.();
    };

    const armWatchdog = () => {
        clearWatchdog();
        if (!started || !(pingTimeoutMs > 0)) {
            return;
        }
        watchdogTimer = setTimeout(() => {
            watchdogTimer = null;
            if (!started) return;
            connected = false;
            onDisconnected();
            closeSse();
            scheduleReconnect();
        }, pingTimeoutMs);
        watchdogTimer.unref?.();
    };

    const pruneRecent = now => {
        for (const [key, seenAt] of recentEvents.entries()) {
            if (now - seenAt > DEDUPE_WINDOW_MS) {
                recentEvents.delete(key);
            }
        }
    };

    const buildDedupeKey = event => [
        event.type ?? '',
        event.revision ?? event.version ?? '',
        event.avatar ?? '',
        event.chat ?? '',
        event.action ?? '',
        event.sourceTabId ?? '',
    ].join(':');

    const dispatchIncoming = rawEvent => {
        if (!rawEvent || typeof rawEvent !== 'object') {
            return;
        }
        if (rawEvent.sourceTabId && rawEvent.sourceTabId === tabId) {
            return;
        }
        const now = Date.now();
        pruneRecent(now);
        const key = buildDedupeKey(rawEvent);
        const seenAt = recentEvents.get(key);
        if (seenAt !== undefined && now - seenAt <= DEDUPE_WINDOW_MS) {
            return;
        }
        recentEvents.set(key, now);
        try {
            onEvent(rawEvent);
        } catch (error) {
            console.warn('Workspace realtime handler failed:', error);
        }
    };

    function closeSse() {
        clearWatchdog();
        if (source) {
            try {
                source.close?.();
            } catch {
                // ignore close failures
            }
            source = null;
        }
    }

    function connectSse() {
        closeSse();
        clearReconnect();
        if (!started) {
            return;
        }
        let nextSource;
        try {
            nextSource = createEventSource(url);
        } catch {
            connected = false;
            onDisconnected();
            scheduleReconnect();
            return;
        }
        if (!nextSource) {
            return;
        }
        source = nextSource;

        const handleSsePayload = (eventName, messageEvent) => {
            if (source !== nextSource) return;
            armWatchdog();
            if (!connected) {
                connected = true;
                attempt = 0;
                onConnected();
            }
            if (eventName === 'connected' || eventName === 'ping') {
                return;
            }
            try {
                const parsed = typeof messageEvent?.data === 'string' && messageEvent.data
                    ? JSON.parse(messageEvent.data)
                    : {};
                dispatchIncoming({ type: eventName, ...parsed });
            } catch {
                // ignore malformed frame payloads
            }
        };

        nextSource.addEventListener?.('connected', event => handleSsePayload('connected', event));
        nextSource.addEventListener?.('ping', event => handleSsePayload('ping', event));
        nextSource.addEventListener?.('settings.updated', event => handleSsePayload('settings.updated', event));
        nextSource.addEventListener?.('chat.updated', event => handleSsePayload('chat.updated', event));
        nextSource.addEventListener?.('character.updated', event => handleSsePayload('character.updated', event));
        nextSource.addEventListener?.('error', () => {
            if (source !== nextSource) return;
            const closedState = typeof EventSource === 'function' ? EventSource.CLOSED : 2;
            if (nextSource.readyState === closedState) {
                connected = false;
                onDisconnected();
                closeSse();
                scheduleReconnect();
            }
        });
        armWatchdog();
    }

    function broadcastLocal(event) {
        if (!event || typeof event !== 'object') {
            return false;
        }
        const message = { ...event, sourceTabId: tabId, at: event.at ?? Date.now() };
        if (!channel) {
            return false;
        }
        try {
            channel.postMessage(message);
            return true;
        } catch {
            return false;
        }
    }

    function start() {
        if (started) {
            return;
        }
        started = true;
        try {
            channel = createBroadcastChannel(channelName);
            if (channel) {
                const handleMessage = event => dispatchIncoming(event?.data ?? event);
                if (typeof channel.addEventListener === 'function') {
                    channel.addEventListener('message', handleMessage);
                } else {
                    channel.onmessage = handleMessage;
                }
            }
        } catch {
            channel = null;
        }
        activeLocalBroadcaster = broadcastLocal;
        connectSse();
    }

    function stop() {
        started = false;
        connected = false;
        attempt = 0;
        clearReconnect();
        closeSse();
        if (channel) {
            try {
                channel.close?.();
            } catch {
                // ignore
            }
            channel = null;
        }
        if (activeLocalBroadcaster === broadcastLocal) {
            activeLocalBroadcaster = null;
        }
    }

    function reconnect() {
        if (!started) {
            start();
            return;
        }
        attempt = 0;
        clearReconnect();
        connectSse();
    }

    return {
        start,
        stop,
        reconnect,
        broadcastLocal,
        getTabId: () => tabId,
        isConnected: () => connected,
    };
}
