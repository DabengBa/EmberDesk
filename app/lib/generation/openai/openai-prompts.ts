import { INJECTION_POSITION, Prompt } from '../presets/PromptManager.ts';
import { ToolManager } from '../tools/tool-calling.ts';
import { isImageInliningSupportedForSettings } from './openai-provider-capabilities.ts';
import { PIPELINE_STORY_TOOL, pipelineStepTool } from '../pipeline/reply-pipeline-core.ts';
import { openAIContext, oai_settings } from './openai-context.ts';
import { promptManager, formatWorldInfo } from './openai-prompt-manager.ts';
import { populateChatHistory } from './openai-history.ts';
import { tokenHandler, Message } from './openai-message.ts';
import { MessageCollection } from './openai-message-collection.ts';

/**
 * This function populates the injections in the conversation.
 *
 * @param {Prompt[]} prompts - Array containing injection prompts.
 * @param {Object[]} messages - Array containing all messages.
 * @returns {Promise<Object[]>} - Array containing all messages with injections.
 */
async function populationInjectionPrompts(prompts: any, messages: any, extensionPrompts: any) {
    let totalInsertedMessages = 0;

    const roleTypes: Record<string, any> = {
        'system': openAIContext.extension_prompt_roles.SYSTEM,
        'user': openAIContext.extension_prompt_roles.USER,
        'assistant': openAIContext.extension_prompt_roles.ASSISTANT,
    };

    const maxDepth = openAIContext.getExtensionPromptMaxDepth();
    for (let i = 0; i <= maxDepth; i++) {
        // Get prompts for current depth
        const depthPrompts = prompts.filter((prompt: any) => prompt.injection_depth === i && prompt.content);

        const roleMessages = [];
        const separator = '\n';
        const wrap = false;

        // Group prompts by priority
        const extensionPromptsOrder = '100';
        const orderGroups: Record<string, any[]> = {
            [extensionPromptsOrder]: [],
        };
        for (const prompt of depthPrompts) {
            const order = prompt.injection_order ?? 100;
            if (!orderGroups[order]) {
                orderGroups[order] = [];
            }
            orderGroups[order].push(prompt);
        }

        // Process each order group in order (b - a = low to high ; a - b = high to low)
        const orders = Object.keys(orderGroups).sort((a, b) => +b - +a);
        for (const order of orders) {
            const orderPrompts = orderGroups[order];

            // Order of priority for roles (most important go lower)
            const roles = ['system', 'user', 'assistant'];
            for (const role of roles) {
                const rolePrompts = orderPrompts
                    .filter((prompt: any) => prompt.role === role)
                    .map((x: any) => x.content)
                    .join(separator);

                // Get extension prompt
                const extensionPrompt = order === extensionPromptsOrder
                    ? await openAIContext.getExtensionPrompt(openAIContext.extension_prompt_types.IN_CHAT, i, separator, roleTypes[role], wrap, extensionPrompts)
                    : '';
                const jointPrompt = [rolePrompts, extensionPrompt].filter(x => x).map(x => x.trim()).join(separator);

                if (jointPrompt && jointPrompt.length) {
                    roleMessages.push({ 'role': role, 'content': jointPrompt, injected: true });
                }
            }
        }

        if (roleMessages.length) {
            const injectIdx = i + totalInsertedMessages;
            messages.splice(injectIdx, 0, ...roleMessages);
            totalInsertedMessages += roleMessages.length;
        }
    }

    messages = messages.reverse();
    return messages;
}

/**
 * @param {number} position - Prompt position in the extensions object.
 * @returns {string|false} - The prompt position for prompt collection.
 */
function getPromptPosition(position: any) {
    if (position == openAIContext.extension_prompt_types.BEFORE_PROMPT) {
        return 'start';
    }

    if (position == openAIContext.extension_prompt_types.IN_PROMPT) {
        return 'end';
    }

    return false;
}

/**
 * Gets a Chat Completion role based on the prompt role.
 * @param {number} role Role of the prompt.
 * @returns {string} Mapped role.
 */
function getPromptRole(role: any) {
    switch (role) {
        case openAIContext.extension_prompt_roles.SYSTEM:
            return 'system';
        case openAIContext.extension_prompt_roles.USER:
            return 'user';
        case openAIContext.extension_prompt_roles.ASSISTANT:
            return 'assistant';
        default:
            return 'system';
    }
}

/**
 * Populate a chat conversation by adding prompts to the conversation and managing system and user prompts.
 *
 * @param {import('../presets/PromptManager.ts').PromptCollection} prompts - PromptCollection containing all prompts where the key is the prompt identifier and the value is the prompt object.
 * @param {ChatCompletion} chatCompletion - An instance of ChatCompletion class that will be populated with the prompts.
 * @param {Object} options - An object with optional settings.
 * @param {string} options.bias - A bias to be added in the conversation.
 * @param {string} options.quietPrompt - Instruction prompt for extras
 * @param {string} options.quietImage - Image prompt for extras
 * @param {string} options.type - The type of the chat.
 * @param {object[]} options.messages - Array containing all messages.
 * @returns {Promise<void>}
 */
