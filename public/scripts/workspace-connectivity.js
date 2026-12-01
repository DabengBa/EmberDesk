/**
 * Browser connectivity and foreground wakeup recovery controller.
 *
 * Coordinates SSE/generation resynchronization, CSRF token refresh, and
 * pending chat read/write retries after temporary network loss, proxy idle
 * drops, or OS sleep/backgrounding without requiring a page reload.
 */

/**
 * Create the connectivity recovery controller with injected shell/network ports.
 * @param {object} ports
 * @param {(signal?: AbortSignal) => Promise<boolean>} ports.ping
 * @param {() => Promise<unknown>} [ports.refreshCsrf]
 * @param {() => Promise<unknown>} [ports.resyncGeneration]
 * @param {() => Promise<unknown>} [ports.retryPendingChats]
 * @param {() => boolean} [ports.isGenerationReconnecting]
 * @param {(state: 'online' | 'offline' | 'reconnecting') => void} [ports.onStatusChange]
 * @param {number} [ports.hiddenThresholdMs=5000]
 * @param {number} [ports.pingTimeoutMs=5000]
 * @param {number} [ports.retryBaseDelayMs=2000]
 * @param {number} [ports.retryMaxDelayMs=15000]
 */
export function createWorkspaceConnectivityController({
    ping,
    refreshCsrf = async () => {},
    resyncGeneration = async () => {},
    retryPendingChats = async () => {},
    isGenerationReconnecting = () => false,
    onStatusChange = () => {},
    hiddenThresholdMs = 5000,
    pingTimeoutMs = 5000,
    retryBaseDelayMs = 2000,
    retryMaxDelayMs = 15000,
} = {}) {
    /** @type {'online' | 'offline' | 'reconnecting'} */
    let state = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
    let started = false;
    let hiddenAt = 0;
    let retryTimer;
    let retryAttempt = 0;
    /** @type {Promise<boolean> | null} */
    let activeRecovery = null;

    function setState(nextState) {
        if (state === nextState) return;
        state = nextState;
        onStatusChange(state);
    }

    function clearRetryTimer() {
        if (retryTimer !== undefined) {
            clearTimeout(retryTimer);
            retryTimer = undefined;
        }
    }

    async function probeServer() {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timeout = controller ? setTimeout(() => controller.abort(), pingTimeoutMs) : undefined;
        try {
            return Boolean(await ping(controller?.signal));
        } catch {
            return false;
        } finally {
            if (timeout !== undefined) clearTimeout(timeout);
        }
    }

    function scheduleRetry() {
        clearRetryTimer();
        retryAttempt += 1;
        const delayMs = Math.min(retryBaseDelayMs * (2 ** (retryAttempt - 1)), retryMaxDelayMs);
        retryTimer = setTimeout(() => {
            retryTimer = undefined;
            if (!started) return;
            void triggerRecovery('retry');
        }, delayMs);
    }

    /**
     * Probe server reachability and run ordered session recovery once reachable.
     * Concurrent triggers share the active single-flight recovery promise.
     */
    function triggerRecovery(_reason = 'manual') {
        if (activeRecovery) return activeRecovery;
        clearRetryTimer();
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setState('offline');
            return Promise.resolve(false);
        }
        if (state !== 'online' || isGenerationReconnecting()) {
            setState('reconnecting');
        }
        activeRecovery = (async () => {
            const reachable = await probeServer();
            if (!reachable) {
                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                    setState('offline');
                } else {
                    setState('reconnecting');
                    scheduleRetry();
                }
                return false;
            }
            retryAttempt = 0;
            try { await refreshCsrf(); } catch { /* Best-effort; 403 retry remains as safety net. */ }
            try { await resyncGeneration(); } catch { /* Reported by generation caller if needed. */ }
            try { await retryPendingChats(); } catch { /* Reported by chat-ops if needed. */ }
            setState('online');
            return true;
        })().finally(() => {
            activeRecovery = null;
        });
        return activeRecovery;
    }

    function notifyDisconnect() {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setState('offline');
            return;
        }
        if (state === 'online') {
            setState('reconnecting');
        }
        if (started && !retryTimer && !activeRecovery) {
            scheduleRetry();
        }
    }

    function onOffline() {
        clearRetryTimer();
        retryAttempt = 0;
        setState('offline');
    }

    function onOnline() {
        retryAttempt = 0;
        void triggerRecovery('online');
    }

    function onPageShow(event) {
        if (event?.persisted) {
            void triggerRecovery('pageshow');
        }
    }

    function onVisibilityChange() {
        if (typeof document === 'undefined') return;
        if (document.visibilityState === 'hidden') {
            hiddenAt = Date.now();
            return;
        }
        if (document.visibilityState !== 'visible') return;
        const wasHiddenLong = hiddenAt > 0 && (Date.now() - hiddenAt) >= hiddenThresholdMs;
        hiddenAt = 0;
        if (state !== 'online' || isGenerationReconnecting() || wasHiddenLong) {
            void triggerRecovery('visibility');
        }
    }

    function start() {
        if (started) return;
        started = true;
        if (typeof window !== 'undefined') {
            window.addEventListener('offline', onOffline);
            window.addEventListener('online', onOnline);
            window.addEventListener('pageshow', onPageShow);
        }
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', onVisibilityChange);
        }
    }

    function stop() {
        if (!started) return;
        started = false;
        clearRetryTimer();
        if (typeof window !== 'undefined') {
            window.removeEventListener('offline', onOffline);
            window.removeEventListener('online', onOnline);
            window.removeEventListener('pageshow', onPageShow);
        }
        if (typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', onVisibilityChange);
        }
    }

    return {
        start,
        stop,
        getState: () => state,
        notifyDisconnect,
        triggerRecovery,
    };
}
