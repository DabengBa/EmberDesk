// Cohesive responsibility module split from attempt-executor.ts.




import { type AttemptRecoveryPorts, type GenerationAttemptInput, runRecoveryAttempts } from './attempt-executor.ts';
import { toSafeString } from '../utils/string.ts';
export function isGenerationResultEmpty<Result>(input: { jsonSchema: unknown; result: Result }, ports: {
    extract(result: Result): string; clean(message: string): string;
}): boolean {
    if (input.jsonSchema) return false;
    if ((input.result as { fromStream?: boolean } | null)?.fromStream) {
        return String(input.result ?? '').trim().length === 0;
    }
    return String(ports.clean(ports.extract(input.result)) ?? '').trim().length === 0;
}

export function preparePromptPolicy(input: {
    preview: boolean; isOpenAI: boolean; dryRun: boolean; type: string; depth: number; warnings: string[];
}, ports: { canUseTools(): boolean; recurseLimit(): number; liveModel(model: string): string; previewModel(model: string): string }) {
    if (input.preview && !input.isOpenAI) {
        return { terminal: { kind: 'prompt-preview-empty', reason: 'unsupported-api', warnings: input.warnings } } as const;
    }
    const canPerformTools = !input.dryRun && ports.canUseTools() && input.depth < ports.recurseLimit();
    const assemblyModel = (model: string) => input.preview ? ports.previewModel(model) : input.type === 'normal' ? ports.liveModel(model) : model;
    return { canPerformTools, assemblyModel } as const;
}

export async function prepareRequestStages<Data, Completion, Summary, Base extends { history: { summarized: Summary } }, World, Preview>(input: {
    type: string; dryRun: boolean; preview: boolean; isOpenAI: boolean; hasPipelineMessages: boolean; forceName: boolean;
}, ports: {
    ownsRun: () => boolean;
    continuation(): Promise<Data | null | undefined>;
    base(): Promise<Base | null | undefined>;
    world(base: Base): Promise<World | null | undefined>;
    assemble(base: Base, world: World, forceName: boolean): Promise<{ generateData: Data; chatCompletion: Completion } | null | undefined>;
    publish(data: Data): Promise<boolean>;
    preview(data: Data, completion: Completion | null, summarized: Summary | never[]): Promise<Preview>;
}): Promise<{ kind: 'dispatch'; data: Data; forceName: boolean } | { kind: 'terminal'; value: Preview | undefined } | null> {
    if (!ports.ownsRun()) return null;
    let data: Data;
    let completion: Completion | null = null;
    let summarized: Summary | never[] = [];
    let forceName = input.forceName;
    if (!input.dryRun && input.type === 'normal' && input.isOpenAI && input.hasPipelineMessages) {
        const continuation = await ports.continuation();
        if (!continuation || !ports.ownsRun()) return null;
        data = continuation;
    } else {
        const base = await ports.base();
        if (!base || !ports.ownsRun()) return null;
        summarized = base.history.summarized;
        forceName = true;
        const world = await ports.world(base);
        if (!world || !ports.ownsRun()) return null;
        const assembled = await ports.assemble(base, world, forceName);
        if (!assembled || !ports.ownsRun()) return null;
        data = assembled.generateData;
        completion = assembled.chatCompletion;
    }
    if (!(await ports.publish(data)) || !ports.ownsRun()) return null;
    if (input.preview) return { kind: 'terminal', value: await ports.preview(data, completion, summarized) };
    if (input.dryRun) return { kind: 'terminal', value: undefined };
    return { kind: 'dispatch', data, forceName };
}

export function prepareAttemptPlan<Command extends { depth: number; capabilities: { autoRecover: boolean } }, Plan>(input: {
    type: string; depth: number; isOpenAI: boolean; hasPipeline: boolean; command: Command;
    trace: { pipelineRun?: unknown; pipelineStep?: unknown };
}, ports: {
    plan(command: Command): Plan; activeRunId(): unknown;
    meta(): { runId: unknown } | null; step(): { tool: unknown } | null; isFallback(): boolean;
}): Plan {
    const continuation = input.depth > 0 && input.type === 'normal' && input.isOpenAI && input.hasPipeline;
    const command = continuation ? { ...input.command, depth: 0, capabilities: { ...input.command.capabilities, autoRecover: true } } : input.command;
    const result = ports.plan(command);
    const meta = input.type === 'normal' ? ports.meta() : null;
    const step = meta ? ports.step() : null;
    if (input.type === 'normal') {
        const active = ports.activeRunId();
        if (active) input.trace.pipelineRun = active;
    }
    if (meta && step) {
        input.trace.pipelineRun = meta.runId;
        if (!ports.isFallback()) input.trace.pipelineStep = step.tool;
    }
    return result;
}