export async function populateChatCompletion(prompts: any, chatCompletion: any, { bias, quietPrompt: _quietPrompt, quietImage, type, messages, extensionPrompts, assemblySettings = oai_settings, pipelineHistory = false, pipelineBudgetStep = null }: any) {
    // Helper function for preparing a prompt, that already exists within the prompt collection, for completion
    const addToChatCompletion = createPromptAppender(prompts, chatCompletion);

    chatCompletion.reserveBudget(3); // every reply is primed with <|start|>assistant<|message|>
    // Character and world information
    await addToChatCompletion('worldInfo');
    await addToChatCompletion('charDescription');

    // Collection of control prompts that will always be positioned last
    chatCompletion.setOverriddenPrompts(prompts.overriddenPrompts);
    const controlPrompts = new MessageCollection('controlPrompts');

    // Add quiet prompt to control prompts
    // This should always be last, even in control prompts. Add all further control prompts BEFORE this prompt
    const quietPromptMessage = await Message.fromPromptAsync(prompts.get('quietPrompt')) ?? null;
    if (quietPromptMessage && quietPromptMessage.content) {
        if (isImageInliningSupportedForSettings(assemblySettings, { mainApi: openAIContext.main_api }) && quietImage) {
            await quietPromptMessage.addImage(quietImage);
        }

        controlPrompts.add(quietPromptMessage);
    }

    chatCompletion.reserveBudget(controlPrompts);

    // Add ordered user prompts
    const userRelativePrompts = prompts.collection
        .filter((prompt: any) => false === prompt.system_prompt && prompt.injection_position !== INJECTION_POSITION.ABSOLUTE)
        .reduce((acc: any, prompt: any) => {
            acc.push(prompt.identifier);
            return acc;
        }, []);
    const absolutePrompts = prompts.collection
        .filter((prompt: any) => prompt.injection_position === INJECTION_POSITION.ABSOLUTE)
        .reduce((acc: any, prompt: any) => {
            acc.push(prompt);
            return acc;
        }, []);

    for (const identifier of userRelativePrompts) {
        await addToChatCompletion(identifier);
    }

    // Bias
    if (bias && bias.trim().length) await addToChatCompletion('bias');

    // 'before' anchors to the top of the ordered prompt block; 'end' anchors
    // just before the chat history (where the retired main prompt used to end).
    // The chatHistory collection is created early so both anchors exist by the
    // time extension prompts are injected.
    const injectAnchored = createAnchoredInjector(chatCompletion, absolutePrompts);

    // Create the chatHistory collection early so extension prompts can anchor
    // relative to it before populateChatHistory fills it with chat messages.
    if (prompts.has('chatHistory') && !chatCompletion.has('chatHistory')) {
        chatCompletion.add(new MessageCollection('chatHistory'), prompts.index('chatHistory'));
    }

    // Relative extension prompts anchor around the chat history
    for (const prompt of prompts.collection.filter((p: any) => p.extension && p.position)) {
        await injectAnchored(prompt, prompt.position);
    }

    // Pre-allocation of tokens for tool data
    if (ToolManager.canPerformToolCalls(type)) {
        const toolData = {};
        await ToolManager.registerFunctionToolsOpenAI(toolData);
        const toolMessage = pipelineHistory
            ? [{ role: 'system', content: JSON.stringify([pipelineBudgetStep ? pipelineStepTool(pipelineBudgetStep) : PIPELINE_STORY_TOOL]) }]
            : [{ role: 'user', content: JSON.stringify(toolData) }];
        const toolTokens = await tokenHandler.countAsync(toolMessage, pipelineHistory, undefined);
        chatCompletion.reserveBudget(toolTokens);
    }

    // Add in-chat injections
    messages = await populationInjectionPrompts(absolutePrompts, messages, extensionPrompts);

    await populateChatHistory(messages, prompts, chatCompletion, assemblySettings, pipelineHistory);

    chatCompletion.freeBudget(controlPrompts);
    if (controlPrompts.collection.length) chatCompletion.add(controlPrompts);
}

function createPromptAppender(prompts: any, chatCompletion: any) {
    const addToChatCompletion = async (source: any, target = null) => {
        // We need the prompts array to determine a position for the source.
        if (false === prompts.has(source)) return;

        if (promptManager.isPromptDisabledForActiveCharacter(source)) {
            promptManager.log(`Skipping prompt ${source} because it is disabled`);
            return;
        }

        const prompt = prompts.get(source);

        if (prompt.injection_position === INJECTION_POSITION.ABSOLUTE) {
            promptManager.log(`Skipping prompt ${source} because it is an absolute prompt`);
            return;
        }

        const index = target ? prompts.index(target) : prompts.index(source);
        const collection = new MessageCollection(source);
        const message = await Message.fromPromptAsync(prompt);
        collection.add(message);
        chatCompletion.add(collection, index);
    };
    return addToChatCompletion;
}

