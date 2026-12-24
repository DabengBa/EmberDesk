// Cohesive responsibility module split from attempt-executor.ts.


/** Text result carrying the cleaned chunk and optional stream provenance. */
export type GenerationTextResult = string & { messageChunk?: string; fromStream?: boolean };

export interface GenerationResponseReply {
    type: string;
    getMessage: string;
    title: string | undefined;
    reasoning: string;
    imageUrls: string[] | null;
    reasoningSignature: string | null;
    ownsRun: () => boolean;
}

export interface PipelineFinalInput {
    type: string;
    text: string;
    step?: { id?: string; tool?: string } | null;
    meta?: { runId?: string | null } | null;
    reasoning?: string;
    reasoningSignature?: string | null;
    title?: string;
    imageUrls?: string[] | null;
    fromStream?: boolean;
}

export interface PipelineFinalPorts {
    ownsRun: () => boolean;
    chat: Array<{ extra?: { tool_invocations?: Array<{ name?: string; pipeline?: { tool?: string } }>; reply_pipeline_run?: string | null; reply_pipeline_step?: string | null; [key: string]: unknown } }>;
    clean(text: string): string;
    formatTags(invocations: Array<{ name?: string }>, text: string): string;
    regexOutput(text: string): string;
    removeCardView(index: number): void;
    emitDeleted(length: number): Promise<unknown>;
    saveReply(reply: GenerationResponseReply): Promise<{ getMessage: string }>;
    endPipeline: () => void;
    saveChat(ownsRun: () => boolean): Promise<unknown>;
    unblock: (type: string) => void;
    clearProcessor(): void;
    refresh(): void;
}

export async function finalizePipelineReply(input: PipelineFinalInput, ports: PipelineFinalPorts): Promise<GenerationTextResult | undefined> {
    if (!ports.ownsRun()) return;
    const { type, text, step, meta, fromStream = false, reasoning = '', reasoningSignature = null, title, imageUrls = null } = input;
    const cleaned = ports.clean(text);
    const runId = meta?.runId ?? null;
    let tagMarkup = '';
    let mergedInvocations: Array<{ name?: string; pipeline?: { tool?: string } }> | null = null;
    if (runId) {
        let cardIndex = -1;
        for (let index = ports.chat.length - 1; index >= 0; index--) {
            const message = ports.chat[index];
            if (Array.isArray(message?.extra?.tool_invocations) && message.extra.reply_pipeline_run === runId) {
                cardIndex = index;
                break;
            }
        }
        if (cardIndex >= 0) {
            mergedInvocations = ports.chat[cardIndex].extra!.tool_invocations!;
            const replyIsTagged = (mergedInvocations.at(-1)?.pipeline?.tool ?? mergedInvocations.at(-1)?.name) === step?.tool;
            tagMarkup = ports.formatTags(mergedInvocations, replyIsTagged ? cleaned : '');
            if (!replyIsTagged) tagMarkup = `${tagMarkup}\n${cleaned}`;
            tagMarkup = ports.regexOutput(tagMarkup);
            if (!ports.ownsRun()) return;
            ports.chat.splice(cardIndex, 1);
            ports.removeCardView(cardIndex);
            await ports.emitDeleted(ports.chat.length);
        }
    }
    if (!ports.ownsRun()) return;
    const saved = await ports.saveReply({ type, getMessage: tagMarkup || cleaned, reasoning, reasoningSignature, title, imageUrls, ownsRun: () => ports.ownsRun() });
    if (!ports.ownsRun()) return;
    const savedMessage = ports.chat.at(-1);
    if (savedMessage?.extra) {
        savedMessage.extra.reply_pipeline_run = runId;
        savedMessage.extra.reply_pipeline_step = step?.id ?? null;
        if (mergedInvocations) savedMessage.extra.tool_invocations = mergedInvocations;
    }
    ports.endPipeline();
    await ports.saveChat(() => ports.ownsRun());
    if (!ports.ownsRun()) return;
    ports.unblock(type);
    ports.clearProcessor();
    ports.refresh();
    return Object.defineProperties(new String(saved.getMessage), {
        messageChunk: { value: cleaned },
        ...(fromStream ? { fromStream: { value: true } } : {}),
    }) as GenerationTextResult;
}