export async function executeGenerationRound<Command extends { depth: number; capabilities: { autoRecover: boolean } }, Attempt extends { status: string; label: string }, Result>(input: {
    type: string; depth: number; isOpenAI: boolean; hasPipeline: boolean; command: Command;
    trace: { pipelineRun?: unknown; pipelineStep?: unknown }; signal?: AbortSignal;
}, ports: AttemptRecoveryPorts<Attempt> & {
    plan(command: Command): { attempts: readonly Attempt[]; shouldAutoRecover: boolean };
    activeRunId(): unknown; meta(): { runId: unknown } | null; step(): { tool: unknown } | null; isFallback(): boolean;
    isCancelled: () => boolean; execute(input: GenerationAttemptInput<Attempt, Result>): Promise<Result>;
    run(attempt: Attempt, index: number, count: number): Promise<Result>;
    successfulMessageId(): number; clearSuccessStatus(id: number): void;
}): Promise<Result> {
    ports.showStop();
    const { attempts, shouldAutoRecover } = prepareAttemptPlan(input, ports);
    return runRecoveryAttempts({ attempts, shouldAutoRecover, signal: input.signal }, {
        ...ports,
        run: (attempt, index) => ports.run(attempt, index, attempts.length),
    });
}

export interface PreviewMessage { role?: string; tool_calls?: unknown }

export interface PreviewCompletion {
    getChatEntries?(): Array<{ identifier?: unknown }>;
    getDroppedEntries?(): unknown[];
}

export async function buildPreviewResult<Body extends { model?: unknown }, Pipeline extends { fallback?: boolean }, Budget>(input: {
    type: string; isOpenAI: boolean; data: { prompt?: PreviewMessage[] } | null; round: number;
    warnings: string[]; pending: { name?: unknown; mes?: unknown } | null; pendingIdentifier: string | null;
    summarized: unknown; completion: PreviewCompletion | null;
}, ports: {
    ownsRun: () => boolean; previewModel(round: number): string;
    build(messages: PreviewMessage[], round: number, model: string | null): Promise<{ generate_data: Body; stream: boolean }>;
    shape(body: Body, round: number): Pipeline | null;
    canUseTools(model: Body['model']): boolean;
    responseTokens(): number; maxPromptTokens(): number;
    budget(completion: PreviewCompletion | null, contextTokens: number, responseTokens: number): { budget: Budget; warning: string | null };
}) {
    if (!ports.ownsRun()) return null;
    const messages = input.data?.prompt;
    if (!Array.isArray(messages)) return { kind: 'prompt-preview-empty', reason: input.isOpenAI ? 'no-active-character' : 'unsupported-api', warnings: input.warnings };
    const model = input.type === 'normal' ? ports.previewModel(input.round) : null;
    const { generate_data: requestBody, stream } = await ports.build(messages, input.round, model);
    if (!ports.ownsRun()) return null;
    const pipeline = ports.shape(requestBody, input.round);
    if (pipeline && !pipeline.fallback && !ports.canUseTools(requestBody.model)) {
        throw new Error(`Reply pipeline: model ${String(requestBody.model)} does not support tools in this provider.`);
    }
    const responseTokens = ports.responseTokens();
    const { budget, warning } = ports.budget(input.completion, ports.maxPromptTokens() + responseTokens, responseTokens);
    const warnings = warning ? [...input.warnings, warning] : input.warnings;
    const entries = input.completion?.getChatEntries?.() ?? [];
    let maxHistoryIndex = 0;
    for (const entry of entries) {
        const match = /^chatHistory-(\d+)$/.exec(toSafeString(entry?.identifier ?? ''));
        if (match) maxHistoryIndex = Math.max(maxHistoryIndex, Number(match[1]));
    }
    return {
        kind: 'prompt-preview', type: input.type, model: requestBody?.model ?? null, stream, request: requestBody,
        entries, dropped: input.completion?.getDroppedEntries?.() ?? [],
        summarized: Array.isArray(input.summarized) ? input.summarized : [], budget, pipeline, warnings,
        pendingMessage: input.pending ? { name: input.pending.name ?? null, mes: input.pending.mes ?? '' } : null,
        pendingEntryIdentifier: input.pending && maxHistoryIndex > 0 ? `chatHistory-${maxHistoryIndex}` : input.pendingIdentifier,
        messagesInContext: messages.filter(message => !message?.tool_calls && ['user', 'assistant', 'tool'].includes(message?.role ?? '')).length,
    };
}

