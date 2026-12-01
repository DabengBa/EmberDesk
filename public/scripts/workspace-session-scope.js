function createAbortReason() {
    if (typeof DOMException === 'function') {
        return new DOMException('Workspace session aborted', 'AbortError');
    }
    const error = new Error('Workspace session aborted');
    error.name = 'AbortError';
    return error;
}

/**
 * Returns true when an error represents an intentional workspace session abort.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isWorkspaceAbortError(error) {
    if (!error || typeof error !== 'object') {
        return false;
    }
    const err = /** @type {{ name?: unknown, code?: unknown, message?: unknown }} */ (error);
    return err.name === 'AbortError'
        || err.code === 'ABORT_ERR'
        || err.message === 'Workspace session aborted';
}

/**
 * Creates a scoped AbortController manager so rapid character or chat switches
 * invalidate prior in-flight loads before they can write stale UI state.
 */
export function createSessionScopeController() {
    let counter = 0;
    let active = null;

    function createScope(meta = {}) {
        const id = ++counter;
        const controller = new AbortController();
        const scope = {
            id,
            meta,
            signal: controller.signal,
            isCurrent: () => active?.id === id && !controller.signal.aborted,
            abort(reason = createAbortReason()) {
                if (!controller.signal.aborted) {
                    controller.abort(reason);
                }
            },
        };
        return scope;
    }

    function beginScope(meta = {}) {
        const prior = active;
        const next = createScope(meta);
        active = next;
        prior?.abort();
        return next;
    }

    function getCurrentScope() {
        if (!active || active.signal.aborted) {
            active = createScope({ kind: 'initial' });
        }
        return active;
    }

    function resetScope() {
        return beginScope({ kind: 'idle' });
    }

    return {
        beginScope,
        getCurrentScope,
        resetScope,
    };
}

const sharedController = createSessionScopeController();

export function beginWorkspaceSessionScope(meta = {}) {
    return sharedController.beginScope(meta);
}

export function getCurrentWorkspaceSessionScope() {
    return sharedController.getCurrentScope();
}

export function resetWorkspaceSessionScope() {
    return sharedController.resetScope();
}
