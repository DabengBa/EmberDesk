// Cohesive responsibility module split from attempt-executor.ts.




import type { GenerationAttemptInput, GenerationContextIdentity } from './attempt-executor.ts';
export interface GenerationTransportAttempt<Trace, Schema, Fallback> {
    type: string;
    isOpenAI: boolean;
    canPerformTools?: boolean;
    depth?: number;
    attempt: { fallbackProvider: Fallback };
    index: number;
    attemptCount: number;
    jsonSchema: Schema;
    trace: Trace;
}

export interface GenerationTransportContext<Trace, Schema, Fallback> {
    attemptModel: string;
    intermediate: boolean;
    fallback: boolean;
    requestOptions: { jsonSchema: Schema; fallbackProvider: Fallback; model: string; trace: Trace };
}

export interface GenerationTransportPorts<Trace, Schema, Fallback, Response, StreamResult, Generator, StreamText, Processor> {
    ownsRun: () => boolean;
    presetModel(): string;
    fallbackModel(): string | null;
    pipelineModel(model: string, options: { fallbackModel: string | null }): string;
    setAttemptModel(model: string): void;
    canPerformTools(model: string): boolean;
    recurseLimit?(): number;
    setCanPerformTools(value: boolean): void;
    isOpenAIStreaming(model: string, type: string): boolean;
    isStreaming(): boolean;
    createStream(context: GenerationTransportContext<Trace, Schema, Fallback>): Processor;
    ownsStream?(processor: Processor): boolean;
    sendStream(options: GenerationTransportContext<Trace, Schema, Fallback>['requestOptions']): Promise<Generator>;
    setStreamGenerator(generator: Generator, processor: Processor): void;
    consumeStream(processor: Processor): Promise<StreamText>;
    streamAborted(processor: Processor): boolean;
    finishStream(context: GenerationTransportContext<Trace, Schema, Fallback>, text: StreamText, processor: Processor): Promise<StreamResult>;
    send: (options: GenerationTransportContext<Trace, Schema, Fallback>['requestOptions']) => Promise<Response>;
    hasToolCalls(response: Response): boolean;
    assertAllowed(): void;
    isEmpty(response: Response): boolean;
    emptyFailure(): Error;
}

export interface GenerationLease {
    readonly runId: number;
    owns(): boolean;
    setSignal(signal: AbortSignal | undefined): void;
    cancel: () => void;
}

export interface GenerationRunInput<Result> {
    foreground: boolean;
    signal?: AbortSignal;
    execute: (lease: GenerationLease) => Promise<Result>;
    onComplete?: (result: NonNullable<Result>, ownsRun: () => boolean) => Promise<void>;
}

export interface RegenerateRestorePorts {
    commit(): void;
    save(ownsRestore: () => boolean): Promise<unknown>;
    render(): Promise<unknown>;
    scroll(): void;
}

export interface OwnedGenerationStreamState {
    result: string;
    messageId: number;
    isStopped: boolean;
    isFinished: boolean;
    abortController: AbortController;
    firstMessageText: string;
    timeStarted: Date;
    timeToFirstToken: number | null;
    createdAt: Date;
    toolCalls: unknown[];
    images: string[];
    reasoningSignature: string | null;
    suppressErrorRecovery: boolean;
    isFinalizing: boolean;
    observedTokenCount: number;
    observedChunkCount: number;
    fromFallbackAttempt: boolean;
}

export function createStreamState(timeStarted: Date): OwnedGenerationStreamState {
    return {
        result: '', messageId: -1, isStopped: false, isFinished: false,
        abortController: new AbortController(), firstMessageText: '...', timeStarted,
        timeToFirstToken: null, createdAt: new Date(), toolCalls: [], images: [],
        reasoningSignature: null, suppressErrorRecovery: false, isFinalizing: false,
        observedTokenCount: 0, observedChunkCount: 0, fromFallbackAttempt: false,
    };
}

export function initializeAttemptStream<Stream extends { suppressErrorRecovery: boolean; fromFallbackAttempt: boolean; messageId: number }>(
    input: { intermediate: boolean; fallback: boolean; recoveryMessageId: number | null }, create: () => Stream,
): Stream {
    const stream = create();
    stream.suppressErrorRecovery = input.intermediate;
    stream.fromFallbackAttempt = input.fallback;
    if (input.recoveryMessageId !== null && input.recoveryMessageId >= 0) stream.messageId = input.recoveryMessageId;
    return stream;
}

