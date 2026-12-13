import type { assembleOwnedGenerationStep } from './service-assemble';
import type { PreparedGeneration } from './service-prepare';
import type { GenerationState } from './service';
import toastr from '../../../public/scripts/notifications.js';
import { workspaceDiagnostics } from '../workspace-diagnostics';
import { executeGenerationAttempts, createGenerationCommandPlan } from '../../../public/scripts/chat-generation-command-service.js';
import { getGenerationFailureDecision, hasFallbackProviderForGeneration } from '../../../public/scripts/chat-generation-lifecycle.js';
import { getFallbackOpenAIModel } from '../../../public/scripts/chat-generation-auto-recovery.js';
import { t } from '../../../public/scripts/i18n.js';
import {
    endPipelineRun, getPipelineStepMeta, getCurrentPipelineStep, isPipelineFallbackRound,
    preparePipelineRound, pipelineTextInvocations, resolvePipelineModel,
} from '../../../public/scripts/reply-pipeline.js';
import { assertPipelineResponseAllowed, getActivePipelineRunId, getPipelineRunState } from '../../../public/scripts/reply-pipeline-core.js';
import { getChatCompletionModelFromSettings, isChatCompletionStreaming } from '../../../public/scripts/openai-provider-capabilities.js';
import type { PipelineFinalInput } from './attempt-executor';
import { GenerationStreamSession } from './service-stream';
import {
    shell, getGenerationLifecycleService, getCurrentGenerationContextIdentity, isUserStoppedGeneration,
    cleanUpMessage, mountReactMainChatMessageListPanel, getRegexedString, saveReply,
    saveChatConditional, unblockGeneration, scheduleMainChatMessageListPanelRefresh, deleteLastMessage,
    isAssistantRecoveryMessageId, Generate, sendGenerationRequest, sendStreamingRequest,
    isStreamingEnabled, extractMessageFromData, rememberMainChatStreamingTransportProcessorTerminal,
    clearGenerationAutoRecoveryStatus, getGenerationLifecycleStatusLabels, clearGenerationAttemptMessage,
    showGenerationAutoRecoveryStatus, deactivateSendButtons, showStopButton, showGenerationFailureRecovery,
    extractJsonFromData, extractTitleFromData, extractReasoningFromData, extractImagesFromData,
    extractReasoningSignatureFromData, replaceAssistantRecoveryMessage, restoreRegenerateTurnTail,
} from './service-shell';

type Dispatch = ReturnType<typeof getGenerationLifecycleService>['runGenerationDispatch'];
type DispatchInput = Parameters<Dispatch>[0];
declare const dispatch: Dispatch;
type DispatchPorts = Parameters<typeof dispatch<
    DispatchInput['command'], { status: string; label: string; fallbackProvider: unknown },
    unknown, DispatchInput['trace'], DispatchInput['jsonSchema'], GenerationStreamSession, unknown, GenerationStreamSession['generator']
>>[1];
type Assembly = Awaited<ReturnType<typeof assembleOwnedGenerationStep>>;
type DispatchLocals = Pick<PreparedGeneration, 'requestIdentity' | 'regenerateSnapshot'> & {
    generateData: Extract<NonNullable<Assembly['stages']>, { kind: 'dispatch' }>['data'];
    promptReasoning: Assembly['promptReasoning'];
    finalizePipelineReply: ReturnType<typeof createFinalizePipelineReply>;
    submissionSignal: PreparedGeneration['entry']['submissionSignal'];
};

