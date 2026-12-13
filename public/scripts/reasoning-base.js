import { REASONING_PREFIX, REASONING_SUFFIX, REASONING_SEPARATOR } from './constants.js';
import { requireMessageShellContext } from './message-shell-context.js';
import { chat_completion_sources, getChatCompletionModel, oai_settings } from './openai.js';
/**
 * @typedef {object} ReasoningTemplate
 * @property {string} name - The name of the template
 * @property {string} prefix - Reasoning prefix
 * @property {string} suffix - Reasoning suffix
 * @property {string} separator - Reasoning separator
 */
export const FIXED_REASONING_TEMPLATE = Object.freeze({
    prefix: REASONING_PREFIX,
    suffix: REASONING_SUFFIX,
    separator: REASONING_SEPARATOR,
});
/**
 * Enum representing the type of the reasoning for a message (where it came from)
 * @readonly
 * @enum {string}
 */
export const ReasoningType = {
    Model: 'model',
    Parsed: 'parsed',
    Manual: 'manual',
    Edited: 'edited',
};
/**
 * Extracts the reasoning from the response data.
 * @param {object} data Response data
 * @returns {string} Extracted reasoning
 */
export function extractReasoningFromData(data, {
    mainApi = null,
    ignoreShowThoughts = false,
    textGenType: _textGenType = null,
    chatCompletionSource = null,
} = {}) {
    switch (mainApi ?? requireMessageShellContext().state.main_api) {
        case 'openai':
            if (!ignoreShowThoughts && !oai_settings.show_thoughts) break;
            switch (chatCompletionSource ?? oai_settings.chat_completion_source) {
                case chat_completion_sources.DEEPSEEK:
                    return data?.choices?.[0]?.message?.reasoning_content ?? '';
                case chat_completion_sources.XAI:
                    return data?.choices?.[0]?.message?.reasoning_content ?? '';
                case chat_completion_sources.MISTRALAI:
                    return data?.choices?.[0]?.message?.content?.[0]?.thinking?.map(part => part.text)?.filter(x => x)?.join('\n\n') ?? '';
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
    return '';
}
/**
 * Extracts encrypted reasoning signature from the response data.
 * These signatures are used to maintain reasoning context across multi-turn conversations.
 * @param {object} data Response data
 * @param {object} [options] Optional parameters
 * @param {string|null} [options.mainApi] Override for main API
 * @param {string|null} [options.chatCompletionSource] Override for chat completion source
 * @returns {string?} Encrypted signature of the reasoning text
 */
export function extractReasoningSignatureFromData(data, {
    mainApi = null,
} = {}) {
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
/**
 * Check if the model supports reasoning, but does not send back the reasoning
 * @returns {boolean} True if the model supports reasoning
 */
export function isHiddenReasoningModel() {
    if (requireMessageShellContext().state.main_api !== 'openai') {
        return false;
    }
    /** @typedef {{ (currentModel: string, supportedModel: string): boolean }} MatchingFunc */
    /** @type {Record.<string, MatchingFunc>} */
    const FUNCS = {
        equals: (currentModel, supportedModel) => currentModel === supportedModel,
        startsWith: (currentModel, supportedModel) => currentModel.startsWith(supportedModel),
    };
    /** @type {{ name: string; func: MatchingFunc; }[]} */
    const hiddenReasoningModels = [
        { name: 'gpt-4.5', func: FUNCS.startsWith },
        { name: 'o1', func: FUNCS.startsWith },
        { name: 'o3', func: FUNCS.startsWith },
        { name: 'gemini-2.0-flash-thinking-exp', func: FUNCS.startsWith },
        { name: 'gemini-2.0-pro-exp', func: FUNCS.startsWith },
    ];
    const model = getChatCompletionModel() || '';
    const isHidden = hiddenReasoningModels.some(({ name, func }) => func(model, name));
    return isHidden;
}
/**
 * Updates the Reasoning UI for a specific message
 * @param {number|JQuery<HTMLElement>|HTMLElement} messageIdOrElement The message ID or the message element
 * @param {Object} [options={}] - Optional arguments
 * @param {boolean} [options.reset=false] - Whether to reset state, and not take the current mess properties (for example when swiping)
 */
export function updateReasoningUI(_messageIdOrElement, _options = {}) {}
/**
 * Enum for representing the state of reasoning
 * @readonly
 * @enum {string}
 */
export const ReasoningState = {
    None: 'none',
    Thinking: 'thinking',
    Done: 'done',
    Hidden: 'hidden',
};
