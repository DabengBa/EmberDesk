import { Prompt } from '../presets/PromptManager.ts';
import { ToolManager } from '../tools/tool-calling.ts';
import { MEDIA_DISPLAY, MEDIA_TYPE } from '../../constants.ts';
import { isAudioInliningSupportedForSettings, isImageInliningSupportedForSettings, isVideoInliningSupportedForSettings } from './openai-provider-capabilities.ts';
import { getActivePipelineRunId, pipelineModelRemovesTools } from '../pipeline/reply-pipeline-core.ts';
import { openAIContext, character_names_behavior, tool_reasoning_modes, interleaved_reasoning_providers, oai_settings } from './openai-context.ts';
import { promptManager } from './openai-prompt-manager.ts';
import { getChatCompletionModel, getEffectiveToolReasoningMode, isReasoningSignatureSupported } from './openai-parameters.ts';
import { Message } from './openai-message.ts';
import { MessageCollection } from './openai-message-collection.ts';

/**
 * Populates the chat history of the conversation.
 * @param {object[]} messages - Array containing all messages.
 * @param {import('../presets/PromptManager.ts').PromptCollection} prompts - Map object containing all prompts where the key is the prompt identifier and the value is the prompt object.
 * @param {ChatCompletion} chatCompletion - An instance of ChatCompletion class that will be populated with the prompts.
 * @param type
 */
export async function populateChatHistory(messages: any, prompts: any, chatCompletion: any, assemblySettings = oai_settings, pipelineHistory = false) {
    if (!prompts.has('chatHistory')) {
        return;
    }

    // The collection may already exist: extension prompts anchor into it before
    // the chat history is populated. Never overwrite it.
    if (!chatCompletion.has('chatHistory')) {
        chatCompletion.add(new MessageCollection('chatHistory'), prompts.index('chatHistory'));
    }

    const newChatMessage = await Message.createAsync('system', openAIContext.substituteParams(oai_settings.new_chat_prompt), 'newMainChat');
    chatCompletion.reserveBudget(newChatMessage);

    const lastChatPrompt = messages[messages.length - 1];
    const message = await Message.createAsync('user', oai_settings.send_if_empty, 'emptyUserMessageReplacement');
    if (lastChatPrompt && lastChatPrompt.role === 'assistant' && oai_settings.send_if_empty && chatCompletion.canAfford(message)) {
        chatCompletion.insert(message, 'chatHistory');
    }

    const options = historyOptions({ messages, assemblySettings, pipelineHistory });

    // Insert chat messages as long as there is budget available
    const chatPool = [...messages].reverse();
    const budget: Record<string, any> = createHistoryBudget(chatCompletion);
    for (let index = 0; index < chatPool.length; index++) {
        const chatPrompt = chatPool[index];
        const chatMessage = await prepareHistoryMessage(chatPrompt, messages.length - index, options);
        const accepted = await insertHistoryEntry({
            chatPrompt, chatMessage, index, messages, options, chatCompletion, budget,
        });
        if (!accepted) {
            budget.historyCutOffAt = index;
            break;
        }
    }

    budget.rollbackTentativeHistory();
    const { historyCutOffAt, historyAnchor, historyAnchorReserved } = budget;

    // Everything past the cut-off index never entered the prompt. Record it so
    // callers (e.g. the prompt inspector) can show which history was trimmed.
    if (historyCutOffAt !== null) {
        chatCompletion.setDroppedEntries(chatPool.slice(historyCutOffAt).map((chatPrompt, offset) => {
            const index = historyCutOffAt + offset;
            const turnIndices = chatPrompt.summaryMeta?.turnIndices;
            return {
                identifier: chatPrompt.summaryMeta
                    ? (turnIndices?.length > 1
                        ? `chatSummary-turns-${turnIndices[0]}-${turnIndices.at(-1)}`
                        : `chatSummary-turn-${chatPrompt.summaryMeta.turnIndex}`)
                    : `chatHistory-${messages.length - index}`,
                role: chatPrompt.role ?? null,
                name: chatPrompt.name ?? null,
                content: typeof chatPrompt.content === 'string' ? chatPrompt.content : '',
                hasMedia: Array.isArray(chatPrompt.media) && chatPrompt.media.length > 0,
            };
        }));
    }

    if (historyAnchorReserved) {
        chatCompletion.freeBudget(historyAnchor);
        chatCompletion.insertAtStart(historyAnchor, 'chatHistory');
    }

    // Insert and free new chat
    chatCompletion.freeBudget(newChatMessage);
    chatCompletion.insertAtStart(newChatMessage, 'chatHistory');
}