function createFinalizePipelineReply(lease: GenerationState['lease']) {
    async function finalizePipelineReply(input: PipelineFinalInput) {
        return getGenerationLifecycleService().finalizePipelineReply(input, {
            ownsRun: () => lease.owns(),
            chat: shell().state.chat,
            clean: text => cleanUpMessage({ getMessage: text, displayIncompleteSentences: false, stoppingStrings: [] }),
            formatTags: (invocations, text) => shell().state.ToolManager.formatPipelineTagMarkup(invocations, text),
            regexOutput: text => getRegexedString(text, shell().state.regex_placement.AI_OUTPUT),
            removeCardView: () => { void mountReactMainChatMessageListPanel(); },
            emitDeleted: length => shell().emitGenerationEvent('MESSAGE_DELETED', length),
            saveReply: reply => saveReply(reply),
            endPipeline: () => endPipelineRun(),
            saveChat: ownsRun => saveChatConditional(ownsRun),
            unblock: generationType => unblockGeneration(generationType),
            clearProcessor: () => { shell().state.streamingProcessor = null; },
            refresh: () => scheduleMainChatMessageListPanelRefresh(),
        });
    }
    return finalizePipelineReply;
}

const deleteRecoveryPlaceholder = async (recovery: { hasIdentity: boolean; messageId: number | null }) => {
    const chat = shell().state.chat;
    if (recovery.hasIdentity && recovery.messageId !== chat.length - 1) {
        throw new Error('Generation recovery message is no longer available.');
    }
    // deleteLastMessage removes the row synchronously before awaiting its event.
    // Retire this round's identity only when that exact row was removed.
    const pending = deleteLastMessage();
    if (recovery.hasIdentity && recovery.messageId === null) recovery.messageId = null;
    return await pending;
};

function createRecoveryMessagePort(state: GenerationState) {
    const { type, lease } = state;
    return async () => {
        const chat = shell().state.chat;
        const recovery: { message?: object } = {};
        await saveReply({ type, getMessage: '', fromStreaming: true, ownsRun: () => lease.owns(), onMessageCreated: (created: object) => { recovery.message = created; } });
        const { message } = recovery;
        const messageId = message ? chat.indexOf(message) : -1;
        if (!message || !lease.owns() || shell().state.chat !== chat || messageId < 0) throw new Error('Generation recovery message is no longer available.');
        return { messageId, identity: message };
    };
}

function createTransportPorts(state: GenerationState, locals: DispatchLocals): DispatchPorts['transport'] {
    const { jsonSchema, force_name2 } = state;
    const { generateData: generate_data, promptReasoning } = locals;
    return (dispatchState, recovery) => ({
        presetModel: () => getChatCompletionModelFromSettings(shell().state.oai_settings),
        fallbackModel: () => getFallbackOpenAIModel(shell().state.oai_settings),
        pipelineModel: resolvePipelineModel as (model: string, options: { fallbackModel: string | null }) => string,
        setAttemptModel: model => { shell().state.generatingAttemptModel = model; },
        canPerformTools: model => shell().state.ToolManager.canPerformToolCalls(dispatchState.type, shell().state.oai_settings, model),
        recurseLimit: () => shell().state.ToolManager.RECURSE_LIMIT,

        isOpenAIStreaming: (model, generationType) => isChatCompletionStreaming(shell().state.oai_settings, model, generationType),
        isStreaming: isStreamingEnabled,
        send: requestOptions => sendGenerationRequest(dispatchState.type, generate_data, requestOptions),
        hasToolCalls: result => shell().state.ToolManager.hasToolCalls(result),
        assertAllowed: () => assertPipelineResponseAllowed(1, { canPerformToolCalls: dispatchState.canPerformTools }),
        isEmpty: result => getGenerationLifecycleService().isGenerationResultEmpty({ jsonSchema, result }, {
            extract: extractMessageFromData,
            clean: getMessage => cleanUpMessage({ getMessage, displayIncompleteSentences: false }),
        }),

        createStream: ({ intermediate, fallback }) => {
            shell().state.streamingProcessor = getGenerationLifecycleService().initializeAttemptStream({
                intermediate, fallback, recoveryMessageId: recovery.messageId,
            }, () => new GenerationStreamSession(dispatchState.type, force_name2, shell().state.generation_started, promptReasoning,
                () => dispatchState.processor !== null && dispatchState.ownsStream(dispatchState.processor) && (!recovery.hasIdentity || recovery.messageId !== null)));
            if (recovery.hasIdentity) {
                Object.defineProperty(shell().state.streamingProcessor, 'messageId', {
                    configurable: true, enumerable: true, get: () => recovery.messageId ?? -1, set: () => {},
                });
            }
            return shell().state.streamingProcessor;
        },
        sendStream: requestOptions => sendStreamingRequest(dispatchState.type, generate_data, requestOptions),
        setStreamGenerator: (generator, processor) => { processor.generator = generator; },
        consumeStream: processor => processor.generate(),
        streamAborted: processor => processor.abortController.signal.aborted && processor.isFinished,
    });
}

