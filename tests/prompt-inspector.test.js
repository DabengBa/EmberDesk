import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from '@jest/globals';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

async function importFreshCore() {
    return import(`../public/scripts/reply-pipeline-core.js?cacheBust=${Date.now()}-${Math.random()}`);
}

describe('pipeline request shaping shared by live send and preview', () => {
    test('applyStepRequestOverrides pins the current step regardless of legacy mode', async () => {
        const { applyStepRequestOverrides } = await importFreshCore();

        const forced = { messages: [], tools: [{ type: 'function' }] };
        applyStepRequestOverrides(forced, { tool: 'analyze' }, { enforceMode: 'forced' });
        expect(forced.tool_choice).toBe('required');
        expect(forced.tools[0].function.name).toBe('analyze');

        const soft = { messages: [], tools: [{ type: 'function' }] };
        applyStepRequestOverrides(soft, { tool: 'analyze' }, { enforceMode: 'soft' });
        expect(soft.tool_choice).toBe('required');
        expect(soft.tools[0].function.name).toBe('analyze');

        const noTools = { messages: [] };
        applyStepRequestOverrides(noTools, { tool: 'analyze' }, { enforceMode: 'forced' });
        expect(noTools.tool_choice).toBeUndefined();
    });

    test('applyStepRequestOverrides applies per-step token cap and reasoning effort', async () => {
        const { applyStepRequestOverrides } = await importFreshCore();

        const data = { messages: [], max_tokens: 4000 };
        applyStepRequestOverrides(data, { tool: 'analyze', maxTokens: 1200, reasoningEffort: 'high' }, { reasoningEffort: 'high' });
        expect(data.max_tokens).toBe(1200);
        expect(data.reasoning_effort).toBe('high');

        // Reasoning 'auto' resolves to undefined and drops out like the live path.
        const auto = { messages: [], reasoning_effort: 'medium' };
        applyStepRequestOverrides(auto, { tool: 'analyze', reasoningEffort: 'auto' }, { reasoningEffort: undefined });
        expect('reasoning_effort' in auto).toBe(true);
        expect(auto.reasoning_effort).toBeUndefined();
    });

    test('applyFallbackRequestShape strips tool wiring and appends the closing prompt', async () => {
        const { applyFallbackRequestShape } = await importFreshCore();

        const data = {
            messages: [],
            tools: [{ type: 'function' }],
            tool_choice: 'required',
        };
        applyFallbackRequestShape(data, 'close it out');
        expect(data.tools).toEqual([{ type: 'function' }]);
        expect(data.tool_choice).toBe('none');
        expect(data.messages).toEqual([{ role: 'system', content: 'close it out' }]);
    });
});

