// Cohesive responsibility module split from attempt-executor.ts.

import type { GenerationTextResult } from './attempt-executor-finalization.ts';

export interface CompletedStreamProcessor<ToolCalls> {
    isStopped: boolean;
    isFinished: boolean;
    toolCalls: ToolCalls;
    result: string;
    messageId: number;
    reasoningHandler: { reasoning: string };
    reasoningSignature: string | null;
}

export interface StreamAttemptPorts<ToolCalls, Invocation, Step, Meta, Result> {
    ownsRun: () => boolean;
    clean(text: string): string;
    assertAllowed(count: number): void;
    lastMessage(): { mes?: string; extra?: { reasoning?: unknown } } | undefined;
    hasToolCalls(calls: ToolCalls): boolean;
    deleteLast(): Promise<unknown>;
    setModel: (messageId: number, model: string) => void;
    finalizeIntermediary(messageId: number, text: string): Promise<unknown>;
    invokeTools(calls: ToolCalls, options: { reasoningText: string; assistantMessage: { role: 'assistant'; content: string | null; reasoning?: string; signature?: string } }): Promise<{ invocations: Invocation[]; stealthCalls: unknown[]; errors?: unknown[] }>;
    showErrors(errors: unknown[]): void;
    endPipeline: () => void;
    unblock: (type: string) => void;
    clearProcessor(): void;
    prepareRound(invocations: Invocation[]): { action: string; text: string; step: Step; meta: Meta } | null | undefined;
    saveInvocations(invocations: Invocation[]): Promise<unknown>;
    markComplete(processor: CompletedStreamProcessor<ToolCalls>): void;
    finalizePipeline(input: { type: string; text: string; step: Step; meta: Meta; reasoning: string; reasoningSignature: string | null; fromStream: true }): Promise<Result>;
    hasPipeline(): boolean;
    continueGeneration(): Promise<Result>;
    emptyFailure(messageId: number): Error;
    textInvocations?(text: string, reasoning: string, assistant: unknown): Invocation[] | null;
    finishMessage(messageId: number, text: string): Promise<unknown>;
    refresh(): void;
    clearRecovery(messageId: number): void;
}

export async function finishStreamAttempt<ToolCalls, Invocation, Step, Meta, Result>(input: { type: string; isOpenAI: boolean; canPerformTools: boolean; attemptModel: string; text: string; processor: CompletedStreamProcessor<ToolCalls> }, ports: StreamAttemptPorts<ToolCalls, Invocation, Step, Meta, Result>): Promise<Result | { pipelineContinuation: true } | GenerationTextResult | undefined> {
    const { processor, text, type, attemptModel } = input;
    const check = () => { if (!ports.ownsRun()) throw new Error('Generation was aborted.'); };
    check();
    const messageChunk = ports.clean(text);
    check();
    const finished = !processor.isStopped && processor.isFinished;
    const calls = processor.toolCalls;
    const withCalls = Array.isArray(calls) && calls.length > 0;
    if (!input.canPerformTools && finished) {
        const count = Array.isArray(calls) ? calls.reduce((total: number, group: unknown) => total + (Array.isArray(group) ? group.length : 0), 0) : 0;
        ports.assertAllowed(count);
    }
    if (input.canPerformTools && finished && withCalls) {
        const last = ports.lastMessage();
        const hasCalls = ports.hasToolCalls(calls);
        const shouldDelete = ports.hasPipeline() || ((last?.mes === '' || last?.mes === '...') && !last?.extra?.reasoning && ['', '...'].includes(processor.result));
        if (hasCalls && shouldDelete) await ports.deleteLast();
        check();
        if (hasCalls && !shouldDelete) {
            if (ports.hasPipeline()) ports.setModel(processor.messageId, attemptModel);
            await ports.finalizeIntermediary(processor.messageId, text);
            check();
        }
        const reasoningText = processor.reasoningHandler.reasoning;
        const signature = processor.reasoningSignature;
        const result = await ports.invokeTools(calls, {
            reasoningText,
            assistantMessage: { role: 'assistant', content: text || null, ...(reasoningText ? { reasoning: reasoningText } : {}), ...(signature ? { signature } : {}) },
        });
        check();
        const shouldStop = (!result.invocations.length && shouldDelete) || result.stealthCalls.length > 0;
        if (hasCalls) {
            if (shouldStop) {
                if (Array.isArray(result.errors) && result.errors.length) ports.showErrors(result.errors);
                ports.endPipeline(); ports.unblock(type); ports.clearProcessor();
                return;
            }
            const reasoning = processor.reasoningHandler.reasoning;
            const reasoningSignature = processor.reasoningSignature;
            const decision = ports.prepareRound(result.invocations);
            ports.clearProcessor();
            await ports.saveInvocations(result.invocations);
            check();
            if (decision?.action === 'final') {
                ports.markComplete(processor);
                return ports.finalizePipeline({ type, text: decision.text, step: decision.step, meta: decision.meta, reasoning, reasoningSignature, fromStream: true });
            }
            if (ports.hasPipeline()) return { pipelineContinuation: true };
            return ports.continueGeneration();
        }
    }
    if (finished) {
        const id = processor.messageId;
        if (!String(messageChunk ?? '').trim()) { ports.clearProcessor(); throw ports.emptyFailure(id); }
        const reasoning = processor.reasoningHandler.reasoning;
        const signature = processor.reasoningSignature;
        const assistant = { role: 'assistant', content: text, ...(reasoning ? { reasoning } : {}), ...(signature ? { signature } : {}) };
        const textCalls = !withCalls ? ports.textInvocations?.(text, reasoning, assistant) : null;
        if (textCalls) {
            await ports.deleteLast();
            check();
            const decision = ports.prepareRound(textCalls);
            ports.clearProcessor();
            await ports.saveInvocations(textCalls);
            check();
            if (decision?.action === 'final') {
                ports.markComplete(processor);
                return ports.finalizePipeline({ type, text: decision.text, step: decision.step, meta: decision.meta,
                    reasoning: processor.reasoningHandler.reasoning, reasoningSignature: processor.reasoningSignature, fromStream: true });
            }
            return { pipelineContinuation: true };
        }
        if (input.isOpenAI && attemptModel) ports.setModel(id, attemptModel);
        await ports.finishMessage(id, text);
        check();
        ports.markComplete(processor); ports.refresh(); ports.clearProcessor(); ports.clearRecovery(id); ports.endPipeline();
        return Object.defineProperties(new String(text), { messageChunk: { value: messageChunk }, fromStream: { value: true } }) as GenerationTextResult;
    }
    ports.clearProcessor();
    const error: Error & { messageId?: number } = new Error('stream connection closed before completion');
    error.messageId = processor.messageId;
    throw error;
}