export function stopStream(stream: OwnedGenerationStreamState): void {
    stream.abortController.abort();
    stream.isStopped = true;
    stream.isFinalizing = false;
    stream.isFinished = true;
}

export interface RecoveryStatePorts {
    ownsRun: () => boolean;
    isRecoveryMessage: (id: number | null) => boolean;
    createMessage(): Promise<number | { messageId: number; identity: object }>;
    identityAt?(id: number): object | undefined;
    indexOfIdentity?(identity: object): number;
}

export function createDispatchState<Processor, Pipeline>(input: {
    type: string; depth: number; canPerformTools: boolean; pipeline: Pipeline;
}, ports: { ownsRun(): boolean; currentProcessor(): Processor | null | undefined }) {
    return {
        type: input.type,
        depth: input.depth,
        canPerformTools: input.canPerformTools,
        pipeline: input.pipeline,
        processor: null as Processor | null,
        nextDepth(): number { return ++this.depth; },
        ownsStream(processor: Processor): boolean {
            return processor != null && ports.ownsRun() && this.processor === processor && ports.currentProcessor() === processor;
        },
        ownsCleanup(): boolean {
            const current = ports.currentProcessor();
            return ports.ownsRun() && (!this.processor || !current || current === this.processor);
        },
        cancelled(): boolean { return !this.ownsCleanup(); },
    };
}

export function createRecoveryState(ports: RecoveryStatePorts) {
    let identity: object | undefined;
    let storedId: number | null = null;
    return {
        get messageId(): number | null {
            if (!identity || !ports.indexOfIdentity) return storedId;
            const index = ports.indexOfIdentity(identity);
            return index < 0 ? null : index;
        },
        set messageId(id: number | null) {
            storedId = id;
            identity = id === null ? undefined : ports.identityAt?.(id);
        },
        get hasIdentity(): boolean { return Boolean(identity); },
        async ensure(candidate: number | null = null): Promise<number | null> {
            if (!ports.ownsRun()) return null;
            if (identity) {
                const current = this.messageId;
                if (current === null) throw new Error('Generation recovery message is no longer available.');
                return current;
            }
            if (ports.isRecoveryMessage(candidate)) {
                this.messageId = candidate;
                return this.messageId;
            }
            if (ports.isRecoveryMessage(this.messageId)) return this.messageId;
            const created = await ports.createMessage();
            if (!ports.ownsRun()) return null;
            if (typeof created === 'number') this.messageId = created;
            else { storedId = created.messageId; identity = created.identity; }
            if (this.messageId === null) throw new Error('Generation recovery message is no longer available.');
            return this.messageId;
        },
    };
}

export interface AttemptRecoveryPorts<_Attempt> {
    recovery: { messageId: number | null; readonly hasIdentity?: boolean; ensure(candidate: number | null): Promise<unknown> };
    ownsRun: () => boolean;
    processorMessageId(): number | null | undefined;
    decideFailure(input: { shouldAutoRecover: boolean; failure: unknown; isIntermediateAttempt: boolean }): { action: string; shouldRestoreAttemptMessage?: boolean; shouldShowFailureRecovery?: boolean };
    clearProcessor(): void;
    clearMessage(id: number | null): void;
    showStatus(id: number | null, status: string, kind: 'fallback' | 'primary'): void;
    deactivate(): void;
    showStop(): void;
    isRecoveryMessage: (id: number | null) => boolean;
    clearStatus(id: number | null): void;
    showFailure(id: number | null): void;
}

