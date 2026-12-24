import { stringify } from './tool-definition.ts';
import { getToolCallsFromData } from './tool-call-parsing.ts';

/** Invokes function tools found in reply data, collecting invocation/error/stealth results. */
export async function invokeFunctionTools(data: any, { reasoningText = null, assistantMessage = null, ownsRun = () => true }, deps: any) {
    const { validatePipelineToolCalls, getPipelineRunState, toastr, getDisplayName, isStealthTool, formatToolCallMessage, invokeFunctionTool } = deps;
    /** @type {ToolInvocationResult} */
    const result: { invocations: any[]; errors: any[]; stealthCalls: any[] } = {
        invocations: [],
        errors: [],
        stealthCalls: [],
    };
    const toolCalls = getToolCallsFromData(data, { getPipelineRunState });

    if (!Array.isArray(toolCalls) || !ownsRun()) {
        return result;
    }
    const assistant = assistantMessage ?? data?.choices?.find((choice: any) => choice.index === 0)?.message ?? data?.message
        ?? { role: 'assistant', content: null, ...(reasoningText ? { reasoning: reasoningText } : {}), tool_calls: toolCalls };
    validatePipelineToolCalls(toolCalls, assistant);


    for (const toolCall of toolCalls) {
        if (!ownsRun()) return result;
        if (!toolCall || !toolCall.function || typeof toolCall.function !== 'object') {
            continue;
        }

        console.log('[ToolManager] Function tool call:', toolCall);
        const id = toolCall.id;
        const parameters = toolCall.function.arguments;
        const name = toolCall.function.name;
        if (getPipelineRunState()) {
            const args = typeof parameters === 'string' ? JSON.parse(parameters) : parameters;
            result.invocations.push({ id, displayName: getPipelineRunState().steps[getPipelineRunState().index].tool, name: 'submit_story', parameters: stringify(parameters), result: args.content, error: false, signature: toolCall.signature || null, reasoning: reasoningText || null });
            continue;
        }
        const displayName = getDisplayName(name);
        const isStealth = !getPipelineRunState() && isStealthTool(name);
        const message = await formatToolCallMessage(name, parameters);
        if (!ownsRun()) return result;
        const toast = message && toastr.info(message, 'Tool Calling', { timeOut: 0 });
        let toolResult;
        try {
            toolResult = await invokeFunctionTool(name, parameters);
        } finally {
            toastr.clear(toast);
        }
        if (!ownsRun()) return result;
        console.log('[ToolManager] Function tool result:', result);

        // Handle tool errors — still create an invocation so the LLM sees the failure
        if (toolResult instanceof Error) {
            result.errors.push(toolResult);
            if (isStealth) {
                result.stealthCalls.push(name);
            } else {
                result.invocations.push({
                    id,
                    displayName,
                    name,
                    parameters: stringify(parameters),
                    result: toolResult.toString(),
                    error: true,
                    signature: toolCall.signature || null,
                    reasoning: reasoningText || null,
                });
            }
            continue;
        }

        // Don't save stealth tool invocations
        if (isStealth) {
            result.stealthCalls.push(name);
            continue;
        }

        const invocation = {
            id,
            displayName,
            name,
            parameters: stringify(parameters),
            result: toolResult,
            error: false,
            signature: toolCall.signature || null,
            reasoning: reasoningText || null,
        };
        result.invocations.push(invocation);
    }

    return result;
}
