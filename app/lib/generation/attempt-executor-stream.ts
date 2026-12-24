// Cohesive responsibility module split from attempt-executor.ts.

export interface StreamMessage {
    mes: string;
    gen_started?: Date;
    gen_finished?: Date;
    extra?: { time_to_first_token?: number | null; reasoning_signature?: string | null; [key: string]: unknown };
}

export interface StreamMessagePorts {
    getMessage(messageId: number): StreamMessage | undefined;
    indexOfMessage?(message: StreamMessage): number;
    saveInitial(text: string, ownsRun: () => boolean): Promise<unknown>;
    lastMessageId(): number;
    checkDom(messageId: number): Promise<void>;
    updateVisibility(): void;
    clean(text: string, isFinal: boolean, stoppingStrings: string[]): string;
    count: (text: string, token: string) => number;
    isOdd(count: number): boolean;
    startUI(): void;
    stopUI(): void;
    scroll(): void;
    isScrollLocked(): boolean;
    refresh(): void;
    mount(): void;
    addCopyButtons(messageId: number): void;
    processImages(message: StreamMessage, images: string[], ownsRun: () => boolean): Promise<unknown>;
    renderImages(message: StreamMessage): void;
    emitReceived(messageId: number, type: string): Promise<unknown>;
    emitRendered(messageId: number, type: string): Promise<unknown>;
    saveChat(ownsRun: () => boolean): Promise<unknown>;
    showFailure(messageId: number): void;
}

export interface StreamMessageSession {
    type: string;
    messageId: number;
    result: string;
    timeStarted: Date;
    timeToFirstToken: number | null;
    stoppingStrings: string[];
    images: string[];
    reasoningSignature: string | null;
    isFinalizing: boolean;
    isStopped: boolean;
    abortController: AbortController;
    ownsRun: () => boolean;
    reasoningHandler: { process(messageId: number, changed: boolean, prompt: unknown): Promise<unknown>; finish(messageId: number): Promise<unknown> };
    promptReasoning: unknown;
    onProgressStreaming(messageId: number, text: string, isFinal: boolean): Promise<void>;
    finalizeIntermediaryMessage(messageId: number, text: string, options: { unlockUI: boolean }): Promise<void>;
}

export const ownsStream = (session: StreamMessageSession): boolean => session.ownsRun() && !session.abortController.signal.aborted;

export async function syncStreamMessage<T>(session: StreamMessageSession, ports: StreamMessagePorts, message: StreamMessage, initialId: number, checkInitial: boolean, onStable: (messageId: number) => T): Promise<{ messageId: number; value: T } | null> {
    let messageId = initialId;
    for (let checks = 0; checks < 8; checks++) {
        if (!ownsStream(session)) return null;
        if (ports.getMessage(messageId) !== message) {
            messageId = ports.indexOfMessage?.(message) ?? -1;
            if (messageId < 0 || ports.getMessage(messageId) !== message) return null;
            checkInitial = true;
        }
        if (checkInitial) {
            await ports.checkDom(messageId);
            if (!ownsStream(session)) return null;
            if (ports.getMessage(messageId) !== message) continue;
        }
        if (session.messageId === initialId) session.messageId = messageId;
        // Run the indexed operation before yielding again: another microtask could move the row.
        return { messageId, value: onStable(messageId) };
    }
    if (!ownsStream(session)) return null;
    const currentId = ports.indexOfMessage?.(message) ?? -1;
    if (currentId < 0 || ports.getMessage(currentId) !== message) return null;
    throw new Error('Stream message kept moving during DOM synchronization.');
}

export async function startStreamMessage(session: StreamMessageSession, ports: StreamMessagePorts, text: string): Promise<number> {
    if (!ownsStream(session)) return -1;
    await ports.saveInitial(text, () => ownsStream(session));
    if (!ownsStream(session)) return -1;
    const messageId = ports.lastMessageId();
    await ports.checkDom(messageId);
    if (!ownsStream(session)) return -1;
    ports.startUI();
    ports.scroll();
    return messageId;
}

