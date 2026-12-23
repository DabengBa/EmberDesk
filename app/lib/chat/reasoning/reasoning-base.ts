import { REASONING_PREFIX, REASONING_SUFFIX, REASONING_SEPARATOR } from '../../constants.ts';
import { requireMessageShellContext } from '../message-shell-context.ts';
import { getReasoningShellContext } from './shell-context.ts';

export interface ReasoningTemplate {
    name?: string;
    prefix: string;
    suffix: string;
    separator: string;
}

export const FIXED_REASONING_TEMPLATE: Readonly<ReasoningTemplate> = Object.freeze({
    prefix: REASONING_PREFIX,
    suffix: REASONING_SUFFIX,
    separator: REASONING_SEPARATOR,
});

/**
 * Enum representing the type of the reasoning for a message (where it came from)
 */
export const ReasoningType = {
    Model: 'model',
    Parsed: 'parsed',
    Manual: 'manual',
    Edited: 'edited',
} as const;

export type ReasoningTypeValue = (typeof ReasoningType)[keyof typeof ReasoningType];

export interface ExtractReasoningOptions {
    mainApi?: string | null;
    ignoreShowThoughts?: boolean;
    textGenType?: string | null;
    chatCompletionSource?: string | null;
}

/**
 * Extracts the reasoning from the response data.
 */
export function extractReasoningFromData(data: any, {
    mainApi = null,
    ignoreShowThoughts = false,
    textGenType: _textGenType = null,
    chatCompletionSource = null,
}: ExtractReasoningOptions = {}): string {
    switch (mainApi ?? requireMessageShellContext().state.main_api) {
        case 'openai': {
            const { chat_completion_sources, oai_settings } = getReasoningShellContext();
            if (!ignoreShowThoughts && !oai_settings.show_thoughts) break;
            switch (chatCompletionSource ?? oai_settings.chat_completion_source) {
                case chat_completion_sources.DEEPSEEK:
                    return data?.choices?.[0]?.message?.reasoning_content ?? '';
                case chat_completion_sources.XAI:
                    return data?.choices?.[0]?.message?.reasoning_content ?? '';
                case chat_completion_sources.MISTRALAI:
                    return data?.choices?.[0]?.message?.content?.[0]?.thinking
                        ?.map((part: { text?: string }) => part.text)
                        ?.filter((x: string | undefined): x is string => Boolean(x))
                        ?.join('\n\n') ?? '';
                case chat_completion_sources.AIMLAPI:
                case chat_completion_sources.POLLINATIONS:
                case chat_completion_sources.MOONSHOT:
                case chat_completion_sources.COMETAPI:
                case chat_completion_sources.CHUTES:
                case chat_completion_sources.ELECTRONHUB:
                case chat_completion_sources.NANOGPT:
                case chat_completion_sources.SILICONFLOW:
                case chat_completion_sources.ZAI:
                case chat_completion_sources.WORKERS_AI:
                case chat_completion_sources.OPENAI: {
                    return data?.choices?.[0]?.message?.reasoning_content
                        ?? data?.choices?.[0]?.message?.reasoning
                        ?? '';
                }
            }
            break;
        }
    }
    return '';
}

export interface ExtractReasoningSignatureOptions {
    mainApi?: string | null;
    chatCompletionSource?: string | null;
}

/**
 * Extracts encrypted reasoning signature from the response data.
 * These signatures are used to maintain reasoning context across multi-turn conversations.
 */
export function extractReasoningSignatureFromData(data: any, {
    mainApi = null,
}: ExtractReasoningSignatureOptions = {}): string | null {
    if ((mainApi ?? requireMessageShellContext().state.main_api) !== 'openai') {
        return null;
    }
    // Data-shape-driven: keep signatures for OpenAI-compatible endpoints that
    // return Gemini-style responseContent parts.
    if (Array.isArray(data?.responseContent?.parts)) {
        for (const part of data.responseContent.parts) {
            if (part.thoughtSignature && typeof part.text === 'string') {
                return part.thoughtSignature;
            }
        }
    }
    return null;
}

type MatchingFunc = (currentModel: string, supportedModel: string) => boolean;

/**
 * Check if the model supports reasoning, but does not send back the reasoning
 */
export function isHiddenReasoningModel(): boolean {
    if (requireMessageShellContext().state.main_api !== 'openai') {
        return false;
    }
    const FUNCS: Record<'equals' | 'startsWith', MatchingFunc> = {
        equals: (currentModel, supportedModel) => currentModel === supportedModel,
        startsWith: (currentModel, supportedModel) => currentModel.startsWith(supportedModel),
    };
    const hiddenReasoningModels: { name: string; func: MatchingFunc }[] = [
        { name: 'gpt-4.5', func: FUNCS.startsWith },
        { name: 'o1', func: FUNCS.startsWith },
        { name: 'o3', func: FUNCS.startsWith },
        { name: 'gemini-2.0-flash-thinking-exp', func: FUNCS.startsWith },
        { name: 'gemini-2.0-pro-exp', func: FUNCS.startsWith },
    ];
    const model = getReasoningShellContext().getChatCompletionModel() || '';
    return hiddenReasoningModels.some(({ name, func }) => func(model, name));
}

// React owns reasoning updates; extensions still expect this callable on the context.
export const updateReasoningUI = (): void => {};

/**
 * Enum for representing the state of reasoning
 */
export const ReasoningState = {
    None: 'none',
    Thinking: 'thinking',
    Done: 'done',
    Hidden: 'hidden',
} as const;

export type ReasoningStateValue = (typeof ReasoningState)[keyof typeof ReasoningState];
