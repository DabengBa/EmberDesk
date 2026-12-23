const drawerListeners = new WeakMap<Element, Map<string, EventListener>>();

export type WorkspacePanelCommandPortConfig = {
    commands: Record<string, unknown>;
    remount: (stateOverrides?: unknown) => unknown;
    shouldRemount?: (commandResult?: unknown, commandName?: string, args?: unknown[]) => boolean;
    shouldRemountOnError?: (error?: unknown, commandName?: string, args?: unknown[]) => boolean;
};

export function createWorkspacePanelCommandPort({
    commands,
    remount,
    shouldRemount = () => true,
    shouldRemountOnError = shouldRemount,
}: WorkspacePanelCommandPortConfig): Record<string, (...args: unknown[]) => Promise<unknown>> {
    return Object.fromEntries(Object.entries(commands).map(([commandName, command]) => [
        commandName,
        (...args: unknown[]) => Promise.resolve((command as (...callArgs: unknown[]) => unknown)(...args)).then(commandResult => {
            if (shouldRemount(commandResult, commandName, args)) {
                remount();
            }
            return commandResult;
        }, (error: unknown) => {
            if (shouldRemountOnError(error, commandName, args)) {
                remount();
            }
            throw error;
        }),
    ]));
}

export function createWorkspacePanelStateChangeHandler(remount: (stateOverrides?: unknown) => unknown) {
    return function handleWorkspacePanelStateChange(event: Event) {
        const stateOverrides = event instanceof CustomEvent && event.detail ? event.detail : {};
        remount(stateOverrides);
    };
}

export type WorkspacePanelDrawerBridgeConfig = {
    removeEventTarget?: EventTarget | null;
    addEventTarget?: EventTarget | null;
    eventName?: string;
    stateChangeHandler?: EventListener | null;
    drawerSelector?: string;
    drawerNamespace?: string;
    remount: (stateOverrides?: unknown) => unknown;
    initialStateOverrides?: unknown;
};

export function initWorkspacePanelDrawerBridge({
    removeEventTarget,
    addEventTarget,
    eventName,
    stateChangeHandler,
    drawerSelector,
    drawerNamespace,
    remount,
    initialStateOverrides = undefined,
}: WorkspacePanelDrawerBridgeConfig): void {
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
            const listener: EventListener = () => {
                remount();
            };
            listeners.set(drawerNamespace, listener);
            element.addEventListener('click', listener);
        });
    }

    remount(initialStateOverrides);
}

export const WORKSPACE_PANEL_MOUNT_STATUSES = Object.freeze({
    FALLBACK: 'fallback',
    MOUNTED: 'mounted',
} as const);

export const WORKSPACE_PANEL_MOUNT_FALLBACK_REASONS = Object.freeze({
    BUNDLE_LOAD_FAILED: 'bundle-load-failed',
    FEATURE_DISABLED: 'feature-disabled',
    MISSING_CONTAINER: 'missing-container',
    MOUNT_FAILED: 'mount-failed',
} as const);

export function createWorkspacePanelMountedResult(kind: string) {
    return {
        kind,
        mounted: true,
        status: WORKSPACE_PANEL_MOUNT_STATUSES.MOUNTED,
    };
}

export function createWorkspacePanelFallbackResult(kind: string, reason: string) {
    return {
        kind,
        mounted: false,
        reason,
        status: WORKSPACE_PANEL_MOUNT_STATUSES.FALLBACK,
    };
}