function historyOptions({ messages, assemblySettings, pipelineHistory }: any) {
    const imageInlining = isImageInliningSupportedForSettings(assemblySettings, { mainApi: openAIContext.main_api });
    const videoInlining = (isVideoInliningSupportedForSettings as any)(assemblySettings, { mainApi: openAIContext.main_api });
    const audioInlining = isAudioInliningSupportedForSettings(assemblySettings, { mainApi: openAIContext.main_api });
    const assemblyModel = getChatCompletionModel(assemblySettings);
    const canUseTools = ToolManager.isToolCallingSupported(assemblySettings, assemblyModel);
    const projectPipelineHistory = pipelineHistory && canUseTools && !pipelineModelRemovesTools({
        chat_completion_source: assemblySettings.chat_completion_source, model: assemblyModel,
    });
    const currentUserIdx = messages.findLastIndex((x: any) => x.role === 'user' && !x.injected && !x.isSystemRecord && !x.summaryMeta);
    const usedCallIds = new Set(messages.flatMap((message: any) => message.invocations?.map((invocation: any) => invocation.id) ?? []));
    const includeSignature = isReasoningSignatureSupported();
    const isToolReasoningProvider = interleaved_reasoning_providers.includes(oai_settings.chat_completion_source);
    const toolReasoningMode = isToolReasoningProvider
        ? getEffectiveToolReasoningMode()
        : tool_reasoning_modes.DISABLED;
    const includeToolReasoning = toolReasoningMode !== tool_reasoning_modes.DISABLED;
    const lastUserIdx = messages.findLastIndex((x: any) => x.role === 'user');
    // Cards belonging to the run currently driving this generation must keep
    // their structured replay — the next round reads step results back from
    // it. Completed replies supply effective prose for history projection.
    const activePipelineRunId = getActivePipelineRunId();
    return {
        imageInlining, videoInlining, audioInlining, canUseTools, projectPipelineHistory,
        currentUserIdx, usedCallIds, includeSignature, toolReasoningMode,
        includeToolReasoning, lastUserIdx, activePipelineRunId,
    };
}