export async function progressStreamMessage(session: StreamMessageSession, ports: StreamMessagePorts, messageId: number, text: string, isFinal: boolean): Promise<void> {
    if (!ownsStream(session)) return;
    const initial = ports.getMessage(messageId);
    if (!initial) return;
    let processed = ports.clean(text, isFinal, session.stoppingStrings);
    for (const token of ['*', '"', '```', '~~~']) {
        if (!isFinal && ports.isOdd(ports.count(processed, token))) {
            processed = processed.trimEnd() + (token.length > 1 ? '\n' : '') + token;
        }
    }
    const changed = ports.getMessage(messageId)!.mes !== processed;
    const update = await syncStreamMessage(session, ports, initial, messageId, true, currentId => {
        ports.updateVisibility();
        initial.mes = processed;
        initial.gen_started = session.timeStarted;
        initial.gen_finished = new Date();
        initial.extra ??= {};
        initial.extra.time_to_first_token = session.timeToFirstToken;
        return session.reasoningHandler.process(currentId, changed, session.promptReasoning);
    });
    if (!update) return;
    messageId = update.messageId;
    await update.value;
    if (!ownsStream(session) || ports.getMessage(messageId) !== initial) return;
    ports.refresh();
    if (!ports.isScrollLocked()) ports.scroll();
}

export async function finalizeStreamMessage(session: StreamMessageSession, ports: StreamMessagePorts, messageId: number, text: string, unlockUI: boolean): Promise<void> {
    const original = ports.getMessage(messageId);
    const findMessage = () => {
        if (!original || !ownsStream(session)) return false;
        if (ports.getMessage(messageId) === original) return messageId;
        const currentId = ports.indexOfMessage?.(original) ?? -1;
        if (currentId < 0 || ports.getMessage(currentId) !== original) return false;
        return currentId;
    };
    const ownsMessage = () => findMessage() !== false;
    const syncMessage = async <T>(onStable: (id: number) => T) => {
        if (!original) return false;
        return await syncStreamMessage(session, ports, original, messageId, false, id => {
            messageId = id;
            return onStable(id);
        });
    };
    if (!ownsMessage()) return;
    session.isFinalizing = true;
    try {
        ports.mount();
        await session.onProgressStreaming(messageId, text, true);
        const message = original!;
        const reasoning = await syncMessage(id => {
            ports.addCopyButtons(id);
            return session.reasoningHandler.finish(id);
        });
        if (!reasoning) return;
        await reasoning.value;
        let hasImages = false;
        if (Array.isArray(session.images) && session.images.length > 0) {
            const images = await syncMessage(() => ports.processImages(message, session.images, ownsMessage));
            if (!images) return;
            await images.value;
            hasImages = true;
        }
        const received = await syncMessage(id => {
            if (hasImages) ports.renderImages(message);
            if (session.reasoningSignature) {
                message.extra ??= {};
                message.extra.reasoning_signature = session.reasoningSignature;
            }
            if (unlockUI) ports.stopUI();
            return ports.emitReceived(id, session.type);
        });
        if (!received) return;
        await received.value;
        const rendered = await syncMessage(id => ports.emitRendered(id, session.type));
        if (!rendered) return;
        await rendered.value;
        ports.mount();
    } finally {
        session.isFinalizing = false;
    }
}

export async function finishStreamMessage(session: StreamMessageSession, ports: StreamMessagePorts, messageId: number, text: string): Promise<void> {
    await session.finalizeIntermediaryMessage(messageId, text, { unlockUI: true });
    if (session.isStopped || !ownsStream(session)) return;
    await ports.saveChat(() => !session.isStopped && ownsStream(session));
}

export async function errorStreamMessage(session: StreamMessageSession, ports: StreamMessagePorts, suppressRecovery: boolean): Promise<void> {
    session.isStopped = true;
    session.isFinalizing = false;
    if (session.messageId !== -1 && session.result) await session.onProgressStreaming(session.messageId, session.result, true);
    if (!session.ownsRun()) return;
    ports.stopUI();
    if (suppressRecovery) return;
    ports.showFailure(session.messageId);
    void ports.emitReceived(session.messageId, session.type);
    void ports.emitRendered(session.messageId, session.type);
}
