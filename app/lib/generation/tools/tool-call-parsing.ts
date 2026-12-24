const INPUT_DELTA_KEY = '__input_json_delta';

/** Recursively applies a streaming tool-call delta to a target object. */
function applyToolCallDelta(target: any, delta: any) {
    for (const key in delta) {
        if (!Object.prototype.hasOwnProperty.call(delta, key)) continue;
        if (key === '__proto__' || key === 'constructor') continue;

        const deltaValue = delta[key];
        const targetValue = target[key];

        if (deltaValue === null || deltaValue === undefined) {
            // Don't reset the value if it already exists
            if (targetValue) {
                continue;
            }
            target[key] = deltaValue;
            continue;
        }

        if (typeof deltaValue === 'string') {
            if (typeof targetValue === 'string') {
                // Concatenate strings
                target[key] = targetValue + deltaValue;
            } else {
                target[key] = deltaValue;
            }
        } else if (typeof deltaValue === 'object' && !Array.isArray(deltaValue)) {
            if (typeof targetValue !== 'object' || targetValue === null || Array.isArray(targetValue)) {
                target[key] = {};
            }
            // Recursively apply deltas to nested objects
            applyToolCallDelta(target[key], deltaValue);
        } else {
            // Assign other types directly
            target[key] = deltaValue;
        }
    }
}

/** Returns the mutable tool-call slot at a choice/index, creating containers as needed. */
function ensureToolCallSlot(toolCalls: any, choiceIndex: any, toolCallIndex: any) {
    if (!Array.isArray(toolCalls[choiceIndex])) {
        toolCalls[choiceIndex] = [];
    }
    if (toolCalls[choiceIndex][toolCallIndex] === undefined) {
        toolCalls[choiceIndex][toolCallIndex] = {};
    }
    return toolCalls[choiceIndex][toolCallIndex];
}

/** Applies OpenAI streamed choice tool-call deltas, transferring signatures when present. */
function applyOpenAiToolCallDeltas(toolCalls: any, parsed: any, toolSignatures: any) {
    for (const choice of parsed.choices) {
        const choiceIndex = (typeof choice.index === 'number') ? choice.index : null;
        const choiceDelta = choice.delta;

        if (choiceIndex === null || !choiceDelta) {
            continue;
        }

        const toolCallDeltas = choiceDelta?.tool_calls;

        if (!Array.isArray(toolCallDeltas)) {
            continue;
        }

        for (const toolCallDelta of toolCallDeltas) {
            const toolCallIndex = toolCallDelta?.index >= 0 ? toolCallDelta.index : toolCallDeltas.indexOf(toolCallDelta);

            if (isNaN(toolCallIndex)) {
                continue;
            }

            const targetToolCall = ensureToolCallSlot(toolCalls, choiceIndex, toolCallIndex);
            applyToolCallDelta(targetToolCall, toolCallDelta);

            // Transfer thought signature if available
            if (Object.hasOwn(toolSignatures, targetToolCall.id)) {
                targetToolCall.signature = toolSignatures[targetToolCall.id];
            }
        }
    }
}

/** Accumulates Anthropic streamed input_json deltas and applies them at content_block_stop. */
function applyAnthropicJsonDelta(toolCalls: any, parsed: any, console: any) {
    if (typeof parsed?.delta === 'object') {
        const choiceIndex = 0;
        const toolCallIndex = parsed?.index ?? 0;
        const targetToolCall = toolCalls[choiceIndex]?.[toolCallIndex];
        if (targetToolCall) {
            if (parsed?.delta?.type === 'input_json_delta') {
                const jsonDelta = parsed?.delta?.partial_json;
                if (!targetToolCall[INPUT_DELTA_KEY]) {
                    targetToolCall[INPUT_DELTA_KEY] = '';
                }
                targetToolCall[INPUT_DELTA_KEY] += jsonDelta;
            }
        }
    }
    if (parsed?.type === 'content_block_stop') {
        const choiceIndex = 0;
        const toolCallIndex = parsed?.index ?? 0;
        const targetToolCall = toolCalls[choiceIndex]?.[toolCallIndex];
        if (targetToolCall) {
            const jsonDeltaString = targetToolCall[INPUT_DELTA_KEY];
            if (jsonDeltaString) {
                try {
                    const jsonDelta = { input: JSON.parse(jsonDeltaString) };
                    delete targetToolCall[INPUT_DELTA_KEY];
                    applyToolCallDelta(targetToolCall, jsonDelta);
                } catch (error) {
                    console.warn('[ToolManager] Failed to apply input JSON delta:', error);
                }
            }
        }
    }
}

/** Parses tool calls from OpenAI/Cohere/Anthropic streamed and non-streamed responses. */
export function parseToolCalls(toolCalls: any, parsed: any, toolSignatures: any, { isToolCallingSupported, console }: any) {
    if (!isToolCallingSupported()) {
        return;
    }
    if (Array.isArray(parsed?.choices)) {
        applyOpenAiToolCallDeltas(toolCalls, parsed, toolSignatures);
    }
    const cohereToolEvents = ['message-start', 'tool-call-start', 'tool-call-delta', 'tool-call-end'];
    if (cohereToolEvents.includes(parsed?.type) && typeof parsed?.delta?.message === 'object') {
        const targetToolCall = ensureToolCallSlot(toolCalls, 0, parsed?.index ?? 0);
        applyToolCallDelta(targetToolCall, parsed.delta.message);
    }
    if (typeof parsed?.content_block === 'object' && parsed?.content_block?.type === 'tool_use') {
        const targetToolCall = ensureToolCallSlot(toolCalls, 0, parsed?.index ?? 0);
        applyToolCallDelta(targetToolCall, parsed.content_block);
    }
    applyAnthropicJsonDelta(toolCalls, parsed, console);
}

