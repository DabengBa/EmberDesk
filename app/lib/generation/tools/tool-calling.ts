import toastr from '../../notifications.ts';
import { DOMPurify } from '../../shared-libs.ts';

import { chat } from '../../../stores/chat-store.ts';
import { main_api } from '../../settings/workspace-settings.ts';
import { getGeneratingApi, getGeneratingModel } from '../facade.ts';
import { system_avatar, systemUserName } from '../../constants.ts';
import { saveChatConditional } from '../../chat/chat-ops-service.ts';
import { eventSource, event_types } from '../../events.ts';
import { feature_settings } from '../ui-ports.ts';
import { getRegexedString, regex_placement } from '../../regex/engine.ts';
import { addOneMessage, updateMessageBlock } from '../../chat/messages/message-service.ts';
import { chat_completion_sources, oai_settings } from '../openai/openai-context.ts';
import { model_list } from '../openai/openai-connection.ts';
import { getChatCompletionModel } from '../openai/openai-parameters.ts';
import { Popup } from '../ui-ports.ts';
import { hasEnabledToolBindings } from '../../tool-bindings-core.ts';
import { formatPipelineTagMarkup, getPipelineRunState, validatePipelineToolCalls } from '../pipeline/reply-pipeline-core.ts';

import { ToolDefinition } from './tool-definition.ts';
import { pipelineCardDisplay, formatToolInvocationMessage } from './tool-invocation-card.ts';
import { parseToolCalls as parseToolCallsInto, getToolCallsFromData, isToolCallingSupported as isToolCallingSupportedFor } from './tool-call-parsing.ts';
import { invokeFunctionTools as invokeFunctionToolsInto } from './tool-invocation-dispatch.ts';
/**
 * @typedef {object} ToolInvocation
 * @property {string} id - A unique identifier for the tool invocation.
 * @property {string} displayName - The display name of the tool.
 * @property {string} name - The name of the tool.
 * @property {string} parameters - The parameters for the tool invocation.
 * @property {string} result - The result of the tool invocation.
 * @property {string?} signature - The thought signature associated with the tool invocation.
 * @property {string?} reasoning - The plaintext reasoning associated with this tool call turn.
 * @property {boolean} [error] - Whether the tool invocation failed.
 */

/**
 * @typedef {object} ToolInvocationResult
 * @property {ToolInvocation[]} invocations Tool invocations (both successful and failed)
 * @property {Error[]} errors Errors that occurred during tool invocation
 * @property {string[]} stealthCalls Names of stealth tools that were invoked
 */

/**
 * @typedef {object} ToolRegistration
 * @property {string} name - The name of the tool.
 * @property {string} displayName - The display name of the tool.
 * @property {string} description - A description of the tool.
 * @property {object} parameters - The parameters for the tool.
 * @property {function} action - The action to perform when the tool is invoked.
 * @property {function} [formatMessage] - A function to format the tool call message.
 * @property {function} [shouldRegister] - A function to determine if the tool should be registered.
 * @property {boolean} [stealth] - A tool call result will not be shown in the chat. No follow-up generation will be performed.
 */

/**
 * @typedef {object} ToolDefinitionOpenAI
 * @property {string} type - The type of the tool.
 * @property {object} function - The function definition.
 * @property {string} function.name - The name of the function.
 * @property {string} function.description - The description of the function.
 * @property {object} function.parameters - The parameters of the function.
 * @property {function} toString - A function to convert the tool to a string.
 */

/**
 * A class that manages the registration and invocation of tools.
 */
export class ToolManager {
    /**
     * A map of tool names to tool definitions.
     * @type {Map<string, ToolDefinition>}
     */
    static #tools = new Map();

    /**
     * The maximum number of times to recurse when parsing tool calls.
     * @type {number}
     */
    static RECURSE_LIMIT = 5;