export interface GenerationResponsePorts {
    ownsRun: () => boolean;
    continuePipeline(): Promise<unknown>;
    continueAfterTools(): Promise<unknown>;
    unblock: (type: string) => void;
    showApiError(response: unknown): void;
    extractJson(data: unknown, returnInvalid: boolean): unknown;
    extractMessage(data: unknown): string;
    extractTitle(data: unknown): string | undefined;
    extractReasoning(data: unknown): string;
    extractImages(data: unknown): string[] | null;
    extractSignature(data: unknown): string | null;
    clean(text: string, displayIncomplete: boolean): string;
    cleanReasoning(reasoning: string): string;
    hasRecoveryMessage(): boolean;
    replaceRecovery(reply: GenerationResponseReply): Promise<{ type: string; getMessage: string } | null | undefined>;
    clearRecoveryStatus(): void;
    saveReply(reply: GenerationResponseReply): Promise<{ type: string; getMessage: string }>;
    setType(type: string): void;
    hasToolCalls(data: unknown): boolean;
    hasPipeline?(): boolean;
    textInvocations?(text: string, reasoning: string, assistant: unknown): unknown[] | null;
    deleteLastMessage(): Promise<unknown>;
    invokeTools(data: unknown, reasoning: string, ownsRun: () => boolean): Promise<{ invocations: unknown[]; stealthCalls: unknown[]; errors?: unknown[] }>;
    showToolErrors(errors: unknown[]): void;
    preparePipeline(invocations: unknown[]): { action: string; text: string; step: unknown; meta: unknown } | null | undefined;
    saveTools(invocations: unknown[], ownsRun: () => boolean): Promise<unknown>;
    finalizePipeline(input: { type: string; text: string; step: unknown; meta: unknown; reasoning: string; reasoningSignature: string | null; title: string | undefined; imageUrls: string[] | null }): Promise<unknown>;
    endPipeline: () => void;
    saveChat(ownsRun: () => boolean): Promise<unknown>;
    clearProcessor(): void;
}

export interface GenerationResponseInput {
    data: unknown;
    type: string;
    quietToLoud?: boolean;
    jsonSchema?: { returnInvalid?: boolean } | null;
    canPerformToolCalls: boolean;
}

export async function completeGenerationResponse(input: GenerationResponseInput, ports: GenerationResponsePorts): Promise<unknown> {
    const { data, quietToLoud, jsonSchema, canPerformToolCalls } = input;
    let { type } = input;
    if (!data || !ports.ownsRun()) return;
    const response = data as { pipelineContinuation?: boolean; fromStream?: boolean; error?: unknown; response?: string };
    if (response.pipelineContinuation) return ports.continuePipeline();
    if (response.fromStream) return data;
    if (response.error) {
        ports.unblock(type);
        if (response.response) ports.showApiError(response.response);
        throw new Error(response.response);
    }
    if (jsonSchema) {
        ports.unblock(type);
        return ports.extractJson(data, jsonSchema.returnInvalid ?? false);
    }
    let getMessage = ports.extractMessage(data);
    const rawMessage = getMessage;
    const title = ports.extractTitle(data);
    let reasoning = ports.extractReasoning(data);
    const imageUrls = ports.extractImages(data);
    const reasoningSignature = ports.extractSignature(data);
    const messageChunk = ports.clean(getMessage, false);
    reasoning = ports.cleanReasoning(reasoning).trim();
    getMessage = ports.clean(getMessage, type === 'quiet' && !quietToLoud);
    if (!ports.ownsRun()) return;
    if (type === 'quiet') {
        ports.unblock(type);
        return getMessage;
    }
    const reply: GenerationResponseReply = { type, getMessage, title, reasoning, imageUrls, reasoningSignature, ownsRun: () => ports.ownsRun() };
    if (ports.hasRecoveryMessage()) {
        const replacement = await ports.replaceRecovery(reply);
        if (!ports.ownsRun() || !replacement) return;
        ({ type, getMessage } = replacement);
        ports.setType(type);
        ports.clearRecoveryStatus();
    } else {
        ({ type, getMessage } = await ports.saveReply(reply));
        if (!ports.ownsRun()) return;
        ports.setType(type);
    }
    if (!ports.ownsRun()) return;
    if (canPerformToolCalls) {
        const hasToolCalls = ports.hasToolCalls(data);
        const provider = data as { choices?: { index?: number; message?: unknown }[]; message?: unknown };
        const assistant = (Array.isArray(provider.choices) ? provider.choices.find(choice => choice.index === 0)?.message : undefined) ?? provider.message;
        const textCalls = !hasToolCalls ? ports.textInvocations?.(rawMessage, reasoning, assistant) : null;
        if (textCalls) {
            await ports.deleteLastMessage();
            if (!ports.ownsRun()) return;
            const decision = ports.preparePipeline(textCalls);
            await ports.saveTools(textCalls, () => ports.ownsRun());
            if (!ports.ownsRun()) return;
            if (decision?.action === 'final') {
                return ports.finalizePipeline({ type, text: decision.text, step: decision.step, meta: decision.meta, reasoning, reasoningSignature, title, imageUrls });
            }
            return ports.continueAfterTools();
        }
        const shouldDeleteMessage = Boolean(ports.hasPipeline?.()) || (['', '...'].includes(getMessage) && !reasoning);
        if (hasToolCalls && shouldDeleteMessage) await ports.deleteLastMessage();
        if (!ports.ownsRun()) return;
        const invocation = await ports.invokeTools(data, reasoning, () => ports.ownsRun());
        if (!ports.ownsRun()) return;
        const shouldStop = (!invocation.invocations.length && shouldDeleteMessage) || invocation.stealthCalls.length;
        if (hasToolCalls) {
            if (shouldStop) {
                if (Array.isArray(invocation.errors) && invocation.errors.length) ports.showToolErrors(invocation.errors);
                ports.endPipeline();
                ports.unblock(type);
                return;
            }
            const decision = ports.preparePipeline(invocation.invocations);
            await ports.saveTools(invocation.invocations, () => ports.ownsRun());
            if (!ports.ownsRun()) return;
            if (decision?.action === 'final') {
                return ports.finalizePipeline({ type, text: decision.text, step: decision.step, meta: decision.meta, reasoning, reasoningSignature, title, imageUrls });
            }
            return ports.continueAfterTools();
        }
    }
    ports.endPipeline();
    await ports.saveChat(() => ports.ownsRun());
    if (!ports.ownsRun()) return;
    ports.unblock(type);
    ports.clearProcessor();
    return Object.defineProperty(new String(getMessage), 'messageChunk', { value: messageChunk });
}

