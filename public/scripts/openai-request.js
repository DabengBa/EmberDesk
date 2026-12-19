import toastr from '/react/login/workspace/notifications.js';
import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { getRequestHeaders } from '/react/login/workspace/foundation.js';
import { getEventSourceStream } from './sse-stream.js';
import { countTokensOpenAIAsync } from '/react/login/workspace/foundation.js';
import { t } from '/react/login/workspace/foundation.js';
import { ToolManager } from './tool-calling.js';
import { getFallbackOpenAIModel } from '/react/login/workspace/generation-compat.js';
import { createPipelineToolCompatibilityError, getPipelineRunState, pipelineModelRemovesTools } from './reply-pipeline-core.js';
import { oai_settings } from './openai-context.js';
import { normalizeMessageForTokenCount } from './openai-assembly.js';
import { tryParseStreamingError, checkQuotaError, checkModerationError } from './openai-stream-errors.js';
import { getChatCompletionModel, createGenerationParameters } from './openai-parameters.js';

/**
 * Builds the final chat completion request body without sending it.
 * Shared by sendOpenAIRequest (which emits CHAT_COMPLETION_SETTINGS_READY and
 * fetches) and the prompt-inspector preview (which must not emit or fetch).
 * @param {object} args
 * @param {string} args.type Request type
 * @param {ChatCompletionMessage[]} args.messages Array of chat completion messages
 * @param {object} [args.settings] Cloned settings to build against (defaults to a fresh clone of oai_settings)
 * @param {string} [args.model] Model name (defaults to the settings' resolved model)
 * @param {object} [args.jsonSchema] Structured output schema
 * @param {boolean} [args.emitSettingsReady] Emit CHAT_COMPLETION_SETTINGS_READY so request-shaping listeners (reply pipeline) run
 * @returns {Promise<{generate_data: object, stream: boolean}>}
 */
export async function buildChatCompletionRequest({ type, messages, settings = null, model = null, jsonSchema = null, emitSettingsReady = false } = {}) {
    const requestSettings = settings ?? structuredClone(oai_settings);
    const resolvedModel = model ?? getChatCompletionModel(requestSettings);
    const { generate_data, stream } = await createGenerationParameters(requestSettings, resolvedModel, type, messages, { jsonSchema });
    if (emitSettingsReady && type === 'normal' && getPipelineRunState() && !getPipelineRunState().fallbackRound
        && (pipelineModelRemovesTools(generate_data) || !ToolManager.canPerformToolCalls(type, requestSettings, resolvedModel))) {
        throw createPipelineToolCompatibilityError(resolvedModel);
    }
    if (emitSettingsReady) {
        await eventSource.emit(event_types.CHAT_COMPLETION_SETTINGS_READY, generate_data);
    }
    if (emitSettingsReady && type === 'normal' && getPipelineRunState()) {
        // Every field is projected, not just tool_calls/content: any non-string
        // native field ahead of the call arguments would abort that message's
        // count on the server and silently drop the argument bytes.
        const countableMessages = generate_data.messages.map(normalizeMessageForTokenCount);
        // Use the same per-message convention as history assembly, then add
        // assistant priming once. Full-array counting adds padding for every
        // message and can reject an otherwise fitting captured prefix.
        const messageTokens = 3 + (await Promise.all(countableMessages.map(message => countTokensOpenAIAsync([message]))))
            .reduce((total, tokens) => total + tokens, 0);
        const toolTokens = generate_data.tools?.length
            ? await countTokensOpenAIAsync([{ role: 'system', content: JSON.stringify(generate_data.tools) }], true) : 0;
        const reserved = Number(generate_data.max_completion_tokens ?? generate_data.max_tokens);
        if (!Number.isFinite(reserved) || messageTokens + toolTokens + reserved > Number(requestSettings.openai_max_context)) {
            throw new Error('Reply pipeline: context budget exceeded; captured prefix cannot be trimmed.');
        }
    }
    return { generate_data, stream };
}

/**
 * Send a chat completion request to backend
 * @param {string} type Request type
 * @param {ChatCompletionMessage[]} messages Array of chat completion messages
 * @param {AbortSignal?} signal Abort signal for request cancellation
 * @param {import('../../app/compat/workspace-generation-compat.js').AdditionalRequestOptions} options Additional request options
 * @returns {Promise<unknown>}
 * @throws {Error}
 */
export async function sendOpenAIRequest(type, messages, signal, { jsonSchema = null, fallbackProvider = false, model: requestedModel = null, trace = null } = {}) {
    // Provide default abort signal
    if (!signal) {
        signal = new AbortController().signal;
    }

    const requestSettings = structuredClone(oai_settings);
    if (fallbackProvider) {
        requestSettings.openai_model = getFallbackOpenAIModel(oai_settings);
    }

    const model = requestedModel ?? getChatCompletionModel(requestSettings);

    const { generate_data, stream } = await buildChatCompletionRequest({
        type,
        messages,
        settings: requestSettings,
        model,
        jsonSchema,
        emitSettingsReady: true,
    });

    const generate_url = '/api/backends/chat-completions/generate';
    const response = await fetch(generate_url, {
        method: 'POST',
        body: JSON.stringify(trace ? { ...generate_data, _trace: trace } : generate_data),
        headers: getRequestHeaders(),
        signal: signal,
    });

    if (!response.ok) {
        tryParseStreamingError(response, await response.text());
        throw new Error(`Got response status ${response.status}`);
    }
    if (stream) {
        const eventStream = getEventSourceStream();
        response.body.pipeThrough(eventStream);
        const reader = eventStream.readable.getReader();
        const responseChatCompletionSource = requestSettings.chat_completion_source;
        return async function* streamData() {
            let text = '';
            const toolCalls = [];
            const state = { reasoning: '', images: [], signature: '', toolSignatures: {} };
            while (true) {
                const { done, value } = await reader.read();
                if (done) return;
                const rawData = value.data;
                if (rawData === '[DONE]') return;
                tryParseStreamingError(response, rawData);
                const parsed = JSON.parse(rawData);

                text += getStreamingReply(parsed, state, { chatCompletionSource: responseChatCompletionSource });

                ToolManager.parseToolCalls(toolCalls, parsed, state.toolSignatures);

                yield { text, toolCalls: toolCalls, state: state };
            }
        };
    } else {
        const data = await response.json();

        checkQuotaError(data);
        checkModerationError(data);

        if (data.error) {
            const message = data.error.message || response.statusText || t`Unknown error`;
            toastr.error(message, t`API returned an error`);
            throw new Error(message);
        }

        return data;
    }
}

/**
 * Extracts the reply from the response data from a chat completions-like source
 * @param {object} data Response data from the chat completions-like source
 * @param {object} state Additional state to keep track of
 * @param {object} [options] Additional options
 * @param {string?} [options.chatCompletionSource] Chat completion source
 * @param {boolean?} [options.overrideShowThoughts] Override show thoughts
 * @returns {string} The reply extracted from the response data
 */
export function getStreamingReply(data, _state, { chatCompletionSource: _chatCompletionSource = null, overrideShowThoughts: _overrideShowThoughts = null } = {}) {
    return data.choices?.[0]?.delta?.content ?? data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? '';
}