function createHistoryBudget(chatCompletion: any) {
    const budget = { historyCutOffAt: null, historyAnchor: null, historyAnchorReserved: false };
    let tentativeHistory: any = null;
    const historyCollection = chatCompletion.getMessages().getCollection().find((collection: any) => collection?.identifier === 'chatHistory').getCollection();
    const rollbackTentativeHistory = () => {
        if (!tentativeHistory) return;
        while (historyCollection.length > tentativeHistory.length) {
            chatCompletion.freeBudget(historyCollection.shift());
        }
        if (tentativeHistory.anchorWasReserved) {
            chatCompletion.reserveBudget(budget.historyAnchor);
            budget.historyAnchorReserved = true;
        }
        budget.historyCutOffAt = tentativeHistory.index;
        tentativeHistory = null;
    };
    const canAffordHistory = (items: any, firstRole: any, index: any) => {
        const needsAnchor = budget.historyAnchor && firstRole !== 'user';
        if (budget.historyAnchorReserved && !needsAnchor) chatCompletion.freeBudget(budget.historyAnchor);
        const costs = needsAnchor && !budget.historyAnchorReserved ? [...items, budget.historyAnchor] : items;
        if (!chatCompletion.canAffordAll(costs)) {
            if (budget.historyAnchorReserved && !needsAnchor) chatCompletion.reserveBudget(budget.historyAnchor);
            // An earlier user message may be cheaper than the anchor. Keep
            // this prefix tentatively; discard it if no user or anchor fits.
            if (needsAnchor && !budget.historyAnchorReserved && chatCompletion.canAffordAll(items)) {
                tentativeHistory ??= { index, length: historyCollection.length, anchorWasReserved: false };
                return true;
            }
            if (needsAnchor && budget.historyAnchorReserved) {
                chatCompletion.freeBudget(budget.historyAnchor);
                if (chatCompletion.canAffordAll(items)) {
                    tentativeHistory = { index, length: historyCollection.length, anchorWasReserved: true };
                    budget.historyAnchorReserved = false;
                    return true;
                }
                chatCompletion.reserveBudget(budget.historyAnchor);
            }
            return false;
        }
        if (needsAnchor && !budget.historyAnchorReserved) chatCompletion.reserveBudget(budget.historyAnchor);
        budget.historyAnchorReserved = !!needsAnchor;
        tentativeHistory = null;
        return true;
    };
    return Object.assign(budget, { rollbackTentativeHistory, canAffordHistory });
}

async function prepareHistoryMessage(chatPrompt: any, position: any, { imageInlining, videoInlining, audioInlining }: any) {
    // We do not want to mutate the prompt
    const prompt = new Prompt(chatPrompt);
    const turnIndices = chatPrompt.summaryMeta?.turnIndices;
    prompt.identifier = chatPrompt.summaryMeta
        ? (turnIndices?.length > 1
            ? `chatSummary-turns-${turnIndices[0]}-${turnIndices.at(-1)}`
            : `chatSummary-turn-${chatPrompt.summaryMeta.turnIndex}`)
        : `chatHistory-${position}`;
    const chatMessage = await Message.fromPromptAsync(promptManager.preparePrompt(prompt));

    if (promptManager.serviceSettings.names_behavior === character_names_behavior.COMPLETION && prompt.name) {
        const messageName = promptManager.isValidName(prompt.name) ? prompt.name : promptManager.sanitizeName(prompt.name);
        await chatMessage.setName(messageName);
    }

    /**
     * Inline a media attachment into the chat message.
     * @param {MediaAttachment} media - The media attachment to inline.
     */
    async function inlineMediaAttachment(media: any) {
        if (!media || !media.url) {
            return;
        }
        if (!media.type) {
            media.type = MEDIA_TYPE.IMAGE;
        }
        if (imageInlining && media.type === MEDIA_TYPE.IMAGE) {
            await chatMessage.addImage(media.url);
        }
        if (videoInlining && media.type === MEDIA_TYPE.VIDEO) {
            await chatMessage.addVideo(media.url);
        }
        if (audioInlining && media.type === MEDIA_TYPE.AUDIO) {
            await chatMessage.addAudio(media.url);
        }
    }

    if (Array.isArray(chatPrompt.media) && chatPrompt.media.length) {
        if (chatPrompt.mediaDisplay === MEDIA_DISPLAY.LIST) {
            for (const media of chatPrompt.media) {
                await inlineMediaAttachment(media);
            }
        }
        if (chatPrompt.mediaDisplay === MEDIA_DISPLAY.GALLERY) {
            const media = chatPrompt.media[chatPrompt.mediaIndex];
            await inlineMediaAttachment(media);
        }
    }
    return chatMessage;
}

