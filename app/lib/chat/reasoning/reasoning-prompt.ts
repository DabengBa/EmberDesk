import { REASONING_PREFIX, REASONING_SUFFIX, REASONING_SEPARATOR } from '../../constants.ts';

/**
 * Helper class for adding reasoning to messages.
 * Keeps track of the number of reasoning additions.
 */
export class PromptReasoning {
    /** An instance initiated during the latest prompt processing. */
    static #LATEST: PromptReasoning | null = null;
    /** Zero-width space character used as a placeholder for reasoning. */
    static readonly REASONING_PLACEHOLDER = '\u200B';

    prefixLength: number;
    prefixReasoning: string;
    prefixReasoningFormatted: string;
    prefixDuration: number | null;
    prefixIncomplete: boolean;

    /**
     * Returns the latest formatted reasoning prefix if the prefix is incomplete.
     */
    static getLatestPrefix(): string {
        if (!PromptReasoning.#LATEST) {
            return '';
        }

        if (!PromptReasoning.#LATEST.prefixIncomplete) {
            return '';
        }

        return PromptReasoning.#LATEST.prefixReasoningFormatted;
    }

    /**
     * Free the latest reasoning instance.
     * To be called when the generation has ended or stopped.
     */
    static clearLatest(): void {
        PromptReasoning.#LATEST = null;
    }

    constructor() {
        PromptReasoning.#LATEST = this;

        this.prefixLength = -1;
        this.prefixReasoning = '';
        this.prefixReasoningFormatted = '';
        this.prefixDuration = null;
        this.prefixIncomplete = false;
    }

    /**
     * Checks if the limit of reasoning additions has been reached.
     * Stored reasoning is never re-injected into prompts, so only the
     * in-progress prefix message is ever processed.
     */
    isLimitReached(): boolean {
        return true;
    }

    /**
     * Add reasoning to a message. Only the in-progress prefix message gets its
     * reasoning formatted back in; history re-injection was retired.
     */
    addToMessage(content: string, reasoning: string, isPrefix: boolean, duration: number | null = null): string {
        if (!isPrefix) {
            return content;
        }

        // No reasoning provided or a legacy placeholder
        if (!reasoning || reasoning === PromptReasoning.REASONING_PLACEHOLDER) {
            return content;
        }

        // Combine parts with reasoning only
        if (!content) {
            const formattedReasoning = `${REASONING_PREFIX}${reasoning}`;
            this.prefixReasoning = reasoning;
            this.prefixReasoningFormatted = formattedReasoning;
            this.prefixLength = formattedReasoning.length;
            this.prefixDuration = duration;
            this.prefixIncomplete = true;
            return formattedReasoning;
        }

        // Combine parts with reasoning and content
        const formattedReasoning = `${REASONING_PREFIX}${reasoning}${REASONING_SUFFIX}${REASONING_SEPARATOR}`;
        this.prefixReasoning = reasoning;
        this.prefixReasoningFormatted = formattedReasoning;
        this.prefixLength = formattedReasoning.length;
        this.prefixDuration = duration;
        this.prefixIncomplete = false;
        return `${formattedReasoning}${content}`;
    }

    /**
     * Removes the reasoning prefix from the content.
     */
    removePrefix(content: string): string {
        if (this.prefixLength > 0) {
            return content.slice(this.prefixLength);
        }
        return content;
    }
}