export interface GenerationStreamState {
    result: string;
    messageId: number;
    firstMessageText: string;
    isStopped: boolean;
    isFinished: boolean;
    suppressErrorRecovery: boolean;
    abortController: AbortController;
    ownsRun: () => boolean;
    createdAt: Date;
    timeToFirstToken: number | null;
    toolCalls: unknown[];
    images: string[];
    reasoningSignature: string | null;
    observedTokenCount: number;
    observedChunkCount: number;
    stoppingStrings: string[];
    reasoningHandler: { updateReasoning(messageId: number, reasoning: unknown): void };
    generator(): AsyncGenerator<{ text: string; toolCalls: unknown[]; state?: { reasoning?: unknown; images?: string[]; signature?: string | null } }>;
    onStartStreaming(text: string): Promise<number>;
    onProgressStreaming(messageId: number, text: string): Promise<void>;
    onErrorStreaming(options: { suppressRecovery: boolean }): Promise<void>;
}

export interface GenerationStreamPorts {
    delay(): Promise<void>;
    resetScroll(): void;
    stoppingStrings(): string[];
    createStopwatch(): { tick(callback: () => Promise<void>): Promise<void> };
    refresh(): void;
    emitToken(text: string): Promise<unknown>;
    mount(): void;
}

export async function generateStream(session: GenerationStreamState, ports: GenerationStreamPorts): Promise<string> {
    const stopped = () => session.isStopped || session.abortController.signal.aborted || !session.ownsRun();
    if (session.messageId === -1) {
        session.messageId = await session.onStartStreaming(session.firstMessageText);
        await ports.delay();
        if (stopped()) return session.result;
        ports.resetScroll();
    }
    if (stopped()) return session.result;
    session.stoppingStrings = ports.stoppingStrings();
    try {
        const stopwatch = ports.createStopwatch();
        const timestamps: number[] = [];
        for await (const { text, toolCalls, state } of session.generator()) {
            const now = Date.now();
            timestamps.push(now);
            if (!session.timeToFirstToken) session.timeToFirstToken = now - session.createdAt.getTime();
            if (stopped()) return session.result;
            session.toolCalls = toolCalls;
            session.result = text;
            session.observedTokenCount += 1;
            session.observedChunkCount += 1;
            ports.refresh();
            session.reasoningHandler.updateReasoning(session.messageId, state?.reasoning);
            session.images = state?.images ?? [];
            session.reasoningSignature = state?.signature ?? null;
            await ports.emitToken(text);
            if (stopped()) return session.result;
            await stopwatch.tick(async () => await session.onProgressStreaming(session.messageId, text));
            if (stopped()) return session.result;
        }
        const seconds = (timestamps[timestamps.length - 1] - timestamps[0]) / 1000;
        console.warn(`Stream stats: ${timestamps.length} tokens, ${seconds.toFixed(2)} seconds, rate: ${Number(timestamps.length / seconds).toFixed(2)} TPS`);
    } catch (err: unknown) {
        if (!session.isFinished) {
            console.error(err);
            await session.onErrorStreaming({ suppressRecovery: session.suppressErrorRecovery });
        }
        return session.result;
    }
    session.isFinished = true;
    ports.mount();
    return session.result;
}
