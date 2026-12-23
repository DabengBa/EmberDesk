import { REASONING_PREFIX, REASONING_SUFFIX } from '../../constants.ts';

import { requireMessageShellContext } from '../message-shell-context.ts';
import { eventSource, event_types } from '../../events.ts';
import { getRegexedString, regex_placement } from '../../regex/engine.ts';
import { trimSpaces } from '../../utils/index.ts';
import {
    ReasoningState,
    ReasoningType,
    isHiddenReasoningModel,
    type ReasoningStateValue,
    type ReasoningTypeValue,
} from './reasoning-base.ts';
import type { PromptReasoning } from './reasoning-prompt.ts';

type MessageTarget = number | string | HTMLElement | ArrayLike<HTMLElement> | null | undefined;

/**
 * Handles reasoning-specific logic and DOM updates for messages.
 * This class is used inside the {@link GenerationStreamSession} to manage reasoning states and UI updates.
 */
export class ReasoningHandler {
    /** True if the model supports reasoning, but hides the reasoning output */
    #isHiddenReasoningModel: boolean;
    /** True if the handler is currently handling a manual parse of reasoning blocks */
    #isParsingReasoning = false;
    /** When reasoning is being parsed manually, and the reasoning has ended, this will be the index at which the actual message starts */
    #parsingReasoningMesStartIndex: number | null = null;

    state: ReasoningStateValue;
    type: ReasoningTypeValue | string | null;
    reasoning: string;
    reasoningDisplayText: string | null;
    startTime: Date | null;
    endTime: Date | null;
    initialTime: Date;
    messageDom: HTMLElement | null;
    messageReasoningDetailsDom: HTMLDetailsElement | null;
    messageReasoningContentDom: HTMLElement | null;
    messageReasoningHeaderDom: HTMLElement | null;

    constructor(timeStarted: Date | null = null) {
        this.state = ReasoningState.None;
        this.type = null;
        this.reasoning = '';
        this.reasoningDisplayText = null;
        this.startTime = null;
        this.endTime = null;
        this.initialTime = timeStarted ?? new Date();
        this.#isHiddenReasoningModel = isHiddenReasoningModel();
        // Cached DOM elements for reasoning
        this.messageDom = null;
        this.messageReasoningDetailsDom = null;
        this.messageReasoningContentDom = null;
        this.messageReasoningHeaderDom = null;
    }

    /**
     * Sets the reasoning state when continuing a prompt.
     */
    initContinue(promptReasoning: PromptReasoning): void {
        this.reasoning = promptReasoning.prefixReasoning;
        this.state = promptReasoning.prefixIncomplete ? ReasoningState.None : ReasoningState.Done;
        this.startTime = this.initialTime;
        this.endTime = promptReasoning.prefixDuration ? new Date(this.initialTime.getTime() + promptReasoning.prefixDuration) : null;
    }

    /**
     * Initializes the reasoning handler for a specific message.
     *
     * Can be used to update the DOM elements or read other reasoning states.
     * It will internally take the message-saved data and write the states back into the handler, as if during streaming of the message.
     * The state will always be either done/hidden or none.
     */
    initHandleMessage(messageIdOrElement: MessageTarget, { reset = false }: { reset?: boolean } = {}): void {
        const chat = requireMessageShellContext().state.chat;
        const messageElement = (typeof messageIdOrElement === 'number'
            ? document.querySelector(`#chat [mesid="${messageIdOrElement}"]`)
            : (typeof HTMLElement !== 'undefined' && messageIdOrElement instanceof HTMLElement)
                ? messageIdOrElement
                : typeof messageIdOrElement === 'string'
                    ? document.querySelector(messageIdOrElement)
                    : (messageIdOrElement as ArrayLike<HTMLElement> | null | undefined)?.[0]) as HTMLElement | null | undefined;
        if (!messageElement) return;
        const messageId = Number(messageElement.getAttribute('mesid'));
        if (isNaN(messageId) || !chat[messageId]) return;
        if (!chat[messageId].extra) {
            chat[messageId].extra = {};
        }
        const extra = chat[messageId].extra;
        if (extra.reasoning) {
            this.state = ReasoningState.Done;
        } else if (extra.reasoning_duration) {
            this.state = ReasoningState.Hidden;
        }
        this.type = extra?.reasoning_type ?? null;
        this.reasoning = extra?.reasoning ?? '';
        this.reasoningDisplayText = extra?.reasoning_display_text ?? null;
        if (this.state !== ReasoningState.None) {
            this.initialTime = new Date(chat[messageId].gen_started);
            this.startTime = this.initialTime;
            this.endTime = new Date(this.startTime.getTime() + (extra?.reasoning_duration ?? 0));
        }
        // Prefill main dom element, as message might not have been rendered yet
        this.messageDom = messageElement;
        // Make sure reset correctly clears all relevant states
        if (reset) {
            this.state = this.#isHiddenReasoningModel ? ReasoningState.Thinking : ReasoningState.None;
            this.type = null;
            this.reasoning = '';
            this.reasoningDisplayText = null;
            this.initialTime = new Date();
            this.startTime = null;
            this.endTime = null;
        }
        this.updateDom(messageId);
    }

    /**
     * Gets the duration of the reasoning in milliseconds.
     */
    getDuration(): number | null {
        if (this.startTime && this.endTime) {
            return this.endTime.getTime() - this.startTime.getTime();
        }
        return null;
    }

