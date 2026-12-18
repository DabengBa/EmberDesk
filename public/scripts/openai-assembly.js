import toastr from '/react/login/workspace/notifications.js';
import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { countTokensOpenAIAsync } from '/react/login/workspace/foundation.js';
import { t } from '/react/login/workspace/foundation.js';
import { TokenBudgetExceededError, InvalidCharacterNameError } from './openai-token-handler.js';
import { buildStepPrompt, getPipelineRunState, PIPELINE_FALLBACK_PROMPT } from './reply-pipeline-core.js';
import { openAIContext, oai_settings } from './openai-context.js';
import { promptManager } from './openai-prompt-manager.js';
import { populateChatCompletion, preparePromptsForChatCompletion } from './openai-prompts.js';
import { ChatCompletion } from './openai-completion.js';

export let openai_messages_count = 0;

/**
 * This function populates the injections in the conversation.
 *
 * @param {Prompt[]} prompts - Array containing injection prompts.
 * @param {Object[]} messages - Array containing all messages.
 * @returns {Promise<Object[]>} - Array containing all messages with injections.
 */
export async function populationInjectionPrompts(prompts, messages, extensionPrompts) {
    let totalInsertedMessages = 0;

    const roleTypes = {
        'system': openAIContext.extension_prompt_roles.SYSTEM,
        'user': openAIContext.extension_prompt_roles.USER,
        'assistant': openAIContext.extension_prompt_roles.ASSISTANT,
    };

    const maxDepth = openAIContext.getExtensionPromptMaxDepth();
    for (let i = 0; i <= maxDepth; i++) {
        // Get prompts for current depth
        const depthPrompts = prompts.filter(prompt => prompt.injection_depth === i && prompt.content);

        const roleMessages = [];
        const separator = '\n';
        const wrap = false;

        // Group prompts by priority
        const extensionPromptsOrder = '100';
        const orderGroups = {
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
                    .filter(prompt => prompt.role === role)
                    .map(x => x.content)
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
 * Collects prompts that fire ONLY for a pipeline step tag (not for the base
 * generation type). Shared by live runs and the inspector preview so both
 * assemble the same step tail.
 * @param {string} pipelineStepTag Trigger tag, e.g. 'pipeline:analyze'
 * @param {string} type Generation type receiving the base prompts
 * @returns {{role: string, content: string}[]}
 */
function collectPipelineStepPrompts(pipelineStepTag, type, model) {
    return openAIContext.withGeneratingModel(model, () => {
        const stepPrompts = [];
        for (const entry of promptManager.getPromptOrderForCharacter(promptManager.activeCharacter)) {
            const prompt = promptManager.getPromptById(entry.identifier);
            const triggers = prompt?.injection_trigger ?? [];
            if (!entry.enabled || !triggers.includes(pipelineStepTag) || triggers.includes(type) || triggers.includes('all')) continue;
            const prepared = promptManager.preparePrompt(prompt);
            if (prepared.content) stepPrompts.push({ role: prepared.role, content: prepared.content });
        }
        return stepPrompts;
    });
}

/**
 * Projects a wire message onto the shape the count route can encode.
 * src/endpoints/tokenizers.ts encodes every value it receives and drops the
 * rest of a message when one throws, so null content and object/array fields
 * (tool_calls, refusal, reasoning_details, content parts) must become strings.
 * The wire history itself is never rewritten.
 * @param {object} message Chat completion message
 * @returns {object}
 */
export function normalizeMessageForTokenCount(message) {
    const countable = {};
    for (const [key, value] of Object.entries(message ?? {})) {
        if (typeof value === 'string') countable[key] = value;
        else if (value === null || value === undefined) countable[key] = '';
        else if (Array.isArray(value)) countable[key] = value.length ? JSON.stringify(value) : '';
        else if (typeof value === 'object') countable[key] = JSON.stringify(value);
        else countable[key] = String(value);
    }
    return countable;
}

/**
 * Take a configuration object and prepares messages for a chat with OpenAI's chat completion API.
 * Handles prompts, prepares chat history, manages token budget, and processes various user settings.
 *
 * @param {Object} content - System prompts provided by SillyTavern
 * @param {string} content.name2 - The second name to be used in the messages.
 * @param {string} content.charDescription - Description of the character.
 * @param {string} content.worldInfo - The merged world info block for the prompt.
 * @param {string} content.bias - The bias to be added in the conversation.
 * @param {string} content.type - The type of the chat.
 * @param {string} content.quietPrompt - The quiet prompt to be used in the conversation.
 * @param {string} content.quietImage - Image prompt for extras
 * @param {object} content.extensionPrompts - An array of additional prompts.
 * @param {object[]} content.messages - An array of messages to be used as chat history.
 * @param dryRun - Whether this is a live call or not.
 * @param {object} [options] Additional assembly options.
 * @param {boolean} [options.squash] Whether to squash system messages. Defaults to `!dryRun`; the request preview forces it on so the preview matches a real request.
 * @param {boolean} [options.bookkeep] Write prompt-manager token counts and openai_messages_count. The request preview disables bookkeeping so global state stays untouched.
 * @returns {Promise<(any[]|boolean)[]>} An array where the first element is the prepared chat, the second is the per-identifier token counts, and the third is the assembled ChatCompletion.
 */
export async function prepareOpenAIMessages({
    name2,
    charDescription,
    worldInfo,
    bias,
    type,
    quietPrompt,
    quietImage,
    extensionPrompts,
    messages,
    pipelineStepTag,
    pipelineHistory = false,
    assemblyModel,
    pipelineStepModel,
    pipelinePreviewBase,
}, dryRun, { squash = null, bookkeep = true } = {}) {
    const run = !dryRun && type === 'normal' ? getPipelineRunState() : null;
    if (run) {
        const round = run.fallbackRound ? 'fallback' : run.index;
        if (run.promptRound !== round) {
            run.stepPrompts = pipelineStepTag && !run.fallbackRound
                ? collectPipelineStepPrompts(pipelineStepTag, type, pipelineStepModel) : [];
            run.promptRound = round;
        }
        // The first normal assembly owns the base. Continuations must never
        // rerun WI/macros/history trimming or squash the captured wire prefix.
        if (run.messages) return [structuredClone(run.messages), false];
    }
    // Preview carries the same step-only tail the live send appends, without
    // touching the live run.
    const previewStepTail = dryRun && pipelineStepTag ? collectPipelineStepPrompts(pipelineStepTag, type, pipelineStepModel) : [];
    // Without a character selected, there is no way to accurately calculate tokens
    if (!promptManager.activeCharacter && dryRun) return [null, false];

    const chatCompletion = new ChatCompletion();
    let previewBaseReservation = 0;


    const userSettings = promptManager.serviceSettings;
    chatCompletion.setTokenBudget(userSettings.openai_max_context, userSettings.openai_max_tokens);

    try {
        if (run) {
            // The first request has not been sent yet: leave room for the
            // step tail before the normal history selection spends its budget.
            const instruction = run.fallbackRound ? PIPELINE_FALLBACK_PROMPT
                : buildStepPrompt(run.steps[run.index], run.index, run.steps.length);
            const tail = [...run.stepPrompts, { role: 'system', content: instruction }];
            chatCompletion.reserveBudget(await countTokensOpenAIAsync(tail.map(normalizeMessageForTokenCount), true));
        } else if (dryRun && type === 'normal' && pipelinePreviewBase?.step) {
            // Every preview round derives history from the same first-round
            // base that the live pipeline freezes before adding its step tail.
            const baseTail = collectPipelineStepPrompts(pipelinePreviewBase.tag, type, pipelinePreviewBase.model);
            const instruction = buildStepPrompt(pipelinePreviewBase.step, 0, pipelinePreviewBase.total);
            previewBaseReservation = await countTokensOpenAIAsync([...baseTail, { role: 'system', content: instruction }].map(normalizeMessageForTokenCount), true);
            chatCompletion.reserveBudget(previewBaseReservation);
        }
        // Merge markers and ordered user prompts with system prompts
        const prompts = await preparePromptsForChatCompletion({
            name2,
            worldInfo,
            charDescription,
            quietPrompt,
            bias,
            extensionPrompts,
            type,
        });

        // Fill the chat completion with as much context as the budget allows
        const assemblySettings = assemblyModel ? { ...oai_settings, openai_model: assemblyModel } : oai_settings;
        await populateChatCompletion(prompts, chatCompletion, {
            bias, quietPrompt, quietImage, type, messages, extensionPrompts, assemblySettings,
            pipelineHistory: type === 'normal' && !!(run || pipelineStepTag || pipelineHistory),
            pipelineBudgetStep: run && !run.fallbackRound ? run.steps[run.index] : pipelinePreviewBase?.step,
        });
    } catch (error) {
        chatCompletion.error = error;
        if (error instanceof TokenBudgetExceededError) {
            toastr.error(t`Mandatory prompts exceed the context size.`);
            chatCompletion.log('Mandatory prompts exceed the context size.');
        } else if (error instanceof InvalidCharacterNameError) {
            toastr.warning(t`An error occurred while counting tokens: Invalid character name`);
            chatCompletion.log('Invalid character name');
        } else {
            toastr.error(t`An unknown error occurred while counting tokens. Further information may be available in console.`);
            chatCompletion.log('----- Unexpected error while preparing prompts -----');
            chatCompletion.log(error);
            chatCompletion.log(error.stack);
            chatCompletion.log('----------------------------------------------------');
        }
    } finally {
        // Pass chat completion to prompt manager for token bookkeeping
        if (bookkeep) {
            promptManager.setChatCompletion(chatCompletion);
        }

        const shouldSquash = squash ?? (dryRun == false);
        if (oai_settings.squash_system_messages && shouldSquash) {
            await chatCompletion.squashSystemMessages();
        }
    }

    // Step materials are appended through the ChatCompletion so the returned
    // preview carries the same entries, budget and overflow signal as a send.
    chatCompletion.increaseTokenBudgetBy(previewBaseReservation);
    await chatCompletion.appendStepMaterials(previewStepTail);
    const chat = chatCompletion.getChat();

    const eventData = { chat, dryRun };
    await eventSource.emit(event_types.CHAT_COMPLETION_PROMPT_READY, eventData);

    if (bookkeep) {
        openai_messages_count = chat.filter(x => !x?.tool_calls && ['user', 'assistant', 'tool'].includes(x?.role)).length || 0;
    }

    return [chat, bookkeep ? promptManager.tokenHandler.counts : {}, chatCompletion];
}