    /**
     * Returns an Array of all tools that have been registered.
     * @type {ToolDefinition[]}
     */
    static get tools() {
        return Array.from(this.#tools.values());
    }

    /**
     * Registers a new tool with the tool registry.
     * @param {ToolRegistration} tool The tool to register.
     */
    static registerFunctionTool({ name, displayName, description, parameters, action, formatMessage, shouldRegister, stealth }: any) {
        // Convert WIP arguments
        if (typeof arguments[0] !== 'object') {
            [name, description, parameters, action] = arguments;
        }

        if (this.#tools.has(name)) {
            console.warn(`[ToolManager] A tool with the name "${name}" has already been registered. The definition will be overwritten.`);
        }

        const definition = new ToolDefinition(
            name,
            displayName,
            description,
            parameters,
            action,
            formatMessage,
            shouldRegister,
            stealth,
        );
        this.#tools.set(name, definition);
        console.log('[ToolManager] Registered function tool:', definition);
    }

    /**
     * Removes a tool from the tool registry.
     * @param {string} name The name of the tool to unregister.
     */
    static unregisterFunctionTool(name: any) {
        if (!this.#tools.has(name)) {
            return;
        }

        this.#tools.delete(name);
        console.log(`[ToolManager] Unregistered function tool: ${name}`);
    }

    /**
    * Parse tool call parameters -- they're usually JSON, but they can also be empty strings (which are not valid JSON apparently).
    * @param {object} parameters The parameters for a tool call, usually a string with JSON inside
    * @returns {object} The parsed parameters
    */
    static #parseParameters(parameters: any) {
        return parameters === ''
            ? {}
            : typeof parameters === 'string'
                ? JSON.parse(parameters)
                : parameters;
    }

    /**
     * Invokes a tool by name. Returns the result of the tool's action function.
     * @param {string} name The name of the tool to invoke.
     * @param {object} parameters Function parameters. For example, if the tool requires a "name" parameter, you would pass {name: "value"}.
     * @returns {Promise<string|Error>} The result of the tool's action function. If an error occurs, null is returned. Non-string results are JSON-stringified.
     */
    static async invokeFunctionTool(name: any, parameters: any) {
        try {
            if (!this.#tools.has(name)) {
                throw new Error(`No tool with the name "${name}" has been registered.`);
            }

            const invokeParameters = this.#parseParameters(parameters);
            const tool = this.#tools.get(name);
            const result = await tool.invoke(invokeParameters);
            return typeof result === 'string' ? result : JSON.stringify(result);
        } catch (error) {
            console.error(`[ToolManager] An error occurred while invoking the tool "${name}":`, error);

            if (error instanceof Error) {
                error.cause = name;
                return error;
            }

            return new Error('Unknown error occurred while invoking the tool.', { cause: name });
        }
    }

    /**
     * Checks if a tool is a stealth tool.
     * @param {string} name The name of the tool to check.
     * @returns {boolean} Whether the tool is a stealth tool.
     */
    static isStealthTool(name: any) {
        if (!this.#tools.has(name)) {
            return false;
        }

        const tool = this.#tools.get(name);
        return !!tool.stealth;
    }

    /**
     * Formats a message for a tool call by name.
     * @param {string} name The name of the tool to format the message for.
     * @param {object} parameters Function tool call parameters.
     * @returns {Promise<string>} The formatted message for the tool call.
     */
    static async formatToolCallMessage(name: any, parameters: any) {
        if (!this.#tools.has(name)) {
            return `Invoked unknown tool: ${name}`;
        }

        try {
            const tool = this.#tools.get(name);
            const formatParameters = this.#parseParameters(parameters);
            return await tool.formatMessage(formatParameters);
        } catch (error) {
            console.error(`[ToolManager] An error occurred while formatting the tool call message for "${name}":`, error);
            return `Invoking tool: ${name}`;
        }
    }

    /**
     * Gets the display name of a tool by name.
     * @param {string} name
     * @returns {string} The display name of the tool.
     */
    static getDisplayName(name: any) {
        if (!this.#tools.has(name)) {
            return name;
        }

        const tool = this.#tools.get(name);
        return tool.displayName || name;
    }

    /**
     * Register function tools for the next chat completion request.
     * @param {object} data Generation data
     */
    static async registerFunctionToolsOpenAI(data: any) {
        const tools = [];

        for (const tool of ToolManager.tools) {
            const register = await tool.shouldRegister();
            if (!register) {
                console.log('[ToolManager] Skipping tool registration:', tool);
                continue;
            }
            tools.push(tool.toFunctionOpenAI());
        }

        if (tools.length) {
            console.log('[ToolManager] Registered function tools:', tools);

            data.tools = tools;
            data.tool_choice = feature_settings.tool_choice_required ? 'required' : 'auto';
        }
    }