function createAnchoredInjector(chatCompletion: any, absolutePrompts: any) {
    const injectAnchored = async (/** @type {Prompt} */ prompt: any, /** @type {string|number} */ position: any) => {
        const message = await Message.fromPromptAsync(prompt);
        if (chatCompletion.has('chatHistory')) {
            if (position === 'end') {
                chatCompletion.insertAtStart(message, 'chatHistory');
            } else {
                const firstId = chatCompletion.getMessages().collection.find((c: any) => c.identifier !== 'chatHistory')?.identifier ?? 'chatHistory';
                chatCompletion.insertAtStart(message, firstId);
            }
        } else {
            // Convert the relative prompt to an injection and place it relative to the chat history
            // Keeping prompts in the same order bucket will squash them together during in-chat injection
            const indexOfChatHistory = absolutePrompts.findIndex((p: any) => p.identifier === 'chatHistory');
            if (indexOfChatHistory >= 0) {
                const chatHistory = absolutePrompts[indexOfChatHistory];
                const promptCopy = new Prompt(prompt);
                promptCopy.role = chatHistory.role;
                promptCopy.injection_position = chatHistory.injection_position;
                promptCopy.injection_depth = chatHistory.injection_depth;
                promptCopy.injection_order = chatHistory.injection_order;
                const newIndex = position === 'end' ? indexOfChatHistory : 0;
                absolutePrompts.splice(newIndex, 0, promptCopy);
            }
        }
    };
    return injectAnchored;
}

/**
 * Combines system prompts with prompt manager prompts
 *
 * @param {Object} options - An object with optional settings.
 * @param {string} options.name2 - The second name to be used in the messages.
 * @param {string} options.worldInfo - The merged world info block for the prompt.
 * @param {string} options.charDescription - Description of the character.
 * @param {string} options.quietPrompt - The quiet prompt to be used in the conversation.
 * @param {string} options.bias - The bias to be added in the conversation.
 * @param {Object} options.extensionPrompts - An object containing additional prompts.
 * @param {string} options.type - The type of generation that triggered the prompt
 * @returns {Promise<Object>} prompts - The prepared and merged system and user-defined prompts.
 */
export async function preparePromptsForChatCompletion({ name2: _name2, worldInfo, charDescription, quietPrompt, bias, extensionPrompts, type }: any) {
    // Create entries for system prompts
    const systemPrompts = [
        // Ordered prompts for which a marker should exist
        { role: 'system', content: formatWorldInfo(worldInfo), identifier: 'worldInfo' },
        { role: 'system', content: formatWorldInfo(charDescription, { wiFormat: oai_settings.description_format }), identifier: 'charDescription' },
        // Unordered prompts without marker
        { role: 'system', content: quietPrompt, identifier: 'quietPrompt' },
        { role: 'assistant', content: bias, identifier: 'bias' },
    ];

    // Anything that is not a chat-bound injection becomes a prompt entry
    for (const key in extensionPrompts) {
        if (Object.hasOwn(extensionPrompts, key)) {
            const prompt = extensionPrompts[key];
            if (['QUIET_PROMPT', 'DEPTH_PROMPT'].includes(key)) continue;
            if (!extensionPrompts[key].value) continue;
            if (![openAIContext.extension_prompt_types.BEFORE_PROMPT, openAIContext.extension_prompt_types.IN_PROMPT].includes(prompt.position)) continue;

            const hasFilter = typeof prompt.filter === 'function';
            if (hasFilter && !await prompt.filter()) continue;

            systemPrompts.push({
                identifier: key.replace(/\W/g, '_'),
                position: getPromptPosition(prompt.position),
                role: getPromptRole(prompt.role),
                content: prompt.value,
                extension: true,
            } as any);
        }
    }

    // This is the prompt order defined by the user. Step-scoped pipeline prompts
    // are NOT part of the captured base; they are appended per round as a tail.
    const prompts = promptManager.getPromptCollection(type);

    // Merge system prompts with prompt manager prompts
    systemPrompts.forEach((prompt: Record<string, any>) => {
        const collectionPrompt = prompts.get(prompt.identifier);

        // Apply system prompt role/depth overrides if they set in the prompt manager
        if (collectionPrompt) {
            // In-Chat / Relative
            prompt.injection_position = collectionPrompt.injection_position ?? prompt.injection_position;
            // Depth for In-Chat
            prompt.injection_depth = collectionPrompt.injection_depth ?? prompt.injection_depth;
            // Priority for In-Chat
            prompt.injection_order = collectionPrompt.injection_order ?? prompt.injection_order;
            // Role (system, user, assistant)
            prompt.role = collectionPrompt.role ?? prompt.role;
        }

        const newPrompt = promptManager.preparePrompt(prompt);
        const markerIndex = prompts.index(prompt.identifier);

        if (-1 !== markerIndex) prompts.collection[markerIndex] = newPrompt;
        else prompts.add(newPrompt);
    });

    return prompts;
}
