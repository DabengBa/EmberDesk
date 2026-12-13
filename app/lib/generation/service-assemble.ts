import type { PreparedGeneration } from './service-prepare';
import type { GenerationState } from './service';
import { TOKEN_PADDING, inject_ids } from '../../../public/scripts/constants.js';
import { getWorldInfoPrompt } from '../../../public/scripts/world-info-service.js';
import { applyChatMemoryToCoreChat } from '../../../public/scripts/chat-memory-service.js';
import {
    getPipelineTriggerTag, getPreviewPipelineTriggerTag, getRunnablePipeline,
    previewPipelineRequestShaping, resolvePipelineModel, resolvePreviewPipelineModel,
} from '../../../public/scripts/reply-pipeline.js';
import { getChatCompletionModelFromSettings } from '../../../public/scripts/openai-provider-capabilities.js';
import { getPipelineRunState } from '../../../public/scripts/reply-pipeline-core.js';
import { derivePreviewBudget } from './shared-state';
import {
    shell, getGenerationLifecycleService, prepareOpenAIMessages, getCharacterCardFields,
    removeDepthPrompts, setExtensionPrompt, getExtensionPromptRoleByName, getExtensionPrompt,
    substituteParams, getRegexedString, appendFileContent, getTokenCountAsync, getMaxPromptTokens,
    flushWIInjections, renderStoryString, doChatInject, formatMessageHistoryItem,
    setOpenAIMessages, addChatsSeparator, setInContextMessages, buildChatCompletionRequest,
} from './service-shell';

type AssemblyLocals = Pick<PreparedGeneration, 'promptContext' | 'promptBias' | 'policy'> & {
    isPreview: boolean;
    previewPendingMessage: PreparedGeneration['pending'];
    promptReasoning: ReturnType<typeof shell>['state']['PromptReasoning']['prototype'];
};
type Base = NonNullable<Awaited<ReturnType<ReturnType<typeof createBaseStage>>>>;
type World = NonNullable<Awaited<ReturnType<ReturnType<typeof createWorldStage>>>>;

export async function assembleOwnedGenerationStep(state: GenerationState, prepared: PreparedGeneration) {
    const { entry, promptContext, promptBias, policy } = prepared;
    const { isPreview } = entry;
    state.dryRun = entry.dryRun;
    state.quiet_prompt = prepared.quietPrompt;
    const previewPendingMessage = prepared.pending;
    const previewWarnings = prepared.warnings;
    const promptReasoning = new (shell().state.PromptReasoning)();
    const locals = { promptContext, promptBias, policy, isPreview, previewPendingMessage, previewWarnings, promptReasoning };
    const stages = await getGenerationLifecycleService().prepareRequestStages({
        type: state.type, dryRun: state.dryRun, preview: isPreview, isOpenAI: shell().state.main_api === 'openai',
        hasPipelineMessages: Boolean(getPipelineRunState()?.messages), forceName: state.force_name2,
    }, {
        ownsRun: () => state.lease.owns(),
        continuation: createContinuationStage(state),
        base: createBaseStage(state, locals),
        world: createWorldStage(state, locals),
        assemble: createAssembleStage(state, locals),
        publish: createPublishStage(state, locals),
        preview: (data, chatCompletion, summarized) => buildPreviewRequestResult({
            type: state.type,
            generateData: data,
            chatCompletion,
            round: Number(state.preview?.round ?? 0),
            warnings: previewWarnings,
            pendingMessage: previewPendingMessage,
            summarized,
            // The pending user message is the newest chatHistory entry;
            // buildPreviewRequestResult resolves its identifier from the final
            // assembled pool (depth injections can shift the numbering).
            pendingEntryIdentifier: null,
            ownsRun: () => state.lease.owns(),
        }),
    });
    return { stages, promptReasoning };
}

function createContinuationStage(state: GenerationState) {
    const { type, lease } = state;
    return () => getGenerationLifecycleService().preparePipelineContinuation({
        ownsRun: () => lease.owns(),
        prepare: () => prepareOpenAIMessages({ type, pipelineStepTag: getPipelineTriggerTag(type), pipelineStepModel: resolvePipelineModel(getChatCompletionModelFromSettings(shell().state.oai_settings)) }, false),
    });
}