    /**
     * Utility function to parse tool calls from a parsed response.
     * @param {any[]} toolCalls The tool calls to update.
     * @param {any} parsed The parsed response from the OpenAI API.
     * @param {object} toolSignatures Optional mapping of tool call IDs to thought signatures.
     * @returns {void}
     */
    static parseToolCalls(toolCalls: any, parsed: any, toolSignatures: Record<string, any> = {}) {
        parseToolCallsInto(toolCalls, parsed, toolSignatures, {
            isToolCallingSupported: () => ToolManager.isToolCallingSupported(),
            console,
        });
    }

    /**
     * Checks if tool calling is supported for the current settings and generation type.
     * @param {ChatCompletionSettings} settings Optional chat completion settings
     * @param {string} model Optional model name
     * @returns {boolean} Whether tool calling is supported for the given type
     */
    static isToolCallingSupported(settings = null, model = null) {
        return isToolCallingSupportedFor(settings, model, {
            oai_settings,
            getChatCompletionModel,
            main_api,
            getPipelineRunState,
            hasEnabledToolBindings,
            feature_settings,
            chat_completion_sources,
            model_list,
        });
    }

    /**
     * Checks if tool calls can be performed for the current settings and generation type.
     * @param {string} type Generation type
     * @param {ChatCompletionSettings} settings Optional chat completion settings
     * @param {string} model Optional model name
     * @returns {boolean} Whether tool calls can be performed for the given type
     */
    static canPerformToolCalls(type: any, settings: any = null, model: any = null) {
        settings = settings ?? oai_settings;
        model = model ?? getChatCompletionModel(settings);
        const noToolCallTypes = ['quiet', 'chat_memory'];
        const isSupported = ToolManager.isToolCallingSupported(settings, model);
        return isSupported && !noToolCallTypes.includes(type);
    }

