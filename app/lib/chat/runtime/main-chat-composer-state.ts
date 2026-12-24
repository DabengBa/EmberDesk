export type MainChatComposerContext = 'character' | 'assistant' | 'none';

const MAIN_CHAT_COMPOSER_CONTEXTS = new Set<string>([
    'character',
    'assistant',
    'none',
]);

export interface MainChatComposerStateInput {
    valueLength?: number;
    hasValue?: boolean;
    canSubmit?: boolean;
    isFocused?: boolean;
    isDisabled?: boolean;
    isGenerating?: boolean;
    activeContext?: MainChatComposerContext | (string & {});
}

export interface MainChatComposerState {
    valueLength: number;
    isEmpty: boolean;
    canSubmit: boolean;
    isFocused: boolean;
    isDisabled: boolean;
    isGenerating: boolean;
    activeContext: MainChatComposerContext;
}

/**
 * Classifies main-chat composer bridge metadata without exposing prompt text.
 */
export function getMainChatComposerState({
    valueLength = 0,
    hasValue = false,
    canSubmit = false,
    isFocused = false,
    isDisabled = false,
    isGenerating = false,
    activeContext = 'none',
}: MainChatComposerStateInput = {}): MainChatComposerState {
    const normalizedLength = normalizeLength(valueLength);
    const normalizedContext: MainChatComposerContext = MAIN_CHAT_COMPOSER_CONTEXTS.has(activeContext)
        ? (activeContext as MainChatComposerContext)
        : 'none';
    const normalizedFocused = Boolean(isFocused);
    const normalizedDisabled = Boolean(isDisabled);
    const normalizedGenerating = Boolean(isGenerating);
    const normalizedHasValue = hasValue === true || normalizedLength > 0;
    const isEmpty = !normalizedHasValue;

    return {
        valueLength: normalizedLength,
        isEmpty,
        canSubmit: Boolean(canSubmit) && !isEmpty && !normalizedDisabled && !normalizedGenerating && normalizedContext !== 'none',
        isFocused: normalizedFocused,
        isDisabled: normalizedDisabled,
        isGenerating: normalizedGenerating,
        activeContext: normalizedContext,
    };
}

function normalizeLength(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}