function createBaseStage(state: GenerationState, locals: AssemblyLocals) {
    const { lease, dryRun } = state;
    const { promptContext, previewPendingMessage, isPreview, promptReasoning } = locals;
    return () => getGenerationLifecycleService().prepareGenerationFoundation({
        ownsRun: () => lease.owns(),
        card: getCharacterCardFields,
        clearDepth: () => removeDepthPrompts(promptContext.requestPrompts()),
        depthSettings: () => ({
            depth: shell().state.characters[shell().state.this_chid]?.data?.extensions?.depth_prompt?.depth,
            role: shell().state.characters[shell().state.this_chid]?.data?.extensions?.depth_prompt?.role,
            defaultDepth: shell().state.depth_prompt_depth_default,
            defaultRole: shell().state.depth_prompt_role_default,
        }),
        resolveRole: getExtensionPromptRoleByName,
        setDepth: (text, depth, role) => setExtensionPrompt(inject_ids.DEPTH_PROMPT, text, shell().state.extension_prompt_types.IN_CHAT, depth, false, role, null, promptContext.requestPrompts()),
        historyInput: () => ({
            chat: shell().state.chat, preview: isPreview, pending: previewPendingMessage,
            canUseTools: shell().state.ToolManager.isToolCallingSupported(),
            userPlacement: shell().state.regex_placement.USER_INPUT,
            assistantPlacement: shell().state.regex_placement.AI_OUTPUT,
            reasoningPlacement: shell().state.regex_placement.REASONING,
        }),
        historyPorts: {
            substitute: substituteParams,
            project: (items, chat) => applyChatMemoryToCoreChat(items, { chat, dryRun }),
            regex: (message, placement, depth) => getRegexedString(message, placement, { isPrompt: true, depth }),
            appendFile: appendFileContent,
            addReasoning: (message, reasoning, duration) => promptReasoning.addToMessage(message, reasoning, false, duration),
            reasoningLimitReached: () => promptReasoning.isLimitReached(),
        },
        maxTokens: getMaxPromptTokens,
    });
}

function createWorldStage(state: GenerationState, locals: AssemblyLocals) {
    const { lease, dryRun, quiet_prompt, skipWIAN } = state;
    const { promptContext } = locals;
    return (base: Base) => {
        const { description, system, charDepthPrompt, creatorNotes, scenario } = base.card;
        const coreChat = base.history.items;
        return getGenerationLifecycleService().assembleWorldInfoStory({
            messages: coreChat.map(item => item.mes), quietPrompt: quiet_prompt,
            maxContext: base.maxTokens, dryRun, skipWIAN,
            description, system, characterDepthPrompt: charDepthPrompt, creatorNotes, scenario,
            character: shell().state.name2, user: shell().state.name1,
        }, {
            ownsRun: () => lease.owns(),
            quiet: value => {
                const promptMap = promptContext.requestPrompts();
                setExtensionPrompt(inject_ids.QUIET_PROMPT, value, shell().state.extension_prompt_types.IN_PROMPT, 0, true, undefined, null, promptMap);
                return (promptMap ?? shell().state.extension_prompts)[inject_ids.QUIET_PROMPT];
            },
            currentQuiet: () => (promptContext.requestPrompts() ?? shell().state.extension_prompts)[inject_ids.QUIET_PROMPT],
            clearQuiet: () => setExtensionPrompt(inject_ids.QUIET_PROMPT, '', shell().state.extension_prompt_types.IN_PROMPT, 0, true, undefined, null, promptContext.requestPrompts()),
            scan: (...args) => (getWorldInfoPrompt as (...args: any[]) => Promise<any>)(...args, { ownsRun: () => lease.owns(), promptMap: promptContext.scanPrompts() }),
            flush: () => flushWIInjections(promptContext.requestPrompts()),
            inject: (text, depth, role) => setExtensionPrompt(inject_ids.CUSTOM_WI_DEPTH_ROLE(depth, role), text, shell().state.extension_prompt_types.IN_CHAT, depth, false, role, null, promptContext.requestPrompts()),
            anchor: kind => getExtensionPrompt(kind === 'before' ? shell().state.extension_prompt_types.BEFORE_PROMPT : shell().state.extension_prompt_types.IN_PROMPT, undefined, undefined, undefined, undefined, promptContext.requestPrompts()),
            render: (params, options?: object) => renderStoryString(params, { ...options, promptMap: promptContext.requestPrompts() }),
            clearStory: () => setExtensionPrompt(inject_ids.STORY_STRING, '', shell().state.extension_prompt_types.IN_CHAT, 0, false, undefined, null, promptContext.requestPrompts()),
        });
    };
}