async function insertHistoryEntry({ chatPrompt, chatMessage, index, messages, options, chatCompletion, budget }: any) {
    const { activePipelineRunId, projectPipelineHistory, currentUserIdx, usedCallIds, canUseTools, includeSignature } = options;
    const { canAffordHistory } = budget;
    // Ended pure-pipeline calls are execution records, not the effective
    // reply. In-flight and mixed cards retain their real call/result pairs.
    const allPipelineInvocations = Array.isArray(chatPrompt.invocations)
        && chatPrompt.invocations.length > 0
        && chatPrompt.invocations.every((invocation: any) => invocation?.pipeline);
    const belongsToActiveRun = activePipelineRunId != null
        && allPipelineInvocations
        && chatPrompt.invocations.some((invocation: any) => invocation?.pipeline?.runId === activePipelineRunId);
    const flattenPipelineCard = allPipelineInvocations && !belongsToActiveRun;
    if (projectPipelineHistory && flattenPipelineCard && chatPrompt.isSystemRecord) {
        // An abandoned progress card never became a user-facing reply.
        return true;
    }
    if (flattenPipelineCard && String(chatPrompt.content ?? '').trim().length === 0) {
        // Abandoned card whose markup stripped to nothing — an empty
        // assistant message is worse than dropping the record.
        return true;
    }

    const projectAsSubmission = projectPipelineHistory
        && ['user', 'assistant'].includes(chatPrompt.role)
        && messages.length - index - 1 !== currentUserIdx
        && !chatPrompt.injected && !chatPrompt.isSystemRecord && !chatPrompt.summaryMeta
        && !chatPrompt.media?.length
        && !chatPrompt.hasReasoning && !chatPrompt.reasoning && !chatPrompt.signature
        && (!chatPrompt.invocations?.length || flattenPipelineCard)
        && typeof chatMessage.content === 'string' && chatMessage.content.trim().length > 0;
    if (projectAsSubmission) {
        // Deterministic within this history, without persisting synthetic
        // executions or colliding with an existing real call ID.
        const baseId = `pipeline-history-${messages.length - index}`;
        let id = baseId;
        for (let suffix = 1; usedCallIds.has(id); suffix++) id = `${baseId}-${suffix}`;
        usedCallIds.add(id);
        const call = await Message.createAsync('assistant', undefined, 'toolCall-' + chatMessage.identifier);
        const content = chatMessage.name && !chatMessage.content.startsWith(`${chatMessage.name}: `)
            ? `${chatMessage.name}: ${chatMessage.content}` : chatMessage.content;
        await call.setToolCalls([{ id, name: 'submit_story', parameters: JSON.stringify({ content }) }], false);
        const receipt = await Message.createAsync('tool', 'OK', id);
        // Strict server processing requires a leading user. Count an
        // explicit history anchor instead of an unknown server placeholder.
        budget.historyAnchor ??= await Message.createAsync('user', '以下是此前已经发生的对话。', 'pipelineHistoryAnchor');
        if (!canAffordHistory([call, receipt], 'assistant', index)) {
            return false;
        }
        chatCompletion.insertAtStart(receipt, 'chatHistory');
        chatCompletion.insertAtStart(call, 'chatHistory');
        return true;
    }

    if (canUseTools && Array.isArray(chatPrompt.invocations) && !flattenPipelineCard) {
        return insertHistoryTools({ chatPrompt, chatMessage, index, messages, options, chatCompletion, budget });
    }
    if (includeSignature && chatPrompt.signature) {
        chatMessage.signature = chatPrompt.signature;
    }

    if (canAffordHistory([chatMessage], chatMessage.content || chatMessage.tool_calls ? chatMessage.role : null, index)) {
        chatCompletion.insertAtStart(chatMessage, 'chatHistory');
        return true;
    }
    return false;
}

