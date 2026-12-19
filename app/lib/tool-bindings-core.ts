/**
 * Pure helpers for user-defined tool bindings.
 *
 * Dependency-free on purpose: unit-tested directly in Node and consumed by both
 * server pipeline validation and browser tool-calling / UI wiring.
 */

const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export const DEFAULT_PIPELINE_ACTION = 'if (typeof args.content !== "string" || !args.content.trim()) return ""; return args.content;';

export interface ToolBinding {
    id: string;
    enabled: boolean;
    name: string;
    displayName: string;
    description: string;
    parameters: Record<string, any>;
    actionBody: string;
    formatMessageBody: string;
    stealth: boolean;
}

export function isValidToolName(name: unknown): name is string {
    return typeof name === 'string' && TOOL_NAME_PATTERN.test(name);
}

export function sanitizeToolParameters(raw: unknown): Record<string, any> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { type: 'object', properties: {} };
    }
    return raw as Record<string, any>;
}

function createBindingId(): string {
    return globalThis.crypto?.randomUUID?.() ?? `tb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function normalizeToolBinding(raw: unknown): ToolBinding | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const candidate = raw as Record<string, any>;
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
    if (!isValidToolName(name)) {
        return null;
    }
    return {
        id: typeof candidate.id === 'string' && candidate.id ? candidate.id : createBindingId(),
        enabled: candidate.enabled !== false,
        name,
        displayName: typeof candidate.displayName === 'string' ? candidate.displayName : '',
        description: typeof candidate.description === 'string' ? candidate.description : '',
        parameters: sanitizeToolParameters(candidate.parameters),
        actionBody: typeof candidate.actionBody === 'string' ? candidate.actionBody : '',
        formatMessageBody: typeof candidate.formatMessageBody === 'string' ? candidate.formatMessageBody : '',
        stealth: candidate.stealth === true,
    };
}

export function normalizeToolBindings(list: unknown): ToolBinding[] {
    if (!Array.isArray(list)) {
        return [];
    }

    return list.map(normalizeToolBinding).filter((item): item is ToolBinding => item !== null);
}

export function ensurePipelineToolBindings(
    store: any[],
    names: string[],
    { activate = false, registeredNames = [] }: { activate?: boolean; registeredNames?: string[] } = {},
): boolean {
    let changed = false;
    for (const rawName of names) {
        const name = typeof rawName === 'string' ? rawName.trim() : '';
        if (!isValidToolName(name)) continue;
        const existing = store.find(binding => typeof binding?.name === 'string' && binding.name.trim() === name);
        if (existing) {
            if (activate && (existing.enabled !== true || existing.stealth !== false)) {
                existing.enabled = true;
                existing.stealth = false;
                changed = true;
            }
            continue;
        }
        if (registeredNames.includes(name)) continue;
        store.push(normalizeToolBinding({
            name,
            description: 'Return the model-authored text for this reply pipeline step in content.',
            parameters: { type: 'object', properties: { content: { type: 'string' } }, required: ['content'] },
            actionBody: DEFAULT_PIPELINE_ACTION,
        }));
        changed = true;
    }
    return changed;
}

export function hasEnabledToolBindings(list: unknown): boolean {
    return Array.isArray(list) && list.some(binding => binding?.enabled === true && isValidToolName(binding?.name));
}

const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor as new (...args: string[]) => (...args: any[]) => Promise<any>;

function toErrorPayload(error: unknown): string {
    const message = error && typeof error === 'object' && 'message' in error
        ? (error as { message?: unknown }).message
        : error;
    return JSON.stringify({ ok: false, error: String(message ?? error) });
}

export function createToolAction(actionBody: string): (args?: Record<string, any>) => Promise<any> {
    const source = typeof actionBody === 'string' && actionBody.trim() ? actionBody : 'return { ok: true };';
    let compiled: (args: Record<string, any>) => Promise<any>;
    try {
        compiled = new AsyncFunction('args', source);
    } catch (error) {
        return async () => toErrorPayload(error);
    }
    return async (args) => {
        try {
            return await compiled(args ?? {});
        } catch (error) {
            return toErrorPayload(error);
        }
    };
}

export function createToolFormatMessage(formatMessageBody: string): ((parameters?: Record<string, any>) => Promise<string | null>) | null {
    if (typeof formatMessageBody !== 'string' || !formatMessageBody.trim()) {
        return null;
    }
    let compiled: (parameters: Record<string, any>) => Promise<any>;
    try {
        compiled = new AsyncFunction('parameters', formatMessageBody);
    } catch {
        return async () => null;
    }
    return async (parameters) => {
        try {
            const result = await compiled(parameters ?? {});
            return typeof result === 'string' ? result : JSON.stringify(result);
        } catch {
            return null;
        }
    };
}
