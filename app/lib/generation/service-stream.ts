import { getGenerationLifecycleService, shell, cleanUpMessage, countOccurrences, deactivateSendButtons, delay, getStoppingStrings, isOdd, mountReactMainChatMessageListPanel, processImageAttachment, rememberMainChatStreamingTransportProcessorTerminal, saveChatConditional, saveReply, scheduleMainChatMessageListPanelRefresh, scrollChatToBottom, showGenerationFailureRecovery, unblockGeneration } from './service-shell';
import type { OwnedGenerationStreamState, StreamMessagePorts } from './attempt-executor';

const STREAMING_FPS = 30;

export class GenerationStreamSession implements OwnedGenerationStreamState {
    #streamState: OwnedGenerationStreamState;
    declare result: string;
    declare messageId: number;
    declare isStopped: boolean;
    declare isFinished: boolean;
    declare abortController: AbortController;
    declare firstMessageText: string;
    declare timeStarted: Date;
    declare timeToFirstToken: number | null;
    declare createdAt: Date;
    declare toolCalls: unknown[];
    declare images: string[];
    declare reasoningSignature: string | null;
    declare suppressErrorRecovery: boolean;
    declare isFinalizing: boolean;
    declare observedTokenCount: number;
    declare observedChunkCount: number;
    declare fromFallbackAttempt: boolean;
    declare messageDom: HTMLElement | null;
    declare messageTextDom: HTMLElement | null;
    declare messageTimerDom: HTMLElement | null;
    declare type: string;
    declare force_name2: boolean;
    declare ownsRun: () => boolean;
    declare generator: () => AsyncGenerator<{ text: string; toolCalls: unknown[]; state?: { reasoning?: unknown; images?: string[]; signature?: string | null } }>;
    declare reasoningHandler: { reasoning: string; process(messageId: number, changed: boolean, prompt: unknown): Promise<unknown>; finish(messageId: number): Promise<unknown>; updateReasoning(messageId: number, reasoning: unknown): void };
    declare promptReasoning: unknown;
    declare stoppingStrings: string[];
    /**
     * Creates a new streaming processor.
     * @param {string} type Generation type
     * @param {boolean} forceName2 If true, force the use of name2
     * @param {Date} timeStarted Date when generation was started
     * @param {PromptReasoning} promptReasoning Prompt reasoning instance
     */
    constructor(type: string, forceName2: boolean, timeStarted: Date, promptReasoning: unknown, ownsRun = () => true) {
        const streamState = this.#streamState = getGenerationLifecycleService().createStreamState(timeStarted);
        // Keep the existing session API while the installed typed lifecycle owns the mutable stream data.
        const bindStateField = <K extends keyof OwnedGenerationStreamState>(key: K) => {
            Object.defineProperty(this, key, {
                enumerable: true,
                configurable: true,
                get: () => streamState[key],
                set: (value: OwnedGenerationStreamState[K]) => { streamState[key] = value; },
            });
        };
        (Object.keys(streamState) as Array<keyof OwnedGenerationStreamState>).forEach(bindStateField);
        /** @type {HTMLElement} */
        this.messageDom = null;
        /** @type {HTMLElement} */
        this.messageTextDom = null;
        /** @type {HTMLElement} */
        this.messageTimerDom = null;
        this.type = type;
        this.force_name2 = forceName2;
        this.ownsRun = ownsRun;
        this.generator = () => this.nullStreamingGeneration();
        // Initialize reasoning in its own handler
        this.reasoningHandler = new (shell().state.ReasoningHandler)(timeStarted);
        /** @type {PromptReasoning} */
        this.promptReasoning = promptReasoning;
    }


    markUIGenStarted() {
        deactivateSendButtons();
    }

    markUIGenStopped() {
        unblockGeneration();
    }

    /** Browser effects for the installed typed stream message lifecycle. */
    #messagePorts(): StreamMessagePorts {
        return {
            getMessage: id => shell().state.chat[id],
            indexOfMessage: message => shell().state.chat.indexOf(message),
            saveInitial: (text, ownsRun) => saveReply({ type: this.type, getMessage: text, fromStreaming: true, ownsRun }),
            lastMessageId: () => shell().state.chat.length - 1,
            checkDom: async () => {},
            updateVisibility: () => {},
            clean: (text, isFinal, stoppingStrings) => cleanUpMessage({ getMessage: text, displayIncompleteSentences: !isFinal, stoppingStrings }),
            count: (text, token) => countOccurrences(text, token),
            isOdd: count => isOdd(count),
            startUI: () => this.markUIGenStarted(),
            stopUI: () => this.markUIGenStopped(),
            scroll: () => scrollChatToBottom({ waitForFrame: true }),
            isScrollLocked: () => shell().state.scrollLock,
            refresh: () => scheduleMainChatMessageListPanelRefresh(),
            mount: () => { void mountReactMainChatMessageListPanel(); },
            addCopyButtons: () => {},
            processImages: (message, imageUrls, ownsRun) => processImageAttachment(message, { imageUrls, ownsRun }),
            renderImages: () => scheduleMainChatMessageListPanelRefresh(),
            emitReceived: (id, type) => shell().emitGenerationEvent('MESSAGE_RECEIVED', id, type),
            emitRendered: (id, type) => shell().emitGenerationEvent('CHARACTER_MESSAGE_RENDERED', id, type),
            saveChat: ownsRun => saveChatConditional(ownsRun),
            showFailure: id => showGenerationFailureRecovery(id),
        };
    }

    async onStartStreaming(text: string) {
        return getGenerationLifecycleService().startStreamMessage(this, this.#messagePorts(), text);
    }

    async onProgressStreaming(messageId: number, text: string, isFinal?: boolean) {
        return getGenerationLifecycleService().progressStreamMessage(this, this.#messagePorts(), messageId, text, isFinal as boolean);
    }

    async finalizeIntermediaryMessage(messageId: number, text: string, { unlockUI = true }: { unlockUI?: boolean }) {
        return getGenerationLifecycleService().finalizeStreamMessage(this, this.#messagePorts(), messageId, text, unlockUI);
    }

    async onFinishStreaming(messageId: number, text: string) {
        return getGenerationLifecycleService().finishStreamMessage(this, this.#messagePorts(), messageId, text);
    }

    async onErrorStreaming({ suppressRecovery = false }: Record<string, any> = {}) {
        return getGenerationLifecycleService().errorStreamMessage(this, this.#messagePorts(), suppressRecovery);
    }

    onStopStreaming() {
        getGenerationLifecycleService().stopStream(this.#streamState);
        rememberMainChatStreamingTransportProcessorTerminal(this, 'stopped');
        void mountReactMainChatMessageListPanel();
    }

    /**
     * @returns {AsyncGenerator<{ text: string, toolCalls: any[], state: any }, void, void>}
     */
    async* nullStreamingGeneration() {
        yield* [];
        throw new Error('Generation function for streaming is not hooked up');
    }

    async generate() {
        return getGenerationLifecycleService().generateStream(this, {
            delay: () => delay(1),
            resetScroll: () => { shell().state.scrollLock = false; },
            stoppingStrings: () => getStoppingStrings(shell().state.main_api),
            createStopwatch: () => new (shell().state.Stopwatch)(1000 / STREAMING_FPS),
            refresh: () => scheduleMainChatMessageListPanelRefresh(),
            emitToken: text => shell().emitGenerationEvent('STREAM_TOKEN_RECEIVED', text),
            mount: () => { void mountReactMainChatMessageListPanel(); },
        });
    }
}
