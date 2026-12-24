import { eventSource, event_types } from '../../events.ts';
import { getCustomStoppingStrings } from '../ui-ports.ts';
import { ToolManager } from '../tools/tool-calling.ts';
import { getChatCompletionModelFromSettings, isChatCompletionStreaming, isAudioInliningSupportedForSettings, isImageInliningSupportedForSettings, isVideoInliningSupportedForSettings, resolveReasoningEffort, resolveVerbosity } from './openai-provider-capabilities.ts';
import { openAIContext, openai_max_stop_strings, chat_completion_sources, tool_reasoning_modes, oai_settings } from './openai-context.ts';
import { model_list } from './openai-connection.ts';

/**
 * Gets the API model for the selected chat completion source.
 * @param {ChatCompletionSettings} settings Chat completion settings
 * @returns {string} API model
 */
export function getChatCompletionModel(settings: any = null) {
    settings = settings ?? oai_settings;
    const model = getChatCompletionModelFromSettings(settings);

    if (!model && !Object.values(chat_completion_sources).includes(settings.chat_completion_source)) {
        console.error(`Unknown chat completion source: ${settings.chat_completion_source}`);
    }

    return model;
}

/**
 * Models reported by the last successful provider status check.
 * @returns {Array<{id: string}>}
 */
export function getOpenAIModelList() {
    return model_list;
}

/**
 * Sets the primary chat-completion model (React field and /model share this).
 * @param {string} model Model id
 */
export function setOpenAIModel(model: any) {
    const value = String(model ?? '').trim();
    if (!value || oai_settings.openai_model === value) {
        return;
    }
    oai_settings.openai_model = value;
    openAIContext.saveSettingsDebounced();
    void eventSource.emit(event_types.CHATCOMPLETION_MODEL_CHANGED, value);
}

function getVerbosity(settings: any = null) {
    settings = settings ?? oai_settings;
    return resolveVerbosity(settings);
}

/**
 * Gets the reasoning effort for the current chat completion source.
 * @param {object} [settings] Settings object
 * @param {string} [model] Model name
 * @returns {string|undefined} Reasoning effort value
 */
function getReasoningEffort(settings: any = null, model: any = null) {
    settings = settings ?? oai_settings;
    model = model ?? getChatCompletionModel(settings);
    return resolveReasoningEffort(settings, model);
}

/**
 * Build the generation parameter object for an OAI request.
 * @param {ChatCompletionSettings} settings Initial chat completion settings
 * @param {string} model Model name
 * @param {string} type Request type
 * @param {ChatCompletionMessage[]} messages Array of chat completion messages
 * @param {import('../facade.ts').AdditionalRequestOptions} options Additional request options
 * @returns {Promise<object>} Final generation parameters object appropriate for the chat completion source
 */
export async function createGenerationParameters(settings: any, model: any, type: any, messages: any, { jsonSchema = null }: Record<string, any> = {}) {
    if (!Array.isArray(messages)) {
        throw new Error('messages must be an array');
    }
    messages = messages.filter(msg => msg && typeof msg === 'object');

    // "OpenAI-like" sources
    const gptSources = [
        chat_completion_sources.OPENAI,
    ];

    const stream = isChatCompletionStreaming(settings, model, type);

    const generate_data: Record<string, any> = {
        'type': type,
        'messages': messages,
        'model': model,
        'temperature': Number(settings.temp_openai),
        'frequency_penalty': Number(settings.freq_pen_openai),
        'presence_penalty': Number(settings.pres_pen_openai),
        'top_p': Number(settings.top_p_openai),
        'max_tokens': settings.openai_max_tokens,
        'stream': stream,
        'stop': (getCustomStoppingStrings as (...a: any[]) => any)(openai_max_stop_strings),
        'chat_completion_source': settings.chat_completion_source,
        'user_name': openAIContext.name1,
        'char_name': openAIContext.name2,
        'include_reasoning': Boolean(settings.show_thoughts),
        'reasoning_effort': getReasoningEffort(settings, model),
        'verbosity': getVerbosity(settings),
    };


    if (ToolManager.canPerformToolCalls(type, settings, model)) {
        await ToolManager.registerFunctionToolsOpenAI(generate_data);
    }

    // Empty array will produce a validation error
    if (!Array.isArray(generate_data.stop) || !generate_data.stop.length) {
        delete generate_data.stop;
    }

    // Remove stop-strings if not supported by the model
    applyModelParameters(generate_data, settings, model, gptSources);
    if (jsonSchema) {
        generate_data.json_schema = jsonSchema;
    }

    return { generate_data, stream };
}

