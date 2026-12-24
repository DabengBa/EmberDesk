import { extractFinalStepText, formatPipelineTagMarkup, normalizeReplyPipeline, pipelineModelRemovesTools } from '../app/lib/generation/pipeline/reply-pipeline-core.ts';
import { DEFAULT_PIPELINE_ACTION, normalizeToolBindings } from '../app/lib/tool-bindings-core.ts';
import { buildGenerationLifecycleAttempts, getFallbackOpenAIModel, isRecoverableGenerationFailure } from '../app/lib/generation/shared-state.ts';
import { assembleServerPipelineTail, assembleServerPrompt, type ServerPromptCommand, type ServerPromptRuntime, type ServerPromptSnapshot } from './server-prompt.ts';
import { record, string, ServerPromptError } from './server-prompt/snapshot.ts';
import { InvalidModelReply, ModelResponseStatusError, streamServerModel, type ModelAssistantMessage, type ModelToolCall } from './server-generation-model-transport.ts';
import type { ExecuteGeneration, PipelineInvocation } from './server-generation-service.ts';
import type { createWireLogRecorder } from './wire-log-recorder.ts';

function pipelineFor(snapshot: ServerPromptSnapshot) {
    const settings = record(snapshot.settings.oai_settings);
    const pipeline = normalizeReplyPipeline(settings.reply_pipeline);
    if (!pipeline.enabled) return null;
    const feature = record(snapshot.settings.feature_settings ?? snapshot.settings.extension_settings);
    const bindings = normalizeToolBindings(feature.tool_bindings);
    const steps = pipeline.steps.flatMap((step: any) => {
        const binding = bindings.find(binding => binding.name === step.tool);
        return binding && (!binding.enabled || binding.stealth) ? [] : [{ ...step,
            actionBody: binding && binding.actionBody !== DEFAULT_PIPELINE_ACTION ? binding.actionBody : undefined }];
    });
    return steps.length ? { ...pipeline, steps } : null;
}

export async function prepareServerGeneration(snapshot: ServerPromptSnapshot, command: ServerPromptCommand, runtime: ServerPromptRuntime) {
    const pipeline = pipelineFor(snapshot);
    const prompt = await assembleServerPrompt(snapshot, command, pipeline ? {
        ...runtime, pipeline: { step: pipeline.steps[0], steps: pipeline.steps, index: 0, total: pipeline.steps.length },
    } : runtime);
    return { prompt, pipeline };
}

// Force the current step with `tool_choice: 'required'` over only its tool:
// some models reject the named-function object form and accept only
// 'auto' / 'required' / 'none', and with one tool available they are equivalent.
const stepTools = <T extends object>(tools: readonly T[], name: string): T[] =>
    tools.filter(tool => record(record(tool).function).name === name);
const reasoningFor = (step: { reasoningEffort?: string | null }) => step.reasoningEffort === 'auto' ? undefined : step.reasoningEffort ?? undefined;
const stepChoice = (snapshot: ServerPromptSnapshot) => record(record(snapshot.settings.oai_settings).reply_pipeline).enforce_mode === 'auto'
    ? 'auto' as const : 'required' as const;

export async function previewServerGeneration(snapshot: ServerPromptSnapshot, command: ServerPromptCommand, runtime: ServerPromptRuntime, requestedRound: number) {
    const { prompt, pipeline } = await prepareServerGeneration(snapshot, command, runtime);
    if (!pipeline || !prompt.pipeline) return prompt;
    const total = pipeline.steps.length;
    const round = Math.min(requestedRound, total);
    const step = pipeline.steps[round];
    const active = round === 0 ? { ...prompt, tools: prompt.pipeline.tools, promptTokens: prompt.budget.promptTokens }
        : await assembleServerPipelineTail(snapshot,
            { ...runtime, pipeline: step ? { step, steps: pipeline.steps, index: round, total } : { fallback: true, steps: pipeline.steps } },
            prompt.messages, prompt.pipeline.mediaCosts, command, true);
    const rounds = pipeline.steps.map(({ id, tool, display }: any, index: number) => ({ index, id, tool, display }));
    const { contextTokens, responseTokens } = active.connection;
    return { messages: active.messages, connection: active.connection, budget: { contextTokens, responseTokens,
        promptTokens: active.promptTokens, omittedHistory: prompt.budget.omittedHistory },
        tools: step ? stepTools(active.tools, step.tool) : active.tools,
        toolChoice: step ? stepChoice(snapshot) : 'none', maxTokens: step?.maxTokens ?? active.connection.responseTokens,
        reasoningEffort: step ? reasoningFor(step) : undefined,
        previewPipeline: { round, total, fallback: !step, step: step ? rounds[round] : null, rounds,
            control: 'control' in active ? active.control : undefined } };
}

type ExecutionPorts = Pick<Parameters<ExecuteGeneration<unknown>>[0], 'run' | 'signal' | 'emit' | 'waitForStep' | 'emitInvocation'>;


export function runGenerationRound(input: Parameters<typeof streamServerModel>[0], snapshot: ServerPromptSnapshot, clearDraft: () => void): Promise<string>;
export function runGenerationRound<T>(input: Parameters<typeof streamServerModel>[0], snapshot: ServerPromptSnapshot,
    clearDraft: () => void, validate: (text: string, calls: ModelToolCall[], assistant: ModelAssistantMessage) => T): Promise<T>;