function createAssembleStage(state: GenerationState, locals: AssemblyLocals) {
    const { type, dryRun, preview, quiet_prompt, quietToLoud, quietImage, lease } = state;
    const { promptContext, promptBias, policy, isPreview } = locals;
    return (base: Base, worldStory: World, forceName: boolean) => {
        const { description, system } = base.card;
        const coreChat = base.history.items;
        const { worldInfo, storyString } = worldStory;
        return getGenerationLifecycleService().assemblePromptContent({
            type, isOpenAI: shell().state.main_api === 'openai', dryRun, isPreview,
            round: Number(preview?.round ?? 0), messages: coreChat, maxContext: base.maxTokens,
            storyString, description, system, character: shell().state.name2, user: shell().state.name1,
            worldInfo, beforeScenarioAnchor: worldStory.beforeScenarioAnchor, afterScenarioAnchor: worldStory.afterScenarioAnchor,
            quietPrompt: quiet_prompt, quietToLoud, quietImage, forceName, promptBias, api: shell().state.main_api,
        }, {
            ownsRun: () => lease.owns(),
            inject: messages => doChatInject(messages, promptContext.requestPrompts()),
            format: formatMessageHistoryItem,
            presetModel: () => getChatCompletionModelFromSettings(shell().state.oai_settings),
            assemblyModel: policy.assemblyModel,
            setMessages: setOpenAIMessages,
            separator: addChatsSeparator,
            countInitial: text => getTokenCountAsync(text, TOKEN_PADDING),
            countHistory: text => getTokenCountAsync(text),
            setContext: count => setInContextMessages(count, type),
            setSending: () => { shell().state.is_send_press = true; },
            before: data => shell().emitGenerationEvent('GENERATE_BEFORE_COMBINE_PROMPTS', data, { promptContext }),
            after: data => shell().emitGenerationEvent('GENERATE_AFTER_COMBINE_PROMPTS', data, { promptContext }),
            extensionPrompts: () => promptContext.requestPrompts() ?? shell().state.extension_prompts,
            openAI: {
                getRunnablePipeline,
                getPresetModel: () => getChatCompletionModelFromSettings(shell().state.oai_settings),
                previewTag: getPreviewPipelineTriggerTag,
                previewModel: resolvePreviewPipelineModel,
                liveModel: resolvePipelineModel,
                liveTag: getPipelineTriggerTag,
                prepare: prepareOpenAIMessages,
            },
            setOpenAIContext: () => setInContextMessages(shell().state.openai_messages_count, type),
        });
    };
}

function createPublishStage(state: GenerationState, locals: AssemblyLocals): (data: any) => any {
    const { dryRun, lease } = state;
    const { promptContext } = locals;
    return (data: any) => getGenerationLifecycleService().publishGenerationData(data, dryRun, {
        ownsRun: () => lease.owns(),
        emit: (value, isDryRun) => shell().emitGenerationEvent('GENERATE_AFTER_DATA', value, isDryRun, { promptContext }),
    });
}

async function buildPreviewRequestResult({ type, generateData, chatCompletion, round, warnings, pendingMessage, pendingEntryIdentifier = null, summarized = [], ownsRun }: {
    type: string; generateData: any; chatCompletion: any; round: number; warnings: string[];
    pendingMessage: any; pendingEntryIdentifier?: string | null; summarized?: unknown; ownsRun: () => boolean;
}) {
    return getGenerationLifecycleService().buildPreviewResult({
        type, isOpenAI: shell().state.main_api === 'openai', data: generateData, round, warnings,
        pending: pendingMessage, pendingIdentifier: pendingEntryIdentifier, summarized, completion: chatCompletion,
    }, {
        ownsRun,
        previewModel: index => resolvePreviewPipelineModel(getChatCompletionModelFromSettings(shell().state.oai_settings), index),
        build: (messages, index, model) => buildChatCompletionRequest({ type, messages, model, emitSettingsReady: false }),
        shape: (body, index) => previewPipelineRequestShaping(body, { round: index }),
        canUseTools: model => shell().state.ToolManager.canPerformToolCalls(type, shell().state.oai_settings, model),
        responseTokens: () => Number(shell().state.oai_settings?.openai_max_tokens) || 0,
        maxPromptTokens: () => getMaxPromptTokens(),
        budget: (completion, contextTokens, responseTokens) => derivePreviewBudget({ chatCompletion: completion as Parameters<typeof derivePreviewBudget>[0]['chatCompletion'], contextTokens, responseTokens }),
    });
}