describe('prompt inspector wiring (structure)', () => {
    test('live attempts and preview resolve model before request assembly', () => {
        const dispatch = read('app/lib/generation/service-dispatch.ts');
        const prepare = read('app/lib/generation/service-prepare.ts');
        expect(prepare).toContain('liveModel: resolvePipelineModel,');
        expect(prepare).toContain('previewModel: model => resolvePreviewPipelineModel(model, 0),');
        expect(dispatch).toMatch(/isOpenAIStreaming: \((?:model(?::[^)]*?)?,?\s*)?generationType(?::[^)]*?)?\) => isChatCompletionStreaming\(shell\(\)\.state\.oai_settings, model, generationType\)/);
        expect(dispatch).toContain('getGenerationLifecycleService().runGenerationDispatch({');
        expect(read('app/lib/generation/attempt-executor.ts')).toContain('runTransportAttempt({');
        expect(read('public/scripts/openai-request.js')).toContain('model: requestedModel');
    });
    test('attempt model is used for message provenance and not attributed to pipeline progress cards', () => {
        const dispatch = read('app/lib/generation/service-dispatch.ts');
        const script = read('app/lib/generation/runtime.js');
        const tools = read('public/scripts/tool-calling.js');
        expect(dispatch).toMatch(/setAttemptModel: \(?model(?::[^)]*?)?\)? => \{ shell\(\)\.state\.generatingAttemptModel = model; \}/);
        expect(dispatch).toContain('getGenerationLifecycleService().runGenerationDispatch({');
        expect(read('app/lib/generation/attempt-executor.ts')).toContain('runTransportAttempt({');
        expect(script).toContain('generatingAttemptModel ?? getChatCompletionModel()');
        expect(tools).toContain('model: pipelineMeta ? null : getGeneratingModel()');
    });
    test('non-chat-completion streaming keeps the existing consumer decision', () => {
        const dispatch = read('app/lib/generation/service-dispatch.ts');
        expect(dispatch).toContain('isStreaming: isStreamingEnabled');
        expect(dispatch).toContain('getGenerationLifecycleService().runGenerationDispatch({');
        const typed = read('app/lib/generation/attempt-executor.ts');
        expect(typed).toContain('ports.isStreaming() && input.type !== \'quiet\'');
    });
    test('preview validates provider tool metadata against its resolved step model', () => {
        const service = read('app/lib/generation/service-assemble.ts');
        expect(read('app/lib/generation/attempt-executor-composition.ts')).toContain('pipeline && !pipeline.fallback && !ports.canUseTools(requestBody.model)');
        expect(service).toContain('canUseTools: model => shell().state.ToolManager.canPerformToolCalls(type, shell().state.oai_settings, model)');
    });
    test('keeps prompt inspector controls discoverable by accessible name', () => {
        const inspector = read('app/components/prompt-panel/PromptInspector.tsx');
        const panel = read('app/components/prompt-panel/PromptPanel.tsx');
        expect(inspector).toContain('aria-label={translate(\'Close\')}');
        expect(panel).toMatch(/<textarea\s+className=\{`text_pole prompt-content-modal-textarea[^`]*`\}[\s\S]*?aria-label=\{translate\('Edit \$\{0\} content'\)\.replace\('\$\{0\}', state\.promptsById\[contentPopup\.id\]\?\.name \?\? contentPopup\.id\)\}/);
    });

    test('sendOpenAIRequest delegates request building and emits SETTINGS_READY itself', () => {
        const openai = read('public/scripts/openai-request.js');
        expect(openai).toContain('export async function buildChatCompletionRequest');
        expect(openai).toContain('emitSettingsReady: true');
        expect(openai).toMatch(/buildChatCompletionRequest[\s\S]*?CHAT_COMPLETION_SETTINGS_READY/);
        // The send path must not emit the event a second time.
        const sendFn = openai.slice(openai.indexOf('async function sendOpenAIRequest'));
        expect(sendFn.split('CHAT_COMPLETION_SETTINGS_READY')).toHaveLength(1);
    });

    test('prepareOpenAIMessages supports squash/bookkeep overrides and returns the completion', () => {
        const openai = read('public/scripts/openai-assembly.js');
        expect(openai).toContain('{ squash = null, bookkeep = true } = {}');
        expect(openai).toContain('if (bookkeep) {\n        openai_messages_count');
        expect(openai).toContain('if (bookkeep) {\n            promptManager.setChatCompletion(chatCompletion);');
        expect(openai).toContain('chatCompletion.error = error');
    });

    test('ChatCompletion exposes entries + dropped entries for the inspector', () => {
        const completion = read('public/scripts/openai-completion.js');
        const history = read('public/scripts/openai-history.js');
        expect(completion).toContain('getChatEntries()');
        expect(completion).toContain('setDroppedEntries(entries)');
        expect(completion).toContain('getDroppedEntries()');
        // Wire format unchanged: getChat still returns plain messages. Turn
        // summaries keep their own identifiers (single + grouped variants).
        expect(history).toContain('`chatHistory-${messages.length - index}`');
        expect(history).toContain('`chatSummary-turn-');
        expect(history).toContain('`chatSummary-turns-');
    });

    test('preview mode assembles the pending message without writing chat state', () => {
        const service = read('app/lib/generation/service.ts');
        const prepare = read('app/lib/generation/service-prepare.ts');
        const assemble = read('app/lib/generation/service-assemble.ts');
        expect(service).toContain('preview = null');
        const typed = read('app/lib/generation/attempt-executor.ts');
        expect(prepare).toContain('getGenerationLifecycleService().prepareOwnedGeneration({');
        const owned = read('app/lib/generation/attempt-executor-owned.ts');
        const composition = read('app/lib/generation/attempt-executor-composition.ts');
        expect(owned).toContain('const entry = createRequestEntry(input, ports.entry)');
        expect(typed).toContain('const isPreview = Boolean(input.preview && typeof input.preview === \'object\')');
        expect(owned).toContain('const userInput = await assembleUserInput({');
        expect(prepare).toContain('buildUser: (text, bias) => buildUserMessage(text, bias)');
        expect(assemble).toContain('const previewPendingMessage = prepared.pending');
        expect(composition).toContain('pending = await ports.buildUser(text, bias)');
        expect(assemble).toContain('emitSettingsReady: false');
        expect(assemble).toContain('shape: (body, index) => previewPipelineRequestShaping(body, { round: index })');
        // Preview must return before sendGenerationRequest runs.
        expect(composition).toContain('if (input.preview) return { kind: \'terminal\', value: await ports.preview(data, completion, summarized) }');
        expect(assemble).toContain('preview: (data, chatCompletion, summarized) => buildPreviewRequestResult({');
        const previewBlock = owned.indexOf('if (assembly.stages.kind === \'terminal\') return assembly.stages.value;');
        const sendCall = owned.indexOf('return ports.dispatch(prepared.state, assembly);', previewBlock);
        expect(previewBlock).toBeGreaterThan(-1);
        expect(sendCall).toBeGreaterThan(previewBlock);
    });

    test('preview disables prompt bookkeeping and forces squashing', () => {
        const service = read('app/lib/generation/service-assemble.ts');
        const typed = read('app/lib/generation/attempt-executor.ts');
        expect(service).toContain('getGenerationLifecycleService().assemblePromptContent({');
        const owned = read('app/lib/generation/attempt-executor-owned.ts');
        expect(owned).toContain('assembleOpenAI: messages => assembleOpenAIRequest({');
        expect(service).toContain('round: Number(state.preview?.round ?? 0)');
        expect(service).toContain('previewTag: getPreviewPipelineTriggerTag');
        expect(service).toContain('prepare: prepareOpenAIMessages');
        expect(typed).toContain('{ squash: isPreview ? true : null, bookkeep: !isPreview }');
        expect(typed).toContain('pipelineStepTag: isPreview ? ports.previewTag(round) : ports.liveTag(type)');
    });

    test('preview never emits CHAT_COMPLETION_SETTINGS_READY', () => {
        const service = read('app/lib/generation/service-assemble.ts');
        // SETTINGS_READY listeners (TempResponseLength, live pipeline shaping)
        // mutate settings — the preview builds the body with emitSettingsReady: false.
        expect(service).not.toContain('event_types.CHAT_COMPLETION_SETTINGS_READY');
        expect(service).not.toContain('eventSource.emit(event_types.CHAT_COMPLETION_SETTINGS_READY');
    });

    test('preview prompt writes use the typed request-local map without a global snapshot', () => {
        const service = read('app/lib/generation/service-assemble.ts');
        const typed = read('app/lib/generation/attempt-executor.ts');
        expect(read('app/lib/generation/service-prepare.ts')).toContain('getGenerationLifecycleService().prepareOwnedGeneration({');
        const owned = read('app/lib/generation/attempt-executor-owned.ts');
        expect(owned).toContain('createPromptContext({ ...ports.promptContext, isolated: entry.isPreview })');
        expect(service).toContain('promptContext.requestPrompts()');
        expect(service).not.toContain('preview.promptScope.mutate(work)');
        expect(owned).toContain('if (!isolatedPrompts) isolatedPrompts = snapshotPrompts()');
    });

    test('sendMessageAsUser delegates message construction to buildUserMessage', () => {
        const script = read('app/lib/chat/session-runtime.js');
        const service = read('app/lib/chat/user-message-service.js');
        expect(script).toContain("import { createChatPublicationAccessors } from '/react/login/workspace/chat.js';");
        expect(script).toContain('const chatPublicationAccessors = createChatPublicationAccessors({');
        expect(script).toContain('export const buildUserMessage = (...args) => chatPublicationAccessors.buildUserMessage(...args);');
        expect(script).toContain('export const sendMessageAsUser = (...args) => chatPublicationAccessors.sendMessageAsUser(...args);');
        expect(service).toContain('await buildUserMessage(messageText, messageBias, { compact, name })');
        expect(service).toContain('await deps.populateAttachment(message, isCurrent)');
        expect(script).toContain('regexUserInput: text => getRegexedString(text, regex_placement.USER_INPUT)');
        expect(script).toContain('substitute: text => substituteParams(text)');
    });

    test('pipeline preview shaping never touches runState', () => {
        const pipeline = read('public/scripts/reply-pipeline.js');
        const previewFn = pipeline.slice(
            pipeline.indexOf('export function previewPipelineRequestShaping'),
            pipeline.indexOf('export function initReplyPipeline'),
        );
        expect(previewFn).not.toContain('runState');
        expect(previewFn).toContain('getRunnablePipeline()');
        expect(previewFn).toContain('buildStepPrompt(');
        expect(previewFn).toContain('applyStepRequestOverrides(');
        expect(previewFn).toContain('applyFallbackRequestShape(');
        // Live shaping still routes through the shared core helpers.
        const liveFn = pipeline.slice(
            pipeline.indexOf('export function applyPipelineRequestShaping'),
            pipeline.indexOf('function resolveStepReasoningEffort'),
        );
        expect(liveFn).toContain('applyStepRequestOverrides(');
    });

    test('shell context exposes the shared builders', () => {
        const script = read('app/lib/generation/runtime-shell-context.js');
        expect(script).toContain('buildUserMessage: (...args) => chatPublicationAccessors.buildUserMessage(...args)');
        expect(script).toContain('buildChatCompletionRequest: (...args) => buildChatCompletionRequest(...args)');
    });

    test('prompt drawer header exposes the inspector entry point', () => {
        const panels = read('app/workspace-panels.tsx');
        expect(panels).not.toContain('mountPromptInspector');
        expect(panels).not.toContain('unmountPromptInspector');
        expect(read('app/components/workspace/WorkspacePromptPanel.tsx')).toContain('<PromptInspectorButton bridge={bridge} />');
        expect(read('app/components/workspace/WorkspaceAuxiliaryPanels.tsx')).toContain('<PromptInspector bridge={panels.promptInspector.bridge}');
        expect(read('app/components/workspace/WorkspaceHost.tsx')).toContain('<WorkspaceAuxiliaryPanels />');

        const startup = read('app/compat/workspace-startup-native.ts');
        expect(read('app/lib/generation/prompt-bridges.js')).toContain('__emberDeskPromptInspectorBridge');
        expect(startup).toContain('openInspector: () => { void openPromptInspector(bridges.getPromptInspectorBridge()); }');
        expect(read('app/components/workspace/workspace-entry.ts')).toContain('prompt: createPromptPanelProps()');
        expect(read('app/components/workspace/workspace-entry.ts')).not.toContain('promptInspectorCommands:');
        expect(read('app/lib/generation/prompt-bridges.js')).toContain('ports.previewNextGenerationRequest({ round })');
    });
});
