export function createSingleFlightTask(task) {
    let inFlight = null;
    let complete = false;
    let lastValue;
    let rerunAfterCurrent = false;
    let pendingRefreshPromise = null;
    let resolvePendingRefresh;
    let rejectPendingRefresh;

    function clearPendingRefresh() {
        pendingRefreshPromise = resolvePendingRefresh = rejectPendingRefresh = null;
    }

    function scheduleQueuedRefresh() {
        if (!rerunAfterCurrent) return;
        const queuedResolve = resolvePendingRefresh;
        const queuedReject = rejectPendingRefresh;
        rerunAfterCurrent = false;
        clearPendingRefresh();
        startRun().then(queuedResolve, queuedReject);
    }

    function startRun() {
        inFlight = Promise.resolve()
            .then(() => task())
            .then((value) => {
                complete = true;
                lastValue = value;
                return value;
            })
            .catch((error) => {
                complete = false;
                throw error;
            })
            .finally(() => {
                inFlight = null;
                scheduleQueuedRefresh();
            });

        return inFlight;
    }

    function run(force = false) {
        if (!force) {
            if (inFlight) {
                return inFlight;
            }

            if (complete) {
                return Promise.resolve(lastValue);
            }
        } else if (inFlight) {
            rerunAfterCurrent = true;
            if (!pendingRefreshPromise) {
                pendingRefreshPromise = new Promise((resolve, reject) => {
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
