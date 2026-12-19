export interface WorkspaceSessionScope {
    readonly id: number;
    readonly meta: Record<string, unknown>;
    readonly signal: AbortSignal;
    isCurrent(): boolean;
    abort(reason?: unknown): void;
}

export interface WorkspaceSessionScopeController {
    beginScope(meta?: Record<string, unknown>): WorkspaceSessionScope;
    getCurrentScope(): WorkspaceSessionScope;
    resetScope(): WorkspaceSessionScope;
}

function createAbortReason(): Error {
    if (typeof DOMException === 'function') {
        return new DOMException('Workspace session aborted', 'AbortError');
    }
    const error = new Error('Workspace session aborted');
    error.name = 'AbortError';
    return error;
}

/**
 * Returns true when an error represents an intentional workspace session abort.
 */
export function isWorkspaceAbortError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
        return false;
    }
    const err = error as { name?: unknown; code?: unknown; message?: unknown };
    return err.name === 'AbortError'
        || err.code === 'ABORT_ERR'
        || err.message === 'Workspace session aborted';
}

/**
 * Creates a scoped AbortController manager so rapid character or chat switches
 * invalidate prior in-flight loads before they can write stale UI state.
 */
export function createSessionScopeController(): WorkspaceSessionScopeController {
    let counter = 0;
    let active: WorkspaceSessionScope | null = null;

    function createScope(meta: Record<string, unknown> = {}): WorkspaceSessionScope {
        const id = ++counter;
        const controller = new AbortController();
        const scope: WorkspaceSessionScope = {
            id,
            meta,
            signal: controller.signal,
            isCurrent: () => active?.id === id && !controller.signal.aborted,
            abort(reason: unknown = createAbortReason()) {
                if (!controller.signal.aborted) {
                    controller.abort(reason);
                }
            },
        };
        return scope;
    }

    function beginScope(meta: Record<string, unknown> = {}): WorkspaceSessionScope {
        const prior = active;
        const next = createScope(meta);
        active = next;
        prior?.abort();
        return next;
    }

    function getCurrentScope(): WorkspaceSessionScope {
        if (!active || active.signal.aborted) {
            active = createScope({ kind: 'initial' });
        }
        return active;
    }

    function resetScope(): WorkspaceSessionScope {
        return beginScope({ kind: 'idle' });
    }

    return {
        beginScope,
        getCurrentScope,
        resetScope,
    };
}

const sharedController = createSessionScopeController();

export function beginWorkspaceSessionScope(meta: Record<string, unknown> = {}): WorkspaceSessionScope {
    return sharedController.beginScope(meta);
}

export function getCurrentWorkspaceSessionScope(): WorkspaceSessionScope {
    return sharedController.getCurrentScope();
}