function replayInvocations({ chatPrompt, messages, toolReasoningMode, lastUserIdx }: any) {
    const promptIdx = messages.indexOf(chatPrompt);
    const reasoningIsEligible = toolReasoningMode !== tool_reasoning_modes.DISABLED
        && promptIdx > lastUserIdx;
    let previousAssistantReasoning = '';
    if (reasoningIsEligible) {
        if (toolReasoningMode === tool_reasoning_modes.ACTIVE_CHAIN) {
            // Strict chain mode: skip tool/tool-call messages, then use only the first assistant text boundary.
            for (let idx = promptIdx - 1; idx > lastUserIdx; idx--) {
                const candidate = messages[idx];
                if (candidate?.role === 'tool') {
                    continue;
                }
                if (candidate?.role === 'assistant' && Array.isArray(candidate.invocations)) {
                    continue;
                }
                const hasAssistantText = candidate?.role === 'assistant'
                    && !Array.isArray(candidate.invocations)
                    && typeof candidate.content === 'string'
                    && candidate.content.trim().length > 0;
                if (hasAssistantText) {
                    previousAssistantReasoning = String(candidate.reasoning ?? '');
                }
                break;
            }
        } else if (toolReasoningMode === tool_reasoning_modes.SINCE_LAST_USER) {
            // Broad mode: use the latest assistant text reasoning anywhere since the last user.
            for (let idx = promptIdx - 1; idx > lastUserIdx; idx--) {
                const candidate = messages[idx];
                const hasAssistantText = candidate?.role === 'assistant'
                    && !Array.isArray(candidate.invocations)
                    && typeof candidate.content === 'string'
                    && candidate.content.trim().length > 0;
                if (!hasAssistantText) {
                    continue;
                }
                const candidateReasoning = String(candidate.reasoning ?? '');
                if (candidateReasoning) {
                    previousAssistantReasoning = candidateReasoning;
                    break;
                }
            }
        }
    }
    /** @type {import('../tools/tool-calling.ts').ToolInvocation[]} */
    const invocations = chatPrompt.invocations.map((invocation: any) => {
        const clone = structuredClone(invocation);
        if (!reasoningIsEligible) {
            delete clone.reasoning;
        } else if (previousAssistantReasoning && !clone.reasoning) {
            // Fall back to adjacent assistant-text reasoning only when the invocation has none of its own.
            clone.reasoning = previousAssistantReasoning;
        }
        return clone;
    });
    return invocations;
}

async function insertHistoryTools({ chatPrompt, chatMessage, index, messages, options, chatCompletion, budget }: any) {
    const { includeSignature, includeToolReasoning, toolReasoningMode, lastUserIdx } = options;
    const invocations = replayInvocations({ chatPrompt, messages, toolReasoningMode, lastUserIdx });
    const { canAffordHistory } = budget;
    const toolCallMessage = await Message.createAsync(chatMessage.role, undefined, 'toolCall-' + chatMessage.identifier);
    const toolResultMessages = await Promise.all(invocations.slice().reverse().map((invocation: any) => Message.createAsync('tool', invocation.result || '[No content]', invocation.id)));
    await toolCallMessage.setToolCalls(invocations, includeSignature, includeToolReasoning);
    if (canAffordHistory([toolCallMessage, ...toolResultMessages], toolCallMessage.role, index)) {
        // A real reply message that carries its invocations (merged
        // pipeline card) still owns its text: emit it after the tool
        // results. Bare card records (is_system) only replay calls.
        const replyContent = !chatPrompt.isSystemRecord && typeof chatPrompt.content === 'string'
            ? chatPrompt.content.trim()
            : '';
        if (chatMessage.role === 'assistant' && replyContent.length) {
            const contentMessage = await Message.createAsync('assistant', replyContent, 'toolCallReply-' + chatMessage.identifier);
            if (chatCompletion.canAfford(contentMessage)) {
                chatCompletion.insertAtStart(contentMessage, 'chatHistory');
            }
        }
        for (const resultMessage of toolResultMessages) {
            chatCompletion.insertAtStart(resultMessage, 'chatHistory');
        }
        chatCompletion.insertAtStart(toolCallMessage, 'chatHistory');
        return true;
    }
    return false;
}
