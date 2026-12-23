export interface WorkspaceStartupMark {
    name: string;
    timeMs: number;
    [key: string]: unknown;
}

export interface WorkspaceStartupStage {
    name: string;
    startTimeMs: number;
    endTimeMs: number;
    durationMs: number;
    error: string | null;
}

export interface WorkspaceStartupProfile {
    stages: WorkspaceStartupStage[];
    marks: WorkspaceStartupMark[];
    scriptModuleStartMs?: number;
}

export function roundStartupTime(value: number): number {
    return Math.round(value * 100) / 100;
}

export function getWorkspaceStartupProfile(): WorkspaceStartupProfile {
    const g = globalThis as typeof globalThis & { __emberDeskStartup?: WorkspaceStartupProfile };
    return g.__emberDeskStartup ??= {
        stages: [],
        marks: [],
    };
}

// The caller owns the global profile and chooses when module-start is marked.
export function createWorkspaceStartupProfile(
    profile: WorkspaceStartupProfile,
    now: () => number = () => performance.now(),
): {
    markStartup: (name: string, details?: Record<string, unknown>) => void;
    measureStartupStage: <T>(name: string, fn: () => Promise<T> | T) => Promise<T>;
} {
    function markStartup(name: string, details: Record<string, unknown> = {}): void {
        profile.marks.push({ name, timeMs: roundStartupTime(now()), ...details });
    }

    function pushStartupStage(name: string, startTimeMs: number, endTimeMs: number, error: string | null = null): void {
        profile.stages.push({
            name,
            startTimeMs: roundStartupTime(startTimeMs),
            endTimeMs: roundStartupTime(endTimeMs),
            durationMs: roundStartupTime(endTimeMs - startTimeMs),
            error,
        });
    }

    async function measureStartupStage<T>(name: string, fn: () => Promise<T> | T): Promise<T> {
        const startTimeMs = now();
        try {
            const result = await fn();
            pushStartupStage(name, startTimeMs, now());
            return result;
        } catch (error) {
            const message = error && typeof error === 'object' && 'message' in error && (error as { message?: unknown }).message != null
                ? String((error as { message: unknown }).message)
                : String(error);
            pushStartupStage(name, startTimeMs, now(), message);
            throw error;
        }
    }

    return { markStartup, measureStartupStage };
}