    /**
     * Updates the reasoning text/string for a message.
     */
    updateReasoning(
        messageId: number,
        reasoning: string | null = null,
        { persist = false, allowReset = false }: { persist?: boolean; allowReset?: boolean } = {},
    ): boolean {
        const chat = requireMessageShellContext().state.chat;
        if (messageId == -1 || !chat[messageId]) {
            return false;
        }
        let nextReasoning = allowReset ? (reasoning ?? this.reasoning) : (reasoning || this.reasoning);
        nextReasoning = trimSpaces(nextReasoning);
        // Ensure the chat extra exists
        if (!chat[messageId].extra) {
            chat[messageId].extra = {};
        }
        const extra = chat[messageId].extra;
        const reasoningChanged = extra.reasoning !== nextReasoning;
        this.reasoning = getRegexedString(nextReasoning ?? '', regex_placement.REASONING);
        this.type = (this.#isParsingReasoning || this.#parsingReasoningMesStartIndex) ? ReasoningType.Parsed : ReasoningType.Model;
        if (persist) {
            // Build and save the reasoning data to message extras
            extra.reasoning = this.reasoning;
            extra.reasoning_duration = this.getDuration();
            extra.reasoning_type = (this.#isParsingReasoning || this.#parsingReasoningMesStartIndex) ? ReasoningType.Parsed : ReasoningType.Model;
        }
        return reasoningChanged;
    }

    /**
     * Handles processing of reasoning for a message.
     *
     * This is usually called by the message processor when a message is changed.
     */
    async process(messageId: number, mesChanged: boolean, promptReasoning?: PromptReasoning): Promise<void> {
        mesChanged = this.#autoParseReasoningFromMessage(messageId, mesChanged, promptReasoning);
        if (!this.reasoning && !this.#isHiddenReasoningModel)
            return;
        // Ensure reasoning string is updated and regexes are applied correctly
        const reasoningChanged = this.updateReasoning(messageId, null, { persist: true });
        if ((this.#isHiddenReasoningModel || reasoningChanged) && this.state === ReasoningState.None) {
            this.state = ReasoningState.Thinking;
            this.startTime = this.initialTime;
        }
        if ((this.#isHiddenReasoningModel || !reasoningChanged) && mesChanged && this.state === ReasoningState.Thinking) {
            this.endTime = new Date();
            await this.finish(messageId);
        }
    }

    /**
     * Parse reasoning from a message during streaming.
     */
    #autoParseReasoningFromMessage(messageId: number, mesChanged: boolean, promptReasoning?: PromptReasoning): boolean {
        const chat = requireMessageShellContext().state.chat;
        const message = chat[messageId];
        if (!message) return mesChanged;
        const parseTarget: string = promptReasoning?.prefixIncomplete ? (promptReasoning.prefixReasoningFormatted + message.mes) : message.mes;
        // If we are done with reasoning parse, we just split the message correctly so the reasoning doesn't show up inside of it.
        if (this.#parsingReasoningMesStartIndex) {
            message.mes = trimSpaces(parseTarget.slice(this.#parsingReasoningMesStartIndex));
            return mesChanged;
        }
        if (this.state === ReasoningState.None || this.#isHiddenReasoningModel) {
            // If streamed message starts with the opening, cut it out and put all inside reasoning
            if (parseTarget.startsWith(REASONING_PREFIX) && parseTarget.length > REASONING_PREFIX.length) {
                this.#isParsingReasoning = true;
                // Manually set starting state here, as we might already have received the ending suffix
                this.state = ReasoningState.Thinking;
                this.startTime = this.startTime ?? this.initialTime;
                this.endTime = null;
            }
        }
        if (!this.#isParsingReasoning)
            return mesChanged;
        // If we are in manual parsing mode, all currently streaming mes tokens will go to the reasoning block
        this.reasoning = parseTarget.slice(REASONING_PREFIX.length);
        message.mes = '';
        // If the reasoning contains the ending suffix, we cut that off and continue as message streaming
        if (this.reasoning.includes(REASONING_SUFFIX)) {
            this.reasoning = this.reasoning.slice(0, this.reasoning.indexOf(REASONING_SUFFIX));
            this.#parsingReasoningMesStartIndex = parseTarget.indexOf(REASONING_SUFFIX) + REASONING_SUFFIX.length;
            message.mes = trimSpaces(parseTarget.slice(this.#parsingReasoningMesStartIndex));
            this.#isParsingReasoning = false;
        }
        // Only return the original mesChanged value if we haven't cut off the complete message
        return message.mes.length ? mesChanged : false;
    }

    /**
     * Completes the reasoning process for a message.
     *
     * Records the finish time if it was not set during streaming and updates the reasoning state.
     * Emits an event to signal the completion of reasoning and updates the DOM elements accordingly.
     */
    async finish(messageId: number): Promise<void> {
        if (this.state === ReasoningState.None) return;
        // Make sure the finish time is recorded if a reasoning was in process and it wasn't ended correctly during streaming
        if (this.startTime !== null && this.endTime === null) {
            this.endTime = new Date();
        }
        if (this.state === ReasoningState.Thinking) {
            this.state = this.#isHiddenReasoningModel ? ReasoningState.Hidden : ReasoningState.Done;
            this.updateReasoning(messageId, null, { persist: true });
            await eventSource.emit(event_types.STREAM_REASONING_DONE, this.reasoning, this.getDuration(), messageId, this.state);
        }
        this.updateDom(messageId);
    }

    /**
     * Updates the reasoning UI elements for a message.
     *
     * Toggles the CSS class, updates states, reasoning message, and duration.
     */
    updateDom(_messageId: number): void {}
}
