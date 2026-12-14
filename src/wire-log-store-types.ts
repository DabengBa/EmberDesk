/** Shared types for wire log storage modules. */
export type WireLogContext = {
    type?: string; model?: string; source?: string; chatId?: string; chatName?: string; charName?: string;
    pipelineRun?: string; pipelineStep?: string; regenerate?: boolean;
};

export type WireLogResponse = {
    status: number | null | undefined; statusText: string; headers: Record<string, string>;
    streamed: boolean; body: unknown; usage: unknown; bytes: number; truncated: boolean;
    durationMs: number | undefined; ttftMs: number | null; chunks: number | null;
};

export type WireRecord = {
    id: string; ts: number; status: string;
    request: { url: string; method: string; headers: Record<string, string>; body: unknown;
        bytes: number; truncated: boolean; messageCount: number; toolCount: number; skeleton?: WireMessageShape[] };
    response: WireLogResponse | null;
    error: { message: string; code: string | null } | null;
    context: WireLogContext;
};

export type WireMessageShape = { role: string; call: boolean; receipt: boolean; messageExtensions: boolean; origin?: number;
    calls: { name: string; origin: number; extensions: boolean; signature: boolean }[] };

export type RecordInput = { url: string; headers: Record<string, unknown>; body: unknown;
    context?: unknown; redact?: string[]; maxFileBytes?: number };
export type ListOptions = { date?: string; status?: string; type?: string; chatId?: string; limit?: number };
export type RetentionOptions = { retentionDays?: number; now?: Date };
