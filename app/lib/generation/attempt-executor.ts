import { createDispatchState, createRecoveryState, createStreamState, initializeAttemptStream, stopStream, cleanupStoppedGeneration, createAttemptRecoveryController, runRecoveryAttempts, withPreviewPromptSnapshot } from './attempt-executor-recovery.ts';
import type { GenerationLease, GenerationRunInput, GenerationTransportAttempt, GenerationTransportPorts, RegenerateRestorePorts } from './attempt-executor-recovery.ts';
import { isGenerationResultEmpty, preparePromptPolicy, prepareRequestStages, prepareAttemptPlan, executeGenerationRound, buildPreviewResult, failGeneration, assembleWorldInfoStory, assembleUserInput, prepareGenerationEntry } from './attempt-executor-composition.ts';
import { createPromptContext, prepareGenerationBase, prepareGenerationFoundation, prepareOwnedGeneration, runOwnedRequest, assembleRequestPrompt, assemblePromptContent, formatPromptHistory, modifyLastPromptLine, buildTextPromptMessages, prepareTextPrompt, combinePrompt, assemblePromptHistory } from './attempt-executor-owned.ts';
import { finishStreamAttempt } from './attempt-executor-prompts.ts';
import { completeGenerationResponse, generateStream, finalizePipelineReply } from './attempt-executor-finalization.ts';
import { startStreamMessage, progressStreamMessage, finalizeStreamMessage, finishStreamMessage, errorStreamMessage } from './attempt-executor-stream.ts';
import type { GenerationResponseInput, GenerationResponsePorts } from './attempt-executor-finalization.ts';
import { createRequestScopeRunner } from './attempt-executor-scope.ts';
import type { CompletedStreamProcessor, StreamAttemptPorts } from './attempt-executor-prompts.ts';
import { prepareGenerationEnvelope, derivePreviewBudget, runGenerationEntry, runQuietGeneration, canRegenerateLastReply, collectRegenerateTurn, findRegenerateTurnStart, isRegenerateRemovableMessage, isUserStoppedGenerationError } from './shared-state.ts';
export { createRequestScopeRunner } from './attempt-executor-scope.ts';
export { createStreamState, initializeAttemptStream, stopStream, createDispatchState, createRecoveryState, createAttemptRecoveryController, runRecoveryAttempts, cleanupStoppedGeneration, previewPromptOwners, absentPrompt, previewPromptProperties, previewPromptPropertiesMatch, withPreviewPromptSnapshot } from './attempt-executor-recovery.ts';
export type { GenerationTransportAttempt, GenerationTransportContext, GenerationTransportPorts, GenerationLease, GenerationRunInput, RegenerateRestorePorts, OwnedGenerationStreamState, RecoveryStatePorts, AttemptRecoveryPorts, PromptValue, PreviewPromptChange, PreviewProperties } from './attempt-executor-recovery.ts';
export { finishStreamAttempt } from './attempt-executor-prompts.ts';
export type { CompletedStreamProcessor, StreamAttemptPorts } from './attempt-executor-prompts.ts';
export { isGenerationResultEmpty, preparePromptPolicy, prepareRequestStages, prepareAttemptPlan, executeGenerationRound, buildPreviewResult, failGeneration, assembleWorldInfoStory, assembleUserInput, prepareGenerationEntry } from './attempt-executor-composition.ts';
export type { PreviewMessage, PreviewCompletion, WorldInfoStoryInput, WorldInfoStoryPorts } from './attempt-executor-composition.ts';
export { clonePromptData, createPromptContext, prepareGenerationBase, prepareGenerationFoundation, prepareOwnedGeneration, runOwnedRequest, assembleRequestPrompt, assemblePromptContent, formatPromptHistory, modifyLastPromptLine, buildTextPromptMessages, prepareTextPrompt, combinePrompt, assemblePromptHistory } from './attempt-executor-owned.ts';
export type { CorePromptMessage, PromptContentInput, PromptContentRequest, PromptSegment, PromptTail, CombinedPromptInput, CombinedPromptEvent, PromptHistoryMessage } from './attempt-executor-owned.ts';
export { ownsStream, syncStreamMessage, startStreamMessage, progressStreamMessage, finalizeStreamMessage, finishStreamMessage, errorStreamMessage } from './attempt-executor-stream.ts';
export { finalizePipelineReply, completeGenerationResponse, generateStream } from './attempt-executor-finalization.ts';
export type { StreamMessage, StreamMessagePorts, StreamMessageSession } from './attempt-executor-stream.ts';
export type { GenerationResponseReply, PipelineFinalInput, PipelineFinalPorts, GenerationResponsePorts, GenerationResponseInput, GenerationStreamState, GenerationStreamPorts } from './attempt-executor-finalization.ts';
export interface GenerationAttemptInput<Attempt, Result> {
    attempts?: readonly Attempt[];
    prepareRetryAttempt?: (attempt: Attempt, index: number) => Promise<unknown>;
    runAttempt: (attempt: Attempt, index: number) => Promise<Result>;
    handleFailure: (exception: unknown, attempt: Attempt, index: number) => Promise<{ action?: string; exception?: unknown } | null | undefined>;
    signal?: AbortSignal;
    isCancelled?: () => boolean;
}
export interface GenerationContextIdentity {
    chatId: unknown;
    chatReference?: unknown;
    contextRevision: number;
}
export interface GenerationSubmissionState {
    composerSubmission: { contextKey: unknown; contextRevision: number } | null;
    dryRun: boolean;
    submittedChat: unknown;
    currentChat: unknown;
    current: { contextKey: unknown; contextRevision: number } | null;
    ownsRun: boolean;
    submissionAborted: boolean;
    externalAborted: boolean;
}
export interface PromptHistoryInput {
    messages: Array<string | undefined>;
    injectedIndices: number[];
    initialTokens: number;
    maxContext: number;
    isOpenAI: boolean;
}
export async function selectPromptHistory(input: PromptHistoryInput, count: (text: string) => Promise<number>): Promise<{ messages: string[]; injectedIndices: number[] }> {
    const selected: Array<string | undefined> = Array.from({ length: input.messages.length });
    let tokens = input.initialTokens;
    if (!input.isOpenAI) {
        for (const index of input.injectedIndices) {
            const item = input.messages[index];
            if (typeof item !== 'string') continue;
            tokens += await count(item.replace(/\r/gm, ''));
            if (!(tokens < input.maxContext)) break;
            selected[index] = item;
        }
        for (let index = 0; index < input.messages.length; index++) {
            if (selected[index] !== undefined) continue;
            const item = input.messages[index];
            if (typeof item !== 'string') continue;
            tokens += await count(item.replace(/\r/gm, ''));
            if (!(tokens < input.maxContext)) break;
            selected[index] = item;
        }
    }
    const messages: string[] = [];
    const injectedIndices: number[] = [];
    for (let index = 0; index < selected.length; index++) {
        const item = selected[index];
        if (item !== undefined) {
            messages.push(item);
            if (input.injectedIndices.includes(index)) injectedIndices.push(messages.length - 1);
        }
    }
    return { messages, injectedIndices };
}
export interface OpenAIRequestInput<Request> {
    type: string;
    isPreview: boolean;
    round: number;
    dryRun: boolean;
    request: Request;
}
export interface OpenAIRequestPorts<Request, Step, Prompt, Completion> {
    getRunnablePipeline(): { steps: Step[] } | null | undefined;
    getPresetModel(): string;
    previewTag(round: number): unknown;
    previewModel(model: string, round: number): string;
    liveModel(model: string): string;
    liveTag(type: string): unknown;
    prepare(request: Request & {
        assemblyModel: string | null;
        pipelineStepModel: string | null;
        pipelineStepTag: unknown;
        pipelinePreviewBase: { step: Step; total: number; tag: unknown; model: string } | null;
        pipelineHistory: boolean;
    }, dryRun: boolean, options: { squash: true | null; bookkeep: boolean }): Promise<readonly [Prompt, unknown, Completion?]>;
}
export async function assembleOpenAIRequest<Request, Step, Prompt, Completion>(input: OpenAIRequestInput<Request>, ports: OpenAIRequestPorts<Request, Step, Prompt, Completion>) {
    const { type, isPreview, round, dryRun } = input;
    const pipeline = isPreview && type === 'normal' ? ports.getRunnablePipeline() : null;
    const pipelinePreviewBase = pipeline ? {
        step: pipeline.steps[0], total: pipeline.steps.length,
        tag: ports.previewTag(0), model: ports.previewModel(ports.getPresetModel(), 0),
    } : null;
    const [prompt, , chatCompletion] = await ports.prepare({
        ...input.request,
        assemblyModel: isPreview ? ports.previewModel(ports.getPresetModel(), 0) : type === 'normal' ? ports.liveModel(ports.getPresetModel()) : null,
        pipelineStepModel: isPreview ? ports.previewModel(ports.getPresetModel(), round) : type === 'normal' ? ports.liveModel(ports.getPresetModel()) : null,
        pipelineStepTag: isPreview ? ports.previewTag(round) : ports.liveTag(type),
        pipelinePreviewBase,
        pipelineHistory: isPreview && !!ports.previewTag(0),
    }, dryRun, { squash: isPreview ? true : null, bookkeep: !isPreview });
    return { generateData: { prompt }, chatCompletion: chatCompletion ?? null };
}
export async function preparePipelineContinuation<Prompt>(ports: {
    ownsRun: () => boolean; prepare(): Promise<readonly [Prompt, ...unknown[]]>;
}): Promise<{ prompt: Prompt } | null> {
    if (!ports.ownsRun()) return null;
    const [prompt] = await ports.prepare();
    return ports.ownsRun() ? { prompt } : null;
}
export async function publishGenerationData<Data>(data: Data, dryRun: boolean, ports: {
    ownsRun: () => boolean; emit(data: Data, dryRun: boolean): Promise<unknown>;
}): Promise<boolean> {
    if (!ports.ownsRun()) return false;
    await ports.emit(data, dryRun);
    return ports.ownsRun();
}
export function isSubmissionStale(input: GenerationSubmissionState): boolean {
    const submitted = input.composerSubmission;
    if (!submitted || input.dryRun) return !input.ownsRun;
    return input.currentChat !== input.submittedChat || input.current?.contextKey !== submitted.contextKey
        || input.current?.contextRevision !== submitted.contextRevision || input.submissionAborted || input.externalAborted;
}
export function cancelStaleSubmission(input: GenerationSubmissionState, unblock: () => void): boolean {
    const stale = isSubmissionStale(input);
    if (stale && input.composerSubmission && !input.dryRun) unblock();
    return stale;
}
export function createRequestEntry<Submission>(input: {
    type: string; dryRun: boolean; depth: number; preview: unknown; regenerate: boolean;
    signal?: AbortSignal; composerSubmission?: Submission;
}, ports: {
    getController(): AbortController | null | undefined; setController(controller: AbortController): void;
    getComposer(): Submission; setSignal(signal: AbortSignal | undefined): void;
}) {
    const isPreview = Boolean(input.preview && typeof input.preview === 'object');
    const dryRun = isPreview || input.dryRun;
    const isRegenerate = input.regenerate === true && input.type === 'normal' && !input.depth && !dryRun;
    const composerSubmission = input.type !== 'quiet' && !input.depth && !isRegenerate && (!dryRun || isPreview)
        ? input.composerSubmission ?? ports.getComposer() : null;
    let controller = ports.getController();
    if (!isPreview && !(controller && input.signal)) {
        controller = new AbortController();
        ports.setController(controller);
    }
    const submissionSignal = controller?.signal;
    ports.setSignal(submissionSignal);
    const executeCommands = input.type !== 'quiet' && !input.depth && !dryRun && !isRegenerate;
    return { isPreview, dryRun, isRegenerate, composerSubmission, submissionSignal, executeCommands };
}
export function prepareComposer<Submission extends { value: string }>(input: {
    type: string; depth: number; dryRun: boolean; preview: boolean; regenerate: boolean; submission: Submission | null;
}, ports: {
    isSending(): boolean; setSending(value: boolean): void; currentValue(): string;
    clear(submission: Submission): void; onBusy(): void;
}): { text: string } | null {
    if (input.regenerate) {
        if (ports.isSending()) { ports.onBusy(); return null; }
        ports.setSending(true);
        return { text: '' };
    }
    if (input.type !== 'quiet' && !input.depth && (!input.dryRun || input.preview)) {
        if (!input.preview) ports.setSending(true);
        const submission = input.submission!;
        const text = submission.value;
        if (!input.preview && ports.currentValue() === text) ports.clear(submission);
        return { text };
    }
    return { text: '' };
}
export function prepareGenerationPreflight(input: { quietPrompt: string | null | undefined; dryRun: boolean }, ports: {
    substitute(value: string): string;
    hasBackendConnection(): boolean;
    clearSending(): void;
}): { quietPrompt: string | null | undefined } | null {
    const quietPrompt = input.quietPrompt ? ports.substitute(input.quietPrompt) : input.quietPrompt;
    if (!input.dryRun && !ports.hasBackendConnection()) {
        ports.clearSending();
        return null;
    }
    return { quietPrompt };
}
export function prepareRegeneration<Snapshot>(input: { isRegenerate: boolean; dryRun: boolean; signal?: AbortSignal }, ports: {
    remove: (signal?: AbortSignal) => Snapshot | null;
}): Snapshot | null {
    if (!input.isRegenerate || input.dryRun) return null;
    return ports.remove(input.signal);
}
export function removeRegenerateTail<Snapshot extends { insertIndex: number; ownsRestore?: () => boolean }>(snapshot: Snapshot, ports: {
    capture(): () => boolean;
    clearView(index: number): void;
    clearEditing(index: number): void;
    chat: unknown[];
    markTainted: () => void;
    save(): void;
    deleted(length: number): void;
    render(index: number): void;
    register(snapshot: Snapshot): void;
}): Snapshot {
    snapshot.ownsRestore = ports.capture();
    ports.clearView(snapshot.insertIndex);
    ports.clearEditing(snapshot.insertIndex);
    ports.chat.length = snapshot.insertIndex;
    ports.markTainted();
    ports.save();
    ports.deleted(ports.chat.length);
    ports.render(snapshot.insertIndex);
    ports.register(snapshot);
    return snapshot;
}
export function prepareRegenerateRestore<Tail extends { insertIndex: number }>(
    snapshot: { messages?: unknown; ownsRestore?: () => boolean; chatId: string | null; insertIndex: number } | null,
    ports: { chatId: string | null; collect(): Tail },
): { kind: 'empty' | 'stale' | 'changed' } | { kind: 'ready'; tail: Tail } {
    if (!snapshot || !Array.isArray(snapshot.messages) || snapshot.messages.length === 0) return { kind: 'empty' };
    if (typeof snapshot.ownsRestore !== 'function' || !snapshot.ownsRestore() || ports.chatId !== snapshot.chatId) return { kind: 'stale' };
    const tail = ports.collect();
    return tail.insertIndex === snapshot.insertIndex ? { kind: 'ready', tail } : { kind: 'changed' };
}
export async function runTransportAttempt<Trace, Schema, Fallback, Response, StreamResult, Generator, StreamText, Processor>(input: GenerationTransportAttempt<Trace, Schema, Fallback>, ports: GenerationTransportPorts<Trace, Schema, Fallback, Response, StreamResult, Generator, StreamText, Processor>): Promise<Response | StreamResult> {
    const presetModel = ports.presetModel();
    const fallbackModel = input.attempt.fallbackProvider ? ports.fallbackModel() : null;
    const attemptModel = input.type === 'normal' ? ports.pipelineModel(presetModel, { fallbackModel }) : (fallbackModel || presetModel);
    ports.setAttemptModel(attemptModel);
    const canPerformTools = input.isOpenAI
        ? ports.canPerformTools(attemptModel) && (input.depth ?? 0) < (ports.recurseLimit?.() ?? Infinity)
        : !!input.canPerformTools;
    if (input.isOpenAI) ports.setCanPerformTools(canPerformTools);
    const requestOptions = { jsonSchema: input.jsonSchema, fallbackProvider: input.attempt.fallbackProvider, model: attemptModel, trace: input.trace };
    const streaming = input.isOpenAI ? ports.isOpenAIStreaming(attemptModel, input.type) : ports.isStreaming() && input.type !== 'quiet';
    if (streaming) {
        const context = { attemptModel, intermediate: input.index < input.attemptCount - 1, fallback: Boolean(input.attempt.fallbackProvider), requestOptions };
        const processor = ports.createStream(context);
        const generator = await ports.sendStream(requestOptions);
        if (!ports.ownsRun() || ports.ownsStream?.(processor) === false) throw new Error('Generation was aborted.');
        ports.setStreamGenerator(generator, processor);
        const text = await ports.consumeStream(processor);
        if (!ports.ownsRun() || ports.ownsStream?.(processor) === false || ports.streamAborted(processor)) throw new Error('Generation was aborted.');
        return ports.finishStream(context, text, processor);
    }
    const result = await ports.send(requestOptions);
    if (!ports.ownsRun()) throw new Error('Generation was aborted.');
    if (!canPerformTools && ports.hasToolCalls(result)) ports.assertAllowed();
    if (!(canPerformTools && ports.hasToolCalls(result)) && ports.isEmpty(result)) throw ports.emptyFailure();
    return result;
}
function makeRunGenerationDispatch(runRequestScope: ReturnType<typeof createRequestScopeRunner>) {
    /** Own one round's mutable dispatch state and connect its transport, stream, recovery and response. */
    async function runGenerationDispatch<
        Command extends { depth: number; capabilities: { autoRecover: boolean } },
        Attempt extends { status: string; label: string; fallbackProvider: Fallback },
        Fallback, Trace extends { pipelineRun?: unknown; pipelineStep?: unknown },
        Schema extends GenerationResponseInput['jsonSchema'],
        Processor extends CompletedStreamProcessor<unknown>, Pipeline, Generator,
    >(input: {
        type: string; depth: number; canPerformTools: boolean; pipeline: Pipeline; isOpenAI: boolean;
        command: Command; trace: Trace; jsonSchema: Schema; quietToLoud?: boolean; signal?: AbortSignal; cancelSignal?: AbortSignal;
    }, ports: {
        ownsRun: () => boolean; currentProcessor(): Processor | null | undefined; isOpenAI?(): boolean;
        isRecoveryMessage: (id: number | null) => boolean; createRecoveryMessage: () => Promise<number | { messageId: number; identity: object }>;
        recoveryIdentityAt?: (id: number) => object | undefined; recoveryIndexOf?: (identity: object) => number;
        getModel: () => string | null; setModel: (model: string | null) => void;
        continueGeneration(type: string, depth: number): Promise<unknown>;
        round(state: ReturnType<typeof createDispatchState<Processor, Pipeline>>, recovery: ReturnType<typeof createRecoveryState>): Omit<Parameters<typeof executeGenerationRound<Command, Attempt, unknown>>[1], 'recovery' | 'ownsRun' | 'isCancelled' | 'run'>;
        transport(state: ReturnType<typeof createDispatchState<Processor, Pipeline>>, recovery: ReturnType<typeof createRecoveryState>): Omit<GenerationTransportPorts<Trace, Schema, Fallback, unknown, unknown, Generator, string, Processor>, 'ownsRun' | 'setCanPerformTools' | 'ownsStream' | 'finishStream' | 'emptyFailure'>;
        stream(state: ReturnType<typeof createDispatchState<Processor, Pipeline>>, recovery: ReturnType<typeof createRecoveryState>, processor: Processor): Omit<StreamAttemptPorts<unknown, unknown, unknown, unknown, unknown>, 'continueGeneration' | 'emptyFailure'>;
        response(state: ReturnType<typeof createDispatchState<Processor, Pipeline>>, recovery: ReturnType<typeof createRecoveryState>): Omit<GenerationResponsePorts, 'continuePipeline' | 'continueAfterTools'>;
        failure(state: ReturnType<typeof createDispatchState<Processor, Pipeline>>, recovery: ReturnType<typeof createRecoveryState>): Parameters<typeof failGeneration>[1];
    }): Promise<unknown> {
        const state = createDispatchState(input, ports);
        const recovery = createRecoveryState({ ownsRun: ports.ownsRun, isRecoveryMessage: ports.isRecoveryMessage, createMessage: ports.createRecoveryMessage,
            identityAt: ports.recoveryIdentityAt, indexOfIdentity: ports.recoveryIndexOf });
        const emptyFailure = (messageId: number | null) => {
            const error: Error & { emptyReply: boolean; messageId: number | null } = Object.assign(new Error('empty reply'), { emptyReply: true, messageId });
            return error;
        };
        const continueAfterTools = () => ports.continueGeneration('normal', state.nextDepth());
        const round = ports.round(state, recovery);
        const transport = ports.transport(state, recovery);
        return runRequestScope({
            getModel: ports.getModel, setModel: ports.setModel, ownsRun: ports.ownsRun,
            execute: () => executeGenerationRound({ ...input, type: state.type, depth: state.depth, hasPipeline: Boolean(state.pipeline) }, {
                ...round, recovery, ownsRun: ports.ownsRun,
                isCancelled: () => Boolean(input.cancelSignal?.aborted) || state.cancelled(),
                run: (attempt, index, attemptCount) => runTransportAttempt({
                    type: state.type, depth: state.depth, canPerformTools: state.canPerformTools, isOpenAI: ports.isOpenAI?.() ?? input.isOpenAI,
                    attempt, index, attemptCount, jsonSchema: input.jsonSchema, trace: input.trace,
                }, {
                    ...transport, ownsRun: ports.ownsRun,
                    emptyFailure: () => emptyFailure(recovery.messageId),
                    setCanPerformTools: value => { state.canPerformTools = value; },
                    createStream: context => { const processor = transport.createStream(context); state.processor = processor; return processor; },
                    ownsStream: processor => state.ownsStream(processor),
                    finishStream: (context, text, processor) => finishStreamAttempt({
                        type: state.type, isOpenAI: ports.isOpenAI?.() ?? input.isOpenAI, canPerformTools: state.canPerformTools,
                        attemptModel: context.attemptModel, text, processor,
                    }, { ...ports.stream(state, recovery, processor), continueGeneration: continueAfterTools, emptyFailure }),
                }),
            }),
            success: data => completeGenerationResponse({ data, type: state.type, quietToLoud: input.quietToLoud,
                jsonSchema: input.jsonSchema, canPerformToolCalls: state.canPerformTools }, { ...ports.response(state, recovery),
                    continuePipeline: () => ports.continueGeneration('normal', state.depth + 1), continueAfterTools }),
            failure: error => failGeneration(error, ports.failure(state, recovery)),
        });
    }
    return runGenerationDispatch;
}
export function createGenerationLifecycleService(readIdentity: () => GenerationContextIdentity) {
    const runRequestScope = createRequestScopeRunner();
    let nextId = 0;
    let foregroundId: number | null = null;
    const active = new Set<number>();
    const restoredSnapshots = new WeakSet<object>();
    const runGenerationDispatch = makeRunGenerationDispatch(runRequestScope);
    /** Capture the target for work that can outlive the run's error boundary. */
    function captureContextGuard(...signals: Array<AbortSignal | undefined>): () => boolean {
        const target = readIdentity();
        let invalid = false;
        return () => {
            const current = readIdentity();
            if (current.chatId !== target.chatId || current.chatReference !== target.chatReference
                || current.contextRevision !== target.contextRevision || signals.some(signal => signal?.aborted)) invalid = true;
            return !invalid;
        };
    }

    async function restoreRegenerateTurn(snapshot: { ownsRestore: () => boolean }, ports: RegenerateRestorePorts): Promise<boolean> {
        if (restoredSnapshots.has(snapshot) || !snapshot.ownsRestore()) return false;
        restoredSnapshots.add(snapshot);
        ports.commit();
        await ports.save(snapshot.ownsRestore);
        if (!snapshot.ownsRestore()) return false;
        await ports.render();
        if (!snapshot.ownsRestore()) return false;
        ports.scroll();
        return true;
    }

    async function run<Result>({ foreground, signal, execute, onComplete }: GenerationRunInput<Result>): Promise<Result | undefined> {
        if (foreground && foregroundId !== null) return undefined;
        const runId = ++nextId;
        const target = readIdentity();
        let runSignal: AbortSignal | undefined;
        let cancelled = false;
        active.add(runId);
        if (foreground) foregroundId = runId;
        const lease: GenerationLease = {
            runId,
            owns: () => {
                const current = readIdentity();
                if (current.chatId !== target.chatId || current.chatReference !== target.chatReference
                    || current.contextRevision !== target.contextRevision || signal?.aborted || runSignal?.aborted) {
                    cancelled = true;
                }
                return active.has(runId) && !cancelled;
            },
            setSignal: value => { runSignal = value; },
            cancel: () => { cancelled = true; },
        };
        try {
            const result = await execute(lease);
            if (result != null && lease.owns() && onComplete) await onComplete(result, () => lease.owns());
            return result;
        } finally {
            active.delete(runId);
            if (foregroundId === runId) foregroundId = null;
        }
    }
    return { run, runGenerationDispatch, captureContextGuard, restoreRegenerateTurn, generateStream, isSubmissionStale, cancelStaleSubmission, createStreamState, initializeAttemptStream, stopStream, createDispatchState, createRecoveryState, createAttemptRecoveryController, prepareGenerationEnvelope, derivePreviewBudget, runGenerationEntry, runQuietGeneration, prepareOwnedGeneration, runOwnedRequest,
        canRegenerateLastReply, collectRegenerateTurn, findRegenerateTurnStart, isRegenerateRemovableMessage, isUserStoppedGenerationError, prepareGenerationPreflight, prepareRegeneration, removeRegenerateTail, prepareRegenerateRestore, startStreamMessage, progressStreamMessage, finalizeStreamMessage, finishStreamMessage, errorStreamMessage, completeGenerationResponse, finalizePipelineReply, selectPromptHistory, assembleOpenAIRequest, preparePipelineContinuation, publishGenerationData, runTransportAttempt, finishStreamAttempt, assemblePromptHistory, assembleWorldInfoStory, assembleUserInput, createRequestEntry, createPromptContext, prepareComposer, prepareGenerationEntry, prepareGenerationBase, prepareGenerationFoundation, prepareRequestStages, preparePromptPolicy, prepareAttemptPlan, executeGenerationRound, runRecoveryAttempts, cleanupStoppedGeneration, withPreviewPromptSnapshot, buildPreviewResult, assembleRequestPrompt, assemblePromptContent, formatPromptHistory, modifyLastPromptLine, buildTextPromptMessages, prepareTextPrompt, combinePrompt, runRequestScope, failGeneration, isGenerationResultEmpty };
}
export async function executeGenerationAttempts<Attempt, Result>({
    attempts = [],
    prepareRetryAttempt = async () => {},
    runAttempt,
    handleFailure,
    signal,
    isCancelled = () => false,
}: GenerationAttemptInput<Attempt, Result>): Promise<Result> {
    if (typeof runAttempt !== 'function' || typeof handleFailure !== 'function') {
        throw new TypeError('Generation attempt runner requires runAttempt and handleFailure callbacks.');
    }
    const checkCancelled = () => {
        if (signal?.aborted || isCancelled()) throw new Error('Generation was aborted.');
    };
    let lastException: unknown = null;
    for (let index = 0; index < attempts.length; index += 1) {
        const attempt = attempts[index];
        checkCancelled();
        await prepareRetryAttempt(attempt, index);
        checkCancelled();
        try {
            const result = await runAttempt(attempt, index);
            checkCancelled();
            return result;
        } catch (exception: unknown) {
            checkCancelled();
            lastException = exception;
            const failure = await handleFailure(exception, attempt, index);
            checkCancelled();
            if (failure?.action !== 'retry') throw failure?.exception ?? exception;
        }
    }
    throw lastException ?? new Error('Generation command has no executable attempts.');
}
