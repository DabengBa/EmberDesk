const drawerListeners = new WeakMap();

export function createWorkspacePanelCommandPort({
    commands,
    remount,
    shouldRemount = () => true,
    shouldRemountOnError = shouldRemount,
}) {
    return Object.fromEntries(Object.entries(commands).map(([commandName, command]) => [
        commandName,
        (...args) => Promise.resolve(command(...args)).then(commandResult => {
            if (shouldRemount(commandResult, commandName, args)) {
                remount();
            }
            return commandResult;
        }, error => {
            if (shouldRemountOnError(error, commandName, args)) {
                remount();
            }
            throw error;
        }),
    ]));
}

export function createWorkspacePanelStateChangeHandler(remount) {
    return function handleWorkspacePanelStateChange(event) {
        const stateOverrides = event instanceof CustomEvent && event.detail ? event.detail : {};
        remount(stateOverrides);
    };
}

export function initWorkspacePanelDrawerBridge({
    removeEventTarget,
    addEventTarget,
    eventName,
    stateChangeHandler,
    drawerSelector,
    drawerNamespace,
    remount,
    initialStateOverrides = undefined,
}) {
    if (removeEventTarget && addEventTarget && eventName && stateChangeHandler) {
        removeEventTarget.removeEventListener(eventName, stateChangeHandler);
        addEventTarget.addEventListener(eventName, stateChangeHandler);
    }

    if (drawerSelector && drawerNamespace) {
        document.querySelectorAll(drawerSelector).forEach(element => {
            let listeners = drawerListeners.get(element);
            if (!listeners) {
                listeners = new Map();
                drawerListeners.set(element, listeners);
            }
            const previous = listeners.get(drawerNamespace);
            if (previous) element.removeEventListener('click', previous);
            const listener = () => remount();
            listeners.set(drawerNamespace, listener);
            element.addEventListener('click', listener);
        });
    }

    remount(initialStateOverrides);
}

export const WORKSPACE_PANEL_MOUNT_STATUSES = Object.freeze({
    FALLBACK: 'fallback',
    MOUNTED: 'mounted',
});

export const WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS = Object.freeze({
    BUNDLE_LOAD_FAILED: 'bundle-load-failed',
    FEATURE_DISABLED: 'feature-disabled',
    MISSING_CONTAINER: 'missing-container',
    MOUNT_FAILED: 'mount-failed',
});

export function createWorkspacePanelMountedResult(kind) {
    return {
        kind,
        mounted: true,
        status: WORKSPACE_PANEL_MOUNT_STATUSES.MOUNTED,
    };
}

export function createWorkspacePanelFallbackResult(kind, reason) {
    return {
        kind,
        mounted: false,
        reason,
        status: WORKSPACE_PANEL_MOUNT_STATUSES.FALLBACK,
    };
}