export async function failGeneration(error: unknown, ports: {
    ownsRun: () => boolean; cleanupStopped(): void; reportError(message: string): void;
    endPipeline: () => void; hasRegenerateSnapshot: boolean; isUserStopped(error: unknown): boolean; restore(): Promise<boolean>;
    reportRestore: (restored: boolean) => void; unblock(): void; log(error: unknown): void; clearProcessor(): void;
}): Promise<never> {
    if (!ports.ownsRun()) {
        ports.cleanupStopped();
        throw error;
    }
    const detail = error as { error?: { message?: unknown }; message?: unknown } | null | undefined;
    if (typeof detail?.error?.message === 'string') ports.reportError(detail.error.message);
    else if (toSafeString(detail?.message ?? '').startsWith('Reply pipeline:')) ports.reportError(String(detail?.message));
    ports.endPipeline();
    if (ports.hasRegenerateSnapshot && !ports.isUserStopped(error)) {
        const restored = await ports.restore();
        if (!ports.ownsRun()) throw error;
        ports.reportRestore(restored);
    }
    ports.unblock();
    ports.log(error);
    ports.clearProcessor();
    throw error;
}

export interface WorldInfoStoryInput {
    messages: string[]; quietPrompt: string | null | undefined; maxContext: number; dryRun: boolean; skipWIAN: boolean;
    description: string; system: string; characterDepthPrompt: string; creatorNotes: string; scenario: string;
    character: string; user: string;
}

export interface WorldInfoStoryPorts<WorldInfo> {
    quiet(value: string): unknown;
    ownsRun?(): boolean;
    currentQuiet?(): unknown;
    clearQuiet?(token: unknown): void;
    scan(messages: string[], maxContext: number, dryRun: boolean, global: { characterDescription: string; characterDepthPrompt: string; creatorNotes: string; scenario: string; trigger: 'normal' }): Promise<{ worldInfo: WorldInfo; worldInfoBefore: string; worldInfoAfter: string; worldInfoDepth?: { entries: string[]; depth: number; role: number | string }[] }>;
    flush(): void;
    inject: (text: string, depth: number, role: number | string) => void;
    anchor(kind: 'before' | 'after'): Promise<string>;
    render(params: { description: string; system: string; char: string; user: string; wiBefore: string; wiAfter: string; loreBefore: string; loreAfter: string; anchorBefore: string; anchorAfter: string; scenario: string; mesExamples: string; mesExamplesRaw: string }): string;
    clearStory(): void;
}

