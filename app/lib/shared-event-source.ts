// HTTP/1.1 has a small per-origin connection pool. Only the lock holder opens
// the notification stream; every tab still reads its own canonical data.
// Note: when proxied via BroadcastChannel/Web Locks, this EventTarget manages
// reconnects internally and does not expose EventSource error/readyState fields.
export type SharedEventSourceLike = EventTarget & {
    close: () => void;
    readyState?: number;
};

export function sharedEventSource(url: string, account: string | null | undefined, types: string[]): SharedEventSourceLike {
    const locks = globalThis.navigator?.locks;
    if (!locks || !globalThis.BroadcastChannel || !account) return new EventSource(url);

    const key = `emberdesk:${url}:${account}`;
    const channel = new BroadcastChannel(key);
    const controller = new AbortController();
    const { signal } = controller;
    const target = new EventTarget() as SharedEventSourceLike;
    let source: EventSource | undefined;
    let release: (() => void) | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const deliver = ({ type, data }: { type: string; data: unknown }) => {
        if (!signal.aborted && types.includes(type)) target.dispatchEvent(new MessageEvent(type, { data }));
    };
    channel.onmessage = event => deliver(event.data);
    target.close = () => {
        controller.abort();
        clearTimeout(retry);
        source?.close();
        channel.close();
        release?.();
    };

    function connect(): void {
        source = new EventSource(url);
        for (const type of types) {
            source.addEventListener(type, event => {
                if (signal.aborted) return;
                const payload = { type, data: (event as MessageEvent).data };
                channel.postMessage(payload);
                deliver(payload);
            });
        }
        source.onerror = () => {
            if (signal.aborted || source?.readyState !== EventSource.CLOSED || retry) return;
            retry = setTimeout(() => {
                retry = undefined;
                connect();
            }, 2000);
        };
    }
    locks.request(key, { signal }, async () => {
        if (signal.aborted) return;
        const held = new Promise<void>(resolve => { release = resolve; });
        connect();
        await held;
    }).catch(() => {
        if (!signal.aborted) connect();
    });
    return target;
}