function applyModelParameters(generate_data: any, settings: any, model: any, gptSources: any) {
    const isVision = (m: any) => ['gpt', 'vision'].every(x => typeof m === 'string' && m.includes(x));
    if (gptSources.includes(settings.chat_completion_source) && isVision(model)) {
        delete generate_data.stop;
    }

    if (settings.chat_completion_source === chat_completion_sources.OPENAI && settings.custom_url) {
        generate_data.custom_url = settings.custom_url;
    }


    // https://console.groq.com/docs/openai

    // https://api-docs.deepseek.com/api/create-chat-completion


    // https://docs.electronhub.ai/api-reference/chat/completions


    // https://docs.z.ai/api-reference/llm/chat-completion


    // https://docs.nano-gpt.com/api-reference/endpoint/chat-completion#temperature-&-nucleus

    // https://platform.moonshot.ai/docs/api/chat#public-service-address

    if (settings.chat_completion_source === chat_completion_sources.OPENAI && /^(o1|o3|o4)/.test(model)) {
        generate_data.max_completion_tokens = generate_data.max_tokens;
        delete generate_data.max_tokens;
        delete generate_data.stop;
        delete generate_data.temperature;
        delete generate_data.top_p;
        delete generate_data.frequency_penalty;
        delete generate_data.presence_penalty;
        if (/^(openai\/)?(o1)/.test(model)) {
            generate_data.messages.forEach((msg: any) => {
                if (msg.role === 'system') {
                    msg.role = 'user';
                }
            });
            delete generate_data.n;
            delete generate_data.tools;
            delete generate_data.tool_choice;
        }
    }

    if (gptSources.includes(settings.chat_completion_source) && /gpt-5/.test(model)) {
        generate_data.max_completion_tokens = generate_data.max_tokens;
        delete generate_data.max_tokens;
        if (/gpt-5-chat-latest/.test(model)) {
            delete generate_data.tools;
            delete generate_data.tool_choice;
        } else if (/gpt-5\.(1|2|3|4)/.test(model) && !/chat-latest/.test(model) && !generate_data.reasoning_effort) {
            delete generate_data.frequency_penalty;
            delete generate_data.presence_penalty;
            delete generate_data.stop;
        } else {
            delete generate_data.temperature;
            delete generate_data.top_p;
            delete generate_data.frequency_penalty;
            delete generate_data.presence_penalty;
            delete generate_data.stop;
        }
    }
}

/**
 * Check if the model supports image inlining
 * @returns {boolean} True if the model supports image inlining
 */
export function isImageInliningSupported() {
    return isImageInliningSupportedForSettings(oai_settings, { mainApi: openAIContext.main_api });
}

/**
 * Check if the model supports video inlining
 * @returns {boolean} True if the model supports video inlining
 */
export function isVideoInliningSupported() {
    return (isVideoInliningSupportedForSettings as (...a: any[]) => any)(oai_settings, { mainApi: openAIContext.main_api });
}

/**
 * Check if the model supports video inlining
 * @returns {boolean} True if the model supports audio inlining
 */
export function isAudioInliningSupported() {
    return isAudioInliningSupportedForSettings(oai_settings, { mainApi: openAIContext.main_api });
}

/**
 * Gets the tool-call reasoning forwarding mode.
 * @param {ChatCompletionSettings} settings Settings object to use
 * @returns {string} Reasoning forwarding mode
 */
function getToolReasoningMode(settings = oai_settings) {
    const mode = String(settings.tool_reasoning_mode ?? '');
    if (Object.values(tool_reasoning_modes).includes(mode)) {
        return mode;
    }
    return tool_reasoning_modes.DISABLED;
}

/**
 * Gets the effective tool-call reasoning forwarding mode.
 * Interleaved thinking requires explicit reasoning requests.
 * @param {ChatCompletionSettings} settings Settings object to use
 * @returns {string} Effective reasoning forwarding mode
 */
export function getEffectiveToolReasoningMode(settings = oai_settings) {
    if (!settings.show_thoughts) {
        return tool_reasoning_modes.DISABLED;
    }

    return getToolReasoningMode(settings);
}

/**
 * Check if the model supports encrypted reasoning signatures.
 * @param {ChatCompletionSettings} settings Settings object to use
 * @returns {boolean} True if reasoning signatures should be included in the request
 */
export function isReasoningSignatureSupported() {
    return false;
}