export function createAttemptRecoveryController<Attempt extends { status: string; label: string }>(input: { shouldAutoRecover: boolean; attemptCount: number }, ports: AttemptRecoveryPorts<Attempt>) {
    const { recovery } = ports;
    async function ensure(candidate: number | null) {
        await recovery.ensure(candidate);
        if (!ports.ownsRun()) throw new Error('Generation was aborted.');
    }
    return {
        prepareRetryAttempt: async (attempt: Attempt, index: number): Promise<void> => {
            if (index <= 0) return;
            await ensure(recovery.messageId);
            ports.clearMessage(recovery.messageId);
            ports.showStatus(recovery.messageId, attempt.status, attempt.label === 'fallback' ? 'fallback' : 'primary');
            ports.deactivate();
            ports.showStop();
        },
        handleAttemptFailure: async (exception: unknown, attempt: Attempt, index: number): Promise<{ action: 'retry' | 'throw'; exception: unknown; attempt: Attempt }> => {
            if (recovery.hasIdentity && recovery.messageId === null) throw new Error('Generation recovery message is no longer available.');
            const errorMessageId = typeof exception === 'object' && exception !== null && 'messageId' in exception ? (exception as { messageId?: number | null }).messageId : null;
            const candidate = errorMessageId ?? ports.processorMessageId() ?? recovery.messageId;
            const decision = ports.decideFailure({ shouldAutoRecover: input.shouldAutoRecover, failure: exception, isIntermediateAttempt: index < input.attemptCount - 1 });
            ports.clearProcessor();
            if (decision.action !== 'retry') {
                if (decision.shouldRestoreAttemptMessage) {
                    await ensure(candidate);
                    ports.clearMessage(recovery.messageId);
                } else if (!recovery.hasIdentity && ports.isRecoveryMessage(candidate)) {
                    recovery.messageId = candidate;
                }
                ports.clearStatus(recovery.messageId);
                if (decision.shouldShowFailureRecovery && ports.isRecoveryMessage(recovery.messageId)) ports.showFailure(recovery.messageId);
                return { action: 'throw', exception, attempt };
            }
            await ensure(candidate);
            ports.clearMessage(recovery.messageId);
            return { action: 'retry', exception, attempt };
        },
    };
}

export async function runRecoveryAttempts<Attempt extends { status: string; label: string }, Result>(input: {
    attempts: readonly Attempt[]; shouldAutoRecover: boolean; signal?: AbortSignal;
}, ports: AttemptRecoveryPorts<Attempt> & {
    isCancelled: () => boolean; execute(input: GenerationAttemptInput<Attempt, Result>): Promise<Result>;
    run(attempt: Attempt, index: number): Promise<Result>; successfulMessageId(): number;
    clearSuccessStatus(id: number): void;
}): Promise<Result> {
    const controller = createAttemptRecoveryController({ shouldAutoRecover: input.shouldAutoRecover, attemptCount: input.attempts.length }, ports);
    return ports.execute({
        attempts: input.attempts, signal: input.signal, isCancelled: ports.isCancelled,
        prepareRetryAttempt: controller.prepareRetryAttempt,
        async runAttempt(attempt, index) {
            const result = await ports.run(attempt, index);
            if (!ports.ownsRun()) throw new Error('Generation was aborted.');
            if (ports.recovery.hasIdentity && ports.recovery.messageId === null) throw new Error('Generation recovery message is no longer available.');
            ports.clearSuccessStatus(ports.recovery.messageId ?? ports.successfulMessageId());
            return result;
        },
        handleFailure: controller.handleAttemptFailure,
    });
}

export function cleanupStoppedGeneration(input: {
    aborted: boolean; expected: GenerationContextIdentity; current: GenerationContextIdentity;
    processor: unknown; expectedProcessor: unknown; pipeline: unknown; expectedPipeline: unknown;
}, ports: { endPipeline(): void; unblock(): void; clearProcessor(): void }): boolean {
    if (!input.aborted || input.current.chatId !== input.expected.chatId
        || input.current.chatReference !== input.expected.chatReference || input.current.contextRevision !== input.expected.contextRevision
        || input.processor !== input.expectedProcessor || input.pipeline !== input.expectedPipeline) return false;
    ports.endPipeline();
    ports.unblock();
    ports.clearProcessor();
    return true;
}

export const previewPromptOwners = new WeakMap<Record<string, unknown>, Map<string, PreviewPromptChange>>();

export const absentPrompt = Symbol('absent prompt');

export type PromptValue = unknown;

export interface PreviewPromptChange { value: PromptValue; previous: PromptValue; parent?: PreviewPromptChange; finished: boolean; properties: PreviewProperties | null }