function createStreamPorts(state: GenerationState, locals: DispatchLocals): DispatchPorts['stream'] {
    const { finalizePipelineReply } = locals;
    return (dispatchState, recovery, processor) => ({
        ownsRun: () => dispatchState.ownsCleanup() && (!recovery.hasIdentity || recovery.messageId !== null),
        clean: getMessage => cleanUpMessage({ getMessage, displayIncompleteSentences: false }),
        assertAllowed: count => assertPipelineResponseAllowed(count, { canPerformToolCalls: dispatchState.canPerformTools }),
        lastMessage: () => shell().state.chat[shell().state.chat.length - 1],
        hasToolCalls: calls => shell().state.ToolManager.hasToolCalls(calls),
        textInvocations: (text, reasoning, assistant) => dispatchState.type === 'normal' ? (pipelineTextInvocations as (text: string, reasoning: string, assistant: unknown) => any)(text, reasoning, assistant) : null,
        deleteLast: () => deleteRecoveryPlaceholder(recovery),
        setModel: (id, model) => {
            if (shell().state.chat[id]) {
                shell().state.chat[id].extra ??= {};
                shell().state.chat[id].extra.model = model;
            }
        },
        finalizeIntermediary: (id, message) => processor.finalizeIntermediaryMessage(id, message, { unlockUI: false }),
        invokeTools: (calls, options) => shell().state.ToolManager.invokeFunctionTools(calls, { ...options, ownsRun: () => dispatchState.ownsCleanup() && (!recovery.hasIdentity || recovery.messageId !== null) }),
        showErrors: errors => shell().state.ToolManager.showToolCallError(errors),
        endPipeline: endPipelineRun,
        unblock: unblockGeneration,
        clearProcessor: () => { shell().state.streamingProcessor = null; },
        prepareRound: preparePipelineRound as (invocations: unknown[]) => any,
        saveInvocations: invocations => shell().state.ToolManager.saveFunctionToolInvocations(invocations, { ownsRun: () => dispatchState.ownsCleanup() && (!recovery.hasIdentity || recovery.messageId !== null) }),
        markComplete: current => rememberMainChatStreamingTransportProcessorTerminal(current, 'completed'),
        finalizePipeline: finalizePipelineReply as ReturnType<DispatchPorts['stream']>['finalizePipeline'],
        hasPipeline: () => Boolean(getPipelineRunState()),

        finishMessage: (id, message) => processor.onFinishStreaming(id, message),
        refresh: scheduleMainChatMessageListPanelRefresh,
        clearRecovery: clearGenerationAutoRecoveryStatus,
    });
}