    /**
     * Utility function to get tool calls from the response data.
     * @param {any} data Response data
     * @returns {any[]} Tool calls from the response data
     */
    static #getToolCallsFromData(data: any) {
        return getToolCallsFromData(data, { getPipelineRunState });
    }

    /**
     * Checks if the response data contains tool calls.
     * @param {object} data Response data
     * @returns {boolean} Whether the response data contains tool calls
     */
    static hasToolCalls(data: any) {
        const toolCalls = ToolManager.#getToolCallsFromData(data);
        return Array.isArray(toolCalls) && toolCalls.length > 0;
    }

    /**
     * Check for function tool calls in the response data and invoke them.
     * @param {any} data Reply data
     * @returns {Promise<ToolInvocationResult>} Successful tool invocations
     */
    static async invokeFunctionTools(data: any, { reasoningText = null, assistantMessage = null, ownsRun = () => true }: Record<string, any> = {}) {
        return invokeFunctionToolsInto(data, { reasoningText, assistantMessage, ownsRun }, {
            validatePipelineToolCalls,
            getPipelineRunState,
            toastr,
            getDisplayName: (name: any) => ToolManager.getDisplayName(name),
            isStealthTool: (name: any) => ToolManager.isStealthTool(name),
            formatToolCallMessage: (name: any, params: any) => ToolManager.formatToolCallMessage(name, params),
            invokeFunctionTool: (name: any, params: any) => ToolManager.invokeFunctionTool(name, params),
        });
    }

    /** Run-level card display, delegated to the dedicated card renderer. */
    static #pipelineCardDisplay(invocations: any) {
        return pipelineCardDisplay(invocations);
    }

    /** Formats tool invocations as one card, delegated to the dedicated card renderer. */
    static #formatToolInvocationMessage(invocations: any) {
        return formatToolInvocationMessage(invocations);
    }

    /**
     * Builds the tag-based pipeline markup that is folded into the reply
     * message: one `&lt;{tool}&gt;text&lt;/{tool}&gt;` block per step — the
     * tag DELIMITERS are stored escaped, so the message displays the tag
     * names literally as text (sanitizers would otherwise eat unknown
     * elements and merge the sections). Regexes (markdownOnly at display,
     * promptOnly pre-send) match the `&lt;tag&gt;` entities to restyle or
     * strip a block. The final step's tag carries the reply text RAW — its
     * own markup (`<plot-options>`, chip row) stays live.
     * @param {ToolInvocation[]} invocations Merged run invocations
     * @param {string} [finalText] Reply text for the last step's tag
     * @returns {string} Tag markup for `mes`
     */
    static formatPipelineTagMarkup(invocations: any, finalText = '') {
        return formatPipelineTagMarkup(invocations, finalText);
    }

    /** Build the same card for persisted tool calls and transient Pipeline progress. */
    static createToolInvocationMessage(invocations: any) {
        const pipelineMeta = invocations.find((invocation: any) => invocation?.pipeline)?.pipeline ?? null;
        return {
            name: systemUserName,
            force_avatar: system_avatar,
            is_system: true,
            is_user: false,
            mes: getRegexedString(ToolManager.#formatToolInvocationMessage(invocations), regex_placement.AI_OUTPUT),
            extra: {
                isSmallSys: true,
                tool_invocations: invocations,
                api: getGeneratingApi(),
                model: pipelineMeta ? null : getGeneratingModel(),
                ...(pipelineMeta ? {
                    reply_pipeline_run: pipelineMeta.runId ?? null,
                    reply_pipeline_step: invocations.at(-1)?.pipeline?.stepId ?? null,
                    reply_pipeline_display: ToolManager.#pipelineCardDisplay(invocations),
                } : {}),
            },
        };
    }

    /**
     * Saves function tool invocations as one card message per turn.
     * Pipeline rounds merge into the card created by their first round
     * (matched by `reply_pipeline_run`) instead of adding a message each —
     * one user turn = one card. The card `mes` passes through AI_OUTPUT
     * regexes at write time, so users can restyle/restructure it like a reply.
     * @param {ToolInvocation[]} invocations Successful tool invocations
     */
    static async saveFunctionToolInvocations(invocations: any, { ownsRun = () => true }: Record<string, any> = {}) {
        const targetChat = chat;
        const isCurrent = () => chat === targetChat && ownsRun();
        if (!Array.isArray(invocations) || invocations.length === 0 || !isCurrent()) {
            return;
        }
        const runId = invocations.find(invocation => invocation?.pipeline?.runId)?.pipeline?.runId ?? null;
        await eventSource.emit(event_types.TOOL_CALLS_PERFORMED, invocations);
        if (!isCurrent()) return;

        if (runId) {
            const index = (targetChat as any).findLastIndex((message: any) => Array.isArray(message?.extra?.tool_invocations)
                && message.extra.reply_pipeline_run === runId);
            if (index >= 0) {
                const message = targetChat[index];
                message.extra.tool_invocations.push(...invocations);
                const merged = message.extra.tool_invocations;
                message.extra.reply_pipeline_step = merged.at(-1)?.pipeline?.stepId ?? message.extra.reply_pipeline_step;
                message.extra.reply_pipeline_display = ToolManager.#pipelineCardDisplay(merged);
                message.mes = getRegexedString(ToolManager.#formatToolInvocationMessage(merged), regex_placement.AI_OUTPUT);
                updateMessageBlock(index, message);
                await eventSource.emit(event_types.TOOL_CALLS_RENDERED, invocations);
                if (!isCurrent()) return;
                await saveChatConditional(isCurrent);
                return;
            }
        }

        const message = ToolManager.createToolInvocationMessage(invocations);
        targetChat.push(message);
        addOneMessage(message);
        await eventSource.emit(event_types.TOOL_CALLS_RENDERED, invocations);
        if (!isCurrent()) return;
        await saveChatConditional(isCurrent);
    }

    /**
     * Shows an error message for tool calls.
     * @param {Error[]} errors Errors that occurred during tool invocation
     * @returns {void}
     */
    static showToolCallError(errors: any) {
        toastr.error('An error occurred while invoking function tools. Click here for more details.', 'Tool Calling', {
            onclick: () => Popup.show.text('Tool Calling Errors', DOMPurify.sanitize(errors.map((e: any) => `${e.cause}: ${e.message}`).join('<br>'))),
            timeOut: 5000,
        });
    }
}
