const DEFAULT_CHANNEL_NAME = 'emberdesk-tab-sync';
const DEDUPE_WINDOW_MS = 2000;

const DOCUMENT_ID_KEY = Symbol.for('emberdesk:document-id');
const ACTIVE_LOCAL_BROADCASTER_KEY = Symbol.for('emberdesk:active-local-broadcaster');

type WorkspaceRealtimeEvent = Record<string, unknown> & {
    type?: string;
    revision?: string | number;
    version?: string | number;
    avatar?: string;
    chat?: string;
    action?: string;
    sourceTabId?: string;
    at?: number;
};

type LocalBroadcaster = (event: WorkspaceRealtimeEvent) => boolean;

type RealtimeGlobal = typeof globalThis & {
    [DOCUMENT_ID_KEY]?: string;
    [ACTIVE_LOCAL_BROADCASTER_KEY]?: LocalBroadcaster | null;
};

type EventSourceLike = {
    readyState?: number;
    close?: () => void;
    addEventListener?: (type: string, listener: (event: MessageEvent | Event) => void) => void;
};

type BroadcastChannelLike = {
    postMessage: (message: unknown) => void;
    close?: () => void;
    addEventListener?: (type: string, listener: (event: MessageEvent) => void) => void;
    removeEventListener?: (type: string, listener: (event: MessageEvent) => void) => void;
    onmessage?: ((event: MessageEvent) => void) | null;
};

type TimerHandle = ReturnType<typeof setTimeout> & { unref?: () => void };

function generateId(): string {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
    }
    return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// A duplicated tab inherits sessionStorage, but must not suppress the opener’s events.
const realtimeGlobal = globalThis as RealtimeGlobal;
const documentId: string = realtimeGlobal[DOCUMENT_ID_KEY] ??= generateId();

/**
 * Returns a cloned headers object carrying `X-Tab-Id` without mutating caller objects.
 */
export function withWorkspaceTabHeader(headers: Record<string, string> = {}): Record<string, string> {
    return {
        ...headers,
        'X-Tab-Id': documentId,
    };
}

/**
 * Publishes an event on the currently active local BroadcastChannel bridge if started.
 * Safe no-op when called before startup or in headless unit tests.
 */
export function publishLocalWorkspaceEvent(event: WorkspaceRealtimeEvent): boolean {
    const broadcaster = realtimeGlobal[ACTIVE_LOCAL_BROADCASTER_KEY];
    if (!broadcaster || !event || typeof event !== 'object') {
        return false;
    }
    return broadcaster(event);
}

export type WorkspaceRealtimeClientOptions = {
    url?: string;
    channelName?: string;
    tabId?: string;
    createEventSource?: (targetUrl: string) => EventSourceLike | null;
    createBroadcastChannel?: (name: string) => BroadcastChannelLike | null;
    onEvent?: (event: WorkspaceRealtimeEvent) => void;
    onConnected?: () => void;
    onDisconnected?: () => void;
    pingTimeoutMs?: number;
    backoffMs?: number[];
};

/**
 * Creates a multiplexed workspace realtime sync client combining server SSE (`/api/workspace/events`)
 * and same-browser `BroadcastChannel` notifications with ping watchdog + backoff reconnect.
 */
export function createWorkspaceRealtimeClient({
    url = '/api/workspace/events',
    channelName = DEFAULT_CHANNEL_NAME,
    tabId = documentId,
    createEventSource = (targetUrl: string) => (typeof EventSource === 'function' ? new EventSource(targetUrl) : null),
    createBroadcastChannel = (name: string) => (typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null),
    onEvent = () => {},
    onConnected = () => {},
    onDisconnected = () => {},
    pingTimeoutMs = 45_000,
    backoffMs = [1000, 2000, 4000, 8000, 10_000],
}: WorkspaceRealtimeClientOptions = {}) {
    let source: EventSourceLike | null = null;
    let channel: BroadcastChannelLike | null = null;
    let watchdogTimer: TimerHandle | null = null;
    let reconnectTimer: TimerHandle | null = null;
    let attempt = 0;
    let started = false;
    let connected = false;
    const recentEvents = new Map<string, number>();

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
        }, delay) as TimerHandle;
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
        }, pingTimeoutMs) as TimerHandle;
        watchdogTimer.unref?.();
    };

    const pruneRecent = (now: number) => {
        for (const [key, seenAt] of recentEvents.entries()) {
            if (now - seenAt > DEDUPE_WINDOW_MS) {
                recentEvents.delete(key);
            }
        }
    };

    const buildDedupeKey = (event: WorkspaceRealtimeEvent): string => [
        event.type ?? '',
        event.revision ?? event.version ?? '',
        event.avatar ?? '',
        event.chat ?? '',
        event.action ?? '',
        event.sourceTabId ?? '',
    ].join(':');

    const dispatchIncoming = (rawEvent: unknown) => {
        if (!rawEvent || typeof rawEvent !== 'object') {
            return;
        }
        const event = rawEvent as WorkspaceRealtimeEvent;
        if (event.sourceTabId && event.sourceTabId === tabId) {
            return;
        }
        const now = Date.now();
        pruneRecent(now);
        const key = buildDedupeKey(event);
        const seenAt = recentEvents.get(key);
        if (seenAt !== undefined && now - seenAt <= DEDUPE_WINDOW_MS) {
            return;
        }
        recentEvents.set(key, now);
        try {
            onEvent(event);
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
        let nextSource: EventSourceLike | null;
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

        const handleSsePayload = (eventName: string, messageEvent: MessageEvent | Event) => {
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
                const rawData = (messageEvent as MessageEvent)?.data;
                const parsed = typeof rawData === 'string' && rawData
                    ? (JSON.parse(rawData) as Record<string, unknown>)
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

    function broadcastLocal(event: WorkspaceRealtimeEvent): boolean {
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

    let channelMessageHandler: ((event: MessageEvent) => void) | null = null;

    function start() {
        if (started) {
            return;
        }
        started = true;
        try {
            channel = createBroadcastChannel(channelName);
            if (channel) {
                channelMessageHandler = (event: MessageEvent) => {
                    if (!started) return;
                    dispatchIncoming(event?.data ?? event);
                };
                if (typeof channel.addEventListener === 'function') {
                    channel.addEventListener('message', channelMessageHandler);
                } else {
                    channel.onmessage = channelMessageHandler;
                }
            }
        } catch {
            channel = null;
            channelMessageHandler = null;
        }
        realtimeGlobal[ACTIVE_LOCAL_BROADCASTER_KEY] = broadcastLocal;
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
                if (channelMessageHandler && typeof channel.removeEventListener === 'function') {
                    channel.removeEventListener('message', channelMessageHandler);
                } else if ('onmessage' in channel) {
                    channel.onmessage = null;
                }
                channel.close?.();
            } catch {
                // ignore
            }
            channel = null;
            channelMessageHandler = null;
        }
        if (realtimeGlobal[ACTIVE_LOCAL_BROADCASTER_KEY] === broadcastLocal) {
            realtimeGlobal[ACTIVE_LOCAL_BROADCASTER_KEY] = null;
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