function createRoundPorts(): DispatchPorts['round'] {
    return () => ({
        plan: command => createGenerationCommandPlan(command, {
            fallbackReady: hasFallbackProviderForGeneration({ settings: shell().state.oai_settings }),
            statusLabels: getGenerationLifecycleStatusLabels(),
        }),
        activeRunId: getActivePipelineRunId,
        meta: getPipelineStepMeta,
        step: getCurrentPipelineStep as () => { tool: unknown } | null,
        isFallback: isPipelineFallbackRound,
        execute: executeGenerationAttempts,
        successfulMessageId: () => shell().state.chat.length - 1,
        clearSuccessStatus: clearGenerationAutoRecoveryStatus,
        processorMessageId: () => shell().state.streamingProcessor?.messageId,
        decideFailure: input => getGenerationFailureDecision({ ...input, shouldAutoRecover: input.shouldAutoRecover && !isUserStoppedGeneration(input.failure) }),
        clearProcessor: () => { shell().state.streamingProcessor = null; },
        clearMessage: clearGenerationAttemptMessage,
        showStatus: showGenerationAutoRecoveryStatus,
        deactivate: deactivateSendButtons,
        showStop: showStopButton,
        isRecoveryMessage: isAssistantRecoveryMessageId,
        clearStatus: clearGenerationAutoRecoveryStatus,
        showFailure: showGenerationFailureRecovery,
    });
}

function createResponsePorts(state: GenerationState, locals: DispatchLocals): DispatchPorts['response'] {
    const { lease } = state;
    const { finalizePipelineReply } = locals;
    return (dispatchState, recovery) => ({
        ownsRun: () => lease.owns() && (!recovery.hasIdentity || recovery.messageId !== null),

        unblock: generationType => unblockGeneration(generationType),
        showApiError: response => toastr.error(response, t`API Error`, { preventDuplicates: true }),
        extractJson: (response, returnInvalidJson) => extractJsonFromData(response, { returnInvalidJson }),
        extractMessage: response => extractMessageFromData(response),
        extractTitle: response => extractTitleFromData(response),
        extractReasoning: response => extractReasoningFromData(response),
        extractImages: response => extractImagesFromData(response),
        extractSignature: response => extractReasoningSignatureFromData(response),
        clean: (message, displayIncompleteSentences) => cleanUpMessage({ getMessage: message, displayIncompleteSentences }),
        cleanReasoning: reasoning => getRegexedString(reasoning, shell().state.regex_placement.REASONING),
        hasRecoveryMessage: () => isAssistantRecoveryMessageId(recovery.messageId),
        replaceRecovery: reply => replaceAssistantRecoveryMessage(recovery.messageId, reply),
        clearRecoveryStatus: () => clearGenerationAutoRecoveryStatus(recovery.messageId),
        saveReply: reply => saveReply(reply),
        setType: value => { dispatchState.type = value; },
        hasToolCalls: response => shell().state.ToolManager.hasToolCalls(response),
        hasPipeline: () => Boolean(getPipelineRunState()),
        textInvocations: (text, reasoning, assistant) => dispatchState.type === 'normal' ? (pipelineTextInvocations as (text: string, reasoning: string, assistant: unknown) => any)(text, reasoning, assistant) : null,
        deleteLastMessage: () => deleteRecoveryPlaceholder(recovery),
        invokeTools: (response, reasoningText, ownsRun) => shell().state.ToolManager.invokeFunctionTools(response, { reasoningText, ownsRun }),
        showToolErrors: errors => shell().state.ToolManager.showToolCallError(errors),
        preparePipeline: invocations => (preparePipelineRound as (invocations: unknown[]) => any)(invocations),
        saveTools: (invocations, ownsRun) => shell().state.ToolManager.saveFunctionToolInvocations(invocations, { ownsRun }),
        finalizePipeline: input => finalizePipelineReply(input as PipelineFinalInput),
        endPipeline: () => endPipelineRun(),
        saveChat: ownsRun => saveChatConditional(ownsRun),
        clearProcessor: () => { shell().state.streamingProcessor = null; },
    });
}

