export interface SingleFlightTask<T> {
    ensure(): Promise<T>;
    refresh(): Promise<T>;
    reset(): void;
    isPending(): boolean;
    isComplete(): boolean;
}

export function createSingleFlightTask<T>(task: () => T | Promise<T>): SingleFlightTask<T> {
    let inFlight: Promise<T> | null = null;
    let complete = false;
    let lastValue: T | undefined;
    let generation = 0;
    let rerunAfterCurrent = false;
    let pendingRefreshPromise: Promise<T> | null = null;
    let resolvePendingRefresh: ((value: T) => void) | null = null;
    let rejectPendingRefresh: ((reason?: unknown) => void) | null = null;

    function clearPendingRefresh(): void {
        pendingRefreshPromise = resolvePendingRefresh = rejectPendingRefresh = null;
    }

    function scheduleQueuedRefresh(): void {
        if (!rerunAfterCurrent) return;
        const queuedResolve = resolvePendingRefresh;
        const queuedReject = rejectPendingRefresh;
        rerunAfterCurrent = false;
        clearPendingRefresh();
        void startRun().then(queuedResolve ?? undefined, queuedReject ?? undefined);
    }

    function startRun(): Promise<T> {
        const runGeneration = generation;
        const currentRun = Promise.resolve()
            .then(() => task())
            .then((value) => {
                if (runGeneration === generation) {
                    complete = true;
                    lastValue = value;
                }
                return value;
            })
            .catch((error) => {
                if (runGeneration === generation) {
                    complete = false;
                }
                throw error;
            })
            .finally(() => {
                if (inFlight === currentRun) {
                    inFlight = null;
                    scheduleQueuedRefresh();
                }
            });

        inFlight = currentRun;
        return currentRun;
    }

    function run(force = false): Promise<T> {
        if (!force) {
            if (inFlight) {
                return inFlight;
            }

            if (complete) {
                return Promise.resolve(lastValue as T);
            }
        } else if (inFlight) {
            rerunAfterCurrent = true;
            if (!pendingRefreshPromise) {
                pendingRefreshPromise = new Promise<T>((resolve, reject) => {
                    resolvePendingRefresh = resolve;
                    rejectPendingRefresh = reject;
                });
            }
            return pendingRefreshPromise;
        }

        return startRun();
    }

    return {
        ensure() {
            return run(false);
        },
        refresh() {
            return run(true);
        },
        reset() {
            generation += 1;
            complete = false;
            lastValue = undefined;
        },
        isPending() {
            return inFlight !== null;
        },
        isComplete() {
            return complete;
        },
    };
}

function normalizeSettingsPayload(settings: unknown): Record<string, any> {
    if (typeof settings === 'string') {
        return JSON.parse(settings);
    }

    return structuredClone((settings ?? {}) as Record<string, any>);
}

export function resolveStartupSettingsPlan({
    data,
    currentVersion: _currentVersion = null,
}: {
    data?: { result?: string; settings?: unknown } | null;
    currentVersion?: string | null;
}): { hasSettings: boolean; settings: Record<string, any> | null } {
    const hasSettings = data?.result !== 'file not find' && !!data?.settings;
    const settings = hasSettings ? normalizeSettingsPayload(data?.settings) : null;

    return {
        hasSettings,
        settings,
    };
}

function isPersistableCurrentVersion(version: unknown): version is string {
    return typeof version === 'string' && version.length > 0 && version !== '0.0.0';
}

export function resolvePersistedCurrentVersion({
    currentVersion,
    settingsVersion = null,
}: {
    currentVersion?: unknown;
    settingsVersion?: unknown;
}): string | null {
    if (isPersistableCurrentVersion(currentVersion)) {
        return currentVersion;
    }

    if (isPersistableCurrentVersion(settingsVersion)) {
        return settingsVersion;
    }

    return null;
}

export function parseTransitionDurationMs(transitionDuration: unknown): number {
    if (typeof transitionDuration !== 'string' || transitionDuration.length === 0) {
        return 0;
    }

    return transitionDuration
        .split(',')
        .map(part => part.trim())
        .reduce((maxDuration, part) => {
            if (part.endsWith('ms')) {
                return Math.max(maxDuration, Number.parseFloat(part) || 0);
            }

            if (part.endsWith('s')) {
                return Math.max(maxDuration, (Number.parseFloat(part) || 0) * 1000);
            }

            return maxDuration;
        }, 0);
}

export function shouldAnimateOverlayHide({
    transitionDuration,
    immediate = false,
}: {
    transitionDuration?: unknown;
    immediate?: boolean;
}): boolean {
    if (immediate) {
        return false;
    }

    return parseTransitionDurationMs(transitionDuration) > 0;
}
