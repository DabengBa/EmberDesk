export function roundStartupTime(value) {
    return Math.round(value * 100) / 100;
}

export function getWorkspaceStartupProfile() {
    return globalThis.__emberDeskStartup ??= {
        stages: [],
        marks: [],
    };
}

// The caller owns the global profile and chooses when module-start is marked.
export function createWorkspaceStartupProfile(profile, now = () => performance.now()) {
    function markStartup(name, details = {}) {
        profile.marks.push({ name, timeMs: roundStartupTime(now()), ...details });
    }

    function pushStartupStage(name, startTimeMs, endTimeMs, error = null) {
        profile.stages.push({
            name,
            startTimeMs: roundStartupTime(startTimeMs),
            endTimeMs: roundStartupTime(endTimeMs),
            durationMs: roundStartupTime(endTimeMs - startTimeMs),
            error,
        });
    }

    async function measureStartupStage(name, fn) {
        const startTimeMs = now();
        try {
            const result = await fn();
            pushStartupStage(name, startTimeMs, now());
            return result;
        } catch (error) {
            pushStartupStage(name, startTimeMs, now(), String(error?.message ?? error));
            throw error;
        }
    }

    return { markStartup, measureStartupStage };
}