/** Attaches encrypted OpenRouter reasoning signatures to their matching tool calls. */
function attachOpenRouterSignatures(choice: any) {
    if (!Array.isArray(choice.message.reasoning_details)) {
        return;
    }
    for (const toolCall of choice.message.tool_calls) {
        const reasoningDetail = choice.message.reasoning_details.find((rd: any) => rd.id === toolCall.id);
        if (reasoningDetail && reasoningDetail.type === 'reasoning.encrypted' && reasoningDetail.data) {
            toolCall.signature = reasoningDetail.data;
        }
    }
}

/** Extracts tool calls from streamed and non-streamed response data. */
export function getToolCallsFromData(data: any, { getPipelineRunState }: any) {
    // Parsed tool calls from streaming data
    if (Array.isArray(data) && data.length > 0 && Array.isArray(data[0])) {
        if (typeof data[0]?.[0]?.tool_calls === 'object') {
            return Array.isArray(data[0]?.[0]?.tool_calls) ? data[0][0].tool_calls : [data[0][0].tool_calls];
        }

        return data[0];
    }

    // Parsed tool calls from non-streaming data
    if (Array.isArray(data?.choices)) {
        // Find a choice with 0-index
        const choice = data.choices.find((choice: any) => choice.index === 0);

        // Malformed call containers must not be mistaken for text-only steps.
        if (getPipelineRunState() && choice?.message?.tool_calls != null && !Array.isArray(choice.message.tool_calls)) {
            return [choice.message.tool_calls];
        }
        if (choice && typeof choice.message === 'object' && Array.isArray(choice.message.tool_calls)) {
            // Add OpenRouter signatures
            attachOpenRouterSignatures(choice);

            return choice.message.tool_calls;
        }
    }

    // Cohere tool calls
    if (typeof data?.message?.tool_calls === 'object') {
        return Array.isArray(data?.message?.tool_calls) ? data.message.tool_calls : [data.message.tool_calls];
    }
}

/** Checks whether tool calling is supported for the current settings and generation type. */
export function isToolCallingSupported(settings: any, model: any, deps: any) {
    const { oai_settings, getChatCompletionModel, main_api, getPipelineRunState, hasEnabledToolBindings, feature_settings, chat_completion_sources, model_list } = deps;
    settings = settings ?? oai_settings;
    model = model ?? getChatCompletionModel(settings);

    if (main_api !== 'openai' || (!settings.reply_pipeline?.enabled && !getPipelineRunState())
        || !hasEnabledToolBindings(feature_settings.tool_bindings)) {
        return false;
    }

    const currentModel = Array.isArray(model_list) ? model_list.find(m => m.id === model) : null;
    if (currentModel) {
        switch (settings.chat_completion_source) {
            case chat_completion_sources.POLLINATIONS:
                return currentModel.tools;
            case chat_completion_sources.FIREWORKS:
                return currentModel.supports_tools;
            case chat_completion_sources.OPENROUTER:
                return currentModel.supported_parameters?.includes('tools');
            case chat_completion_sources.MISTRALAI:
                return currentModel.capabilities?.function_calling;
            case chat_completion_sources.AIMLAPI:
                return currentModel.features?.includes('openai/chat-completion.function');
            case chat_completion_sources.CHUTES:
                return currentModel.supported_features?.includes('tools');
            case chat_completion_sources.ELECTRONHUB:
                return currentModel.metadata?.function_call;
            case chat_completion_sources.WORKERS_AI:
                return Array.isArray(currentModel.properties) && currentModel.properties.some((p: any) => p.property_id === 'function_calling' && p.value === 'true');
        }
    }

    const supportedSources = [
        chat_completion_sources.OPENAI,
        chat_completion_sources.MISTRALAI,
        chat_completion_sources.AIMLAPI,
        chat_completion_sources.GROQ,
        chat_completion_sources.COHERE,
        chat_completion_sources.DEEPSEEK,
        chat_completion_sources.AI21,
        chat_completion_sources.XAI,
        chat_completion_sources.POLLINATIONS,
        chat_completion_sources.MOONSHOT,
        chat_completion_sources.FIREWORKS,
        chat_completion_sources.COMETAPI,
        chat_completion_sources.CHUTES,
        chat_completion_sources.ELECTRONHUB,
        chat_completion_sources.AZURE_OPENAI,
        chat_completion_sources.ZAI,
        chat_completion_sources.SILICONFLOW,
        chat_completion_sources.NANOGPT,
        chat_completion_sources.WORKERS_AI,
        chat_completion_sources.MINIMAX,
    ];
    return supportedSources.includes(settings.chat_completion_source);
}