export async function runGenerationRound<T>(input: Parameters<typeof streamServerModel>[0], snapshot: ServerPromptSnapshot,
    clearDraft: () => void, validate?: (text: string, calls: ModelToolCall[], assistant: ModelAssistantMessage) => T): Promise<T | string> {
    const configuredFallback = getFallbackOpenAIModel(record(snapshot.settings.oai_settings));
    const fallback = input.tools?.length && pipelineModelRemovesTools({ chat_completion_source: 'openai', model: configuredFallback }) ? '' : configuredFallback;
    const attempts = buildGenerationLifecycleAttempts({ fallbackReady: Boolean(fallback && fallback !== input.model) });
    for (const [index, attempt] of attempts.entries()) {
        input.signal.throwIfAborted();
        const model = attempt.fallbackProvider ? fallback : input.model;
        if (input.tools?.length && pipelineModelRemovesTools({ chat_completion_source: 'openai', model })) {
            throw new ServerPromptError('invalid_config', 'Reply pipeline model does not support tools');
        }
        let streamed = false;
        try {
            let calls: ModelToolCall[] = [];
            let assistant: ModelAssistantMessage = { role: 'assistant' };
            const text = await streamServerModel({ ...input, model, emit(text) { streamed = true; input.emit(text); },
                onTools: (value, message) => { calls = value; assistant = message; } });
            if (validate) return validate(text, calls, assistant);
            if (!text.trim() || calls.length) throw new InvalidModelReply('Expected a non-empty text reply without tool calls');
            return text;
        } catch (error) {
            const recoverable = error instanceof ModelResponseStatusError ? error.status >= 500 || [408, 429].includes(error.status)
                : error instanceof InvalidModelReply || isRecoverableGenerationFailure(error);
            if (input.signal.aborted || index === attempts.length - 1 || !recoverable) throw error;
            if (streamed) clearDraft();
        }
    }
    throw new Error('Missing generation attempts');
}

function requireStepCall(calls: ModelToolCall[], name: string, usedIds: ReadonlySet<string>) {
    const [call] = calls;
    if (calls.length !== 1 || call?.function?.name !== name || !call.id || usedIds.has(call.id)) {
        throw new InvalidModelReply('Expected exactly one matching pipeline tool call');
    }
    let args;
    try { args = record(JSON.parse(call.function.arguments)); }
    catch { throw new InvalidModelReply('Invalid pipeline tool arguments'); }
    if (typeof args.content !== 'string') throw new InvalidModelReply('Invalid pipeline tool content');
    return { call, args, content: args.content };
}

export async function runServerPipeline({ prepared, snapshot, runtime, apiKey, recorder, run, signal, emit, waitForStep, emitInvocation }:
    ExecutionPorts & { prepared: Awaited<ReturnType<typeof prepareServerGeneration>>; snapshot: ServerPromptSnapshot;
        runtime: ServerPromptRuntime; apiKey?: string; recorder: ReturnType<typeof createWireLogRecorder> }) {
    const { pipeline, prompt } = prepared;
    if (!pipeline || !prompt.pipeline) throw new Error('Missing pipeline plan');

    const command = { action: run.kind, temporary: run.temporary };
    const diagnostics = (step: string): Parameters<typeof streamServerModel>[0]['diagnostics'] => ({
        recorder, mode: 'skeleton', context: { type: run.kind, source: 'openai', chatId: run.chatId || undefined,
            charName: string(snapshot.character.name), pipelineRun: run.id, pipelineStep: step, regenerate: run.kind === 'regenerate' },
    });
    let transcript: object[] = [...prompt.messages];
    const callIds = new Set<string>();
    const invocations: PipelineInvocation[] = [];
    for (const [index, step] of pipeline.steps.entries()) {
        const round = index === 0 ? { connection: prompt.connection, ...prompt.pipeline, messages: transcript } : await assembleServerPipelineTail(snapshot,
            { ...runtime, pipeline: { step, steps: pipeline.steps, index, total: pipeline.steps.length } },
            transcript, prompt.pipeline.mediaCosts, command);
        transcript = round.messages;
        const { assistant, call, args, content } = await runGenerationRound({ ...round.connection, messages: transcript, apiKey, signal, emit() {},
            maxTokens: step.maxTokens ?? round.connection.responseTokens, tools: stepTools(round.tools, step.tool),
            toolChoice: stepChoice(snapshot), reasoningEffort: reasoningFor(step), diagnostics: diagnostics(step.tool) }, snapshot, () => {},
        (_raw, calls, assistant) => ({ assistant, ...requireStepCall(calls, step.tool, callIds) }));
        const { id } = call;
        callIds.add(id);
        const result = step.actionBody === undefined ? content : await waitForStep({ name: step.tool, args, actionBody: step.actionBody });
        transcript.push(assistant,
            { role: 'tool', tool_call_id: id, content: step.actionBody === undefined ? 'OK' : result });
        const invocation = { id, name: 'submit_story', displayName: step.tool, parameters: call.function.arguments, result, error: false,
            pipeline: { runId: run.id, stepId: step.id, stepIndex: index, tool: step.tool, display: step.display } };
        invocations.push(invocation);
        emitInvocation(invocation);
    }
    let reply = extractFinalStepText(invocations.slice(-1), { tool: 'submit_story' }, pipeline.resultField);
    if (!reply) {
        const last = invocations.at(-1)!;
        invocations[invocations.length - 1] = { ...last, pipeline: { ...last.pipeline, display: 'summary' } };
        const { connection, messages, tools } = await assembleServerPipelineTail(snapshot,
            { ...runtime, pipeline: { fallback: true, steps: pipeline.steps } }, transcript, prompt.pipeline.mediaCosts, command);
        reply = await runGenerationRound({ ...connection, messages,
            maxTokens: connection.responseTokens, apiKey, signal, emit, tools, toolChoice: 'none', diagnostics: diagnostics('closing') }, snapshot, () => emit('', true));
    } else {
        emit(reply);
    }
    if (!reply.trim()) throw new Error('Empty pipeline reply');
    return { text: formatPipelineTagMarkup(invocations, reply), invocations };
}