function createFailurePorts(state: GenerationState, locals: DispatchLocals): DispatchPorts['failure'] {
    const { signal } = state;
    const { submissionSignal, requestIdentity, regenerateSnapshot } = locals;
    return dispatchState => ({
        ownsRun: () => dispatchState.ownsCleanup(),
        cleanupStopped: () => getGenerationLifecycleService().cleanupStoppedGeneration({
            aborted: Boolean(signal?.aborted || submissionSignal?.aborted),
            current: getCurrentGenerationContextIdentity(), expected: requestIdentity,
            processor: shell().state.streamingProcessor, expectedProcessor: dispatchState.processor,
            pipeline: getPipelineRunState(), expectedPipeline: dispatchState.pipeline,
        }, {
            endPipeline: endPipelineRun,
            unblock: () => unblockGeneration(dispatchState.type),
            clearProcessor: () => { shell().state.streamingProcessor = null; },
        }),
        reportError: message => toastr.error(message, t`Text generation error`, { timeOut: 10000, extendedTimeOut: 20000 }),
        endPipeline: endPipelineRun,
        hasRegenerateSnapshot: Boolean(regenerateSnapshot),
        isUserStopped: isUserStoppedGeneration,
        restore: () => restoreRegenerateTurnTail(regenerateSnapshot),
        reportRestore: restored => {
            if (restored) toastr.warning(t`Regeneration failed — the previous reply was restored.`, t`Regenerate`);
            else toastr.error(t`Regeneration failed — the previous reply could not be restored.`, t`Regenerate`);
        },
        unblock: () => unblockGeneration(dispatchState.type),
        log: error => workspaceDiagnostics.operationFailed('Generate reply', error),
        clearProcessor: () => { shell().state.streamingProcessor = null; },
    });
}

export async function dispatchOwnedGenerationStep(state: GenerationState, prepared: PreparedGeneration, assembly: Assembly) {
    const { entry, requestIdentity, requestTrace, regenerateSnapshot, policy } = prepared;
    const { submissionSignal } = entry;
    const { stages: stageResult, promptReasoning } = assembly;
    // runOwnedRequest dispatches only after it has excluded terminal/null stages.
    const stages = stageResult as Extract<NonNullable<typeof stageResult>, { kind: 'dispatch' }>;
    const generate_data = stages.data;
    state.force_name2 = stages.forceName;
    const finalizePipelineReply = createFinalizePipelineReply(state.lease);
    const locals = { generateData: generate_data, promptReasoning, finalizePipelineReply, submissionSignal, requestIdentity, regenerateSnapshot };
    return getGenerationLifecycleService().runGenerationDispatch({
        type: state.type, depth: state.depth, canPerformTools: policy.canPerformTools, pipeline: getPipelineRunState(),
        isOpenAI: shell().state.main_api === 'openai', command: state.generationEnvelope.command,
        trace: requestTrace as typeof requestTrace & { pipelineRun?: unknown; pipelineStep?: unknown }, signal: submissionSignal, cancelSignal: state.signal, jsonSchema: state.jsonSchema, quietToLoud: state.quietToLoud,
    }, {
        ownsRun: () => state.lease.owns(),
        currentProcessor: () => shell().state.streamingProcessor,
        isOpenAI: () => shell().state.main_api === 'openai',
        isRecoveryMessage: isAssistantRecoveryMessageId,
        recoveryIdentityAt: id => shell().state.chat[id],
        recoveryIndexOf: message => shell().state.chat.indexOf(message),
        createRecoveryMessage: createRecoveryMessagePort(state),
        getModel: () => shell().state.generatingAttemptModel,
        setModel: model => { shell().state.generatingAttemptModel = model; },
        continueGeneration: (generationType, nextDepth) => Generate(generationType, { automatic_trigger: state.automatic_trigger, force_name2: state.force_name2, quiet_prompt: state.quiet_prompt, quietToLoud: state.quietToLoud, skipWIAN: state.skipWIAN, signal: state.signal, quietImage: state.quietImage, quietName: state.quietName, depth: nextDepth }, state.dryRun),
        transport: createTransportPorts(state, locals),
        stream: createStreamPorts(state, locals),
        round: createRoundPorts(),
        response: createResponsePorts(state, locals),
        failure: createFailurePorts(state, locals),
    });
}