export async function assembleWorldInfoStory<WorldInfo>(input: WorldInfoStoryInput, ports: WorldInfoStoryPorts<WorldInfo>): Promise<{ worldInfo: WorldInfo; storyString: string; beforeScenarioAnchor: string; afterScenarioAnchor: string } | null> {
    if (ports.ownsRun && !ports.ownsRun()) return null;
    const quietToken = ports.quiet(input.quietPrompt || '');
    const { worldInfo, worldInfoBefore, worldInfoAfter, worldInfoDepth } = await ports.scan([...input.messages].reverse(), input.maxContext, input.dryRun, {
        characterDescription: input.description, characterDepthPrompt: input.characterDepthPrompt,
        creatorNotes: input.creatorNotes, scenario: input.scenario, trigger: 'normal',
    });
    if (ports.ownsRun && !ports.ownsRun()) {
        if (!ports.currentQuiet || ports.currentQuiet() === quietToken) ports.clearQuiet?.(quietToken);
        return null;
    }
    ports.quiet('');
    if (ports.ownsRun && !ports.ownsRun()) return null;
    if (input.skipWIAN !== true) {
        ports.flush();
        if (ports.ownsRun && !ports.ownsRun()) return null;
        if (Array.isArray(worldInfoDepth)) {
            for (const entry of worldInfoDepth) {
                ports.inject(entry.entries.join('\n'), entry.depth, entry.role);
                if (ports.ownsRun && !ports.ownsRun()) return null;
            }
        }
    }
    const before = await ports.anchor('before');
    if (ports.ownsRun && !ports.ownsRun()) return null;
    const after = await ports.anchor('after');
    if (ports.ownsRun && !ports.ownsRun()) return null;
    const storyString = ports.render({
        description: input.description, system: input.system, char: input.character, user: input.user,
        wiBefore: worldInfoBefore, wiAfter: worldInfoAfter, loreBefore: worldInfoBefore, loreAfter: worldInfoAfter,
        anchorBefore: before.trim(), anchorAfter: after.trim(), scenario: input.scenario, mesExamples: '', mesExamplesRaw: '',
    });
    if (ports.ownsRun && !ports.ownsRun()) return null;
    ports.clearStory();
    return { worldInfo, storyString, beforeScenarioAnchor: before, afterScenarioAnchor: after };
}

export async function assembleUserInput<Message>(input: {
    text: string; type: string | undefined; bias: string; automatic: boolean; dryRun: boolean;
    depth: number; regenerate: boolean; preview: boolean; isOpenAI: boolean;
}, ports: {
    hasAttachment(): boolean; removeMacros(text: string): string; emptyText(): string;
    sendSystem(bias: string): void; sendUser(text: string, bias: string): Promise<unknown>;
    buildUser(text: string, bias: string): Promise<Message>; isStale(): boolean;
}): Promise<{ pending: Message | null; warnings: string[] } | null> {
    const { text, type, bias, automatic, dryRun, depth, regenerate, preview, isOpenAI } = input;
    if ((text !== '' || (ports.hasAttachment() && type !== 'quiet')) && !automatic && type !== 'quiet' && !dryRun && !depth && !regenerate) {
        if (bias && !ports.removeMacros(text)) ports.sendSystem(bias);
        else await ports.sendUser(text, bias);
    } else if (text === '' && !automatic && !dryRun && !regenerate && (type === undefined || type === 'normal') && isOpenAI && ports.emptyText().trim().length > 0 && !depth) {
        await ports.sendUser(ports.emptyText().trim(), bias);
    }
    if (ports.isStale()) return null;
    const warnings: string[] = [];
    let pending: Message | null = null;
    if (preview) {
        const wantsUser = (text !== '' || ports.hasAttachment()) && !automatic && type !== 'quiet';
        const wantsEmpty = !wantsUser && text === '' && !automatic && type === 'normal' && isOpenAI && ports.emptyText().trim().length > 0;

        if (ports.hasAttachment()) warnings.push('pending-attachment');
        if (wantsUser) {
            if (bias && !ports.removeMacros(text)) warnings.push('bias-only-system');
            else pending = await ports.buildUser(text, bias);
        } else if (wantsEmpty) pending = await ports.buildUser(ports.emptyText().trim(), bias);
    }
    return { pending, warnings };
}

export async function prepareGenerationEntry(input: { dryRun: boolean; executeCommands: boolean }, ports: {
    unshallow(): Promise<unknown>; emitStarted(): Promise<unknown>; commands(): Promise<unknown>;
    emitAfterCommands(): Promise<unknown>; ping(): Promise<boolean>; isStale(): boolean;
    unblock: () => void; serverUnreachable(): never; markTainted(): void;
}): Promise<boolean> {
    await ports.unshallow();
    if (ports.isStale()) return false;
    await ports.emitStarted();
    if (ports.isStale()) return false;
    if (input.executeCommands) {
        const interrupted = await ports.commands();
        if (ports.isStale()) return false;
        if (interrupted) {
            ports.unblock();
            return false;
        }
    }
    await ports.emitAfterCommands();
    if (ports.isStale()) return false;
    if (!input.dryRun) {
        const pingResult = await ports.ping();
        if (ports.isStale()) return false;
        if (!pingResult) {
            ports.unblock();
            ports.serverUnreachable();
        }
        ports.markTainted();
    }
    return true;
}
