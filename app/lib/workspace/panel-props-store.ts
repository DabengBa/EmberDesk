export function dispatchDocumentEvent(type: string): void {
    if (typeof document === 'undefined' || typeof document.dispatchEvent !== 'function') return;
    document.dispatchEvent(new Event(type));
}

export function subscribeDocumentEvent(type: string, listener: () => void): () => void {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => undefined;
    document.addEventListener(type, listener);
    return () => document.removeEventListener(type, listener);
}

export function runTeardownCallbacks(callbacks: ReadonlyArray<() => void>, label: string): void {
    for (const close of callbacks) {
        try {
            close();
        } catch (error) {
            console.error(label, error);
        }
    }
}

export function createPanelPropsBridge<T>(eventName: string, globalKey: string) {
    const scope = () => globalThis as Record<string, unknown>;
    return {
        publish(props: T): void {
            scope()[globalKey] = props;
            dispatchDocumentEvent(eventName);
        },
        get(): T | null {
            return (scope()[globalKey] as T | null | undefined) ?? null;
        },
        getServer(): T | null {
            return null;
        },
        subscribe(listener: () => void): () => void {
            return subscribeDocumentEvent(eventName, listener);
        },
        clear(): void {
            scope()[globalKey] = null;
            dispatchDocumentEvent(eventName);
        },
    };
}