export interface PreviewProperties { nodes: Map<object, PropertyDescriptorMap>; safe: boolean }

export function previewPromptProperties(value: unknown): PreviewProperties | null {
    if (!value || typeof value !== 'object') return null;
    const nodes = new Map<object, PropertyDescriptorMap>();
    const pending: object[] = [value];
    try {
        while (pending.length) {
            const object = pending.pop()!;
            if (nodes.has(object)) continue;
            const prototype = Object.getPrototypeOf(object);
            if (prototype !== Object.prototype && prototype !== null && prototype !== Array.prototype) return { nodes, safe: false };
            if (nodes.size >= 10000) return { nodes, safe: false };
            const properties = Object.getOwnPropertyDescriptors(object);
            nodes.set(object, properties);
            for (const key of Reflect.ownKeys(properties)) {
                const descriptor = Reflect.get(properties, key) as PropertyDescriptor;
                if (descriptor.get || descriptor.set) return { nodes, safe: false };
                if (descriptor.value && typeof descriptor.value === 'object') pending.push(descriptor.value);
            }
        }
        return { nodes, safe: true };
    } catch {
        return { nodes, safe: false };
    }
}

export function previewPromptPropertiesMatch(value: unknown, expected: PreviewProperties | null): boolean {
    if (!expected) return true;
    if (!expected.safe || !value || typeof value !== 'object') return false;
    try {
        for (const [object, properties] of expected.nodes) {
            const current = Object.getOwnPropertyDescriptors(object);
            const keys = Reflect.ownKeys(properties);
            if (keys.length !== Reflect.ownKeys(current).length) return false;
            if (!keys.every(key => {
                const a = Reflect.get(properties, key) as PropertyDescriptor | undefined;
                const b = Reflect.get(current, key) as PropertyDescriptor | undefined;
                return !!a && !!b && Object.is(a.value, b.value) && a.get === b.get && a.set === b.set
                    && a.enumerable === b.enumerable && a.configurable === b.configurable && a.writable === b.writable;
            })) return false;
        }
        return true;
    } catch { return false; }
}

export async function withPreviewPromptSnapshot<Result>(ports: {
    prompts(): Record<string, unknown>; execute(scope: { mutate<T>(work: () => T): T }): Promise<Result>; ownsRun?: () => boolean;
}): Promise<Result> {
    const changes: Array<{ prompts: Record<string, unknown>; key: string; record: PreviewPromptChange }> = [];
    const read = (prompts: Record<string, unknown>, key: string): PromptValue => Object.hasOwn(prompts, key) ? prompts[key] : absentPrompt;
    const scope = {
        mutate<T>(work: () => T): T {
            const prompts = ports.prompts();
            const before = { ...prompts };
            try { return work(); } finally {
                let owners = previewPromptOwners.get(prompts);
                if (!owners) { owners = new Map(); previewPromptOwners.set(prompts, owners); }
                for (const key of new Set([...Object.keys(before), ...Object.keys(prompts)])) {
                    const previous = read(before, key);
                    const value = read(prompts, key);
                    if (previous === value) continue;
                    const priorOwner = owners.get(key);
                    const record: PreviewPromptChange = { value, previous, parent: priorOwner?.value === previous ? priorOwner : undefined, finished: false, properties: previewPromptProperties(value) };
                    owners.set(key, record);
                    changes.push({ prompts, key, record });
                }
            }
        },
    };
    try {
        return await ports.execute(scope);
    } finally {
        for (const { prompts, key, record } of changes.reverse()) {
            record.finished = true;
            const owners = previewPromptOwners.get(prompts)!;
            if (owners.get(key) !== record) continue;
            if (read(prompts, key) !== record.value || !previewPromptPropertiesMatch(record.value, record.properties)) {
                owners.delete(key);
                continue;
            }
            let previous = record.previous;
            let parent = record.parent;
            while (parent?.finished) { previous = parent.previous; parent = parent.parent; }
            if (previous === absentPrompt) delete prompts[key];
            else prompts[key] = previous;
            if (parent) owners.set(key, parent);
            else owners.delete(key);
        }
    }
}
