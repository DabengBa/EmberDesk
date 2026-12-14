// HTTP/1.1 has a small per-origin connection pool. Only the lock holder opens
// the notification stream; every tab still reads its own canonical data.
export function sharedEventSource(url, account, types) {
    if (!navigator.locks || !globalThis.BroadcastChannel || !account) return new EventSource(url);

    const key = `emberdesk:${url}:${account}`;
    const channel = new BroadcastChannel(key);
    const controller = new AbortController();
    const { signal } = controller;
    const target = new EventTarget();
    let source;
    let release;
    let retry;
    const deliver = ({ type, data }) => {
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

    function connect() {
        source = new EventSource(url);
        for (const type of types) {
            source.addEventListener(type, event => {
                if (signal.aborted) return;
                const payload = { type, data: event.data };
                channel.postMessage(payload);
                deliver(payload);
            });
        }
        source.onerror = () => {
            if (signal.aborted || source.readyState !== EventSource.CLOSED || retry) return;
            retry = setTimeout(() => {
                retry = undefined;
                connect();
            }, 2000);
        };
    }
    navigator.locks.request(key, { signal }, async () => {
        if (signal.aborted) return;
        const held = new Promise(resolve => { release = resolve; });
        connect();
        await held;
    }).catch(() => {
        if (!signal.aborted) connect();
    });
    return target;
}
