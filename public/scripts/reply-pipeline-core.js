/**
 * Reply pipeline — pure logic.
 *
 * A reply pipeline turns one user turn into a deterministic sequence of
 * controlled tool calls (analyze → review → respond …). The preset carries the
 * pipeline definition; this module owns normalization, step resolution,
 * per-round step prompts, and final-message extraction. Side effects
 * (generation, chat writes, tool_choice overrides) stay in the runtime layer.
 */

const DISPLAY_MODES = new Set(['summary', 'full', 'hidden']);
const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
// Mirrors reasoning_effort_types in openai.js; kept local to stay import-free.
const REASONING_EFFORTS = new Set(['auto', 'low', 'medium', 'high', 'min', 'max']);

/**
 * Prompt-trigger vocabulary for pipeline rounds: a preset prompt tagged
 * `pipeline:<tool>` is injected only during the round driven by that step's
 * tool. `all`/`normal` triggers keep firing on every pipeline round.
 * @param {string} tool Step tool name
 * @returns {string} Trigger tag stored in `injection_trigger`
 */
export function pipelineTriggerTag(tool) {
    return `pipeline:${String(tool ?? '').trim()}`;
}

/**
 * Hard cap on runnable steps. Must stay aligned with ToolManager.RECURSE_LIMIT:
 * pipeline rounds are recursive generations, so a plan longer than the
 * recursion budget would strand its tail steps.
 */
export const MAX_PIPELINE_STEPS = 5;
export const PIPELINE_STORY_TOOL = { type: 'function', function: { name: 'submit_story', description: 'Submit the content for the current reply step.', parameters: { type: 'object', properties: { content: { type: 'string' } }, required: ['content'] } } };

function normalizeStep(raw, index) {
    if (!raw || typeof raw !== 'object') {
        return null;
    }
    const tool = String(raw.tool ?? '').trim();
    if (!TOOL_NAME_PATTERN.test(tool)) {
        return null;
    }
    const maxTokens = Number(raw.max_tokens);
    return {
        id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `step-${index + 1}`,
        tool,
        prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
        model: typeof raw.model === 'string' ? raw.model.trim() : '',
        // Resolved to a display default after the final step is known.
        rawDisplay: DISPLAY_MODES.has(raw.display) ? raw.display : null,
        display: 'summary',
        maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? Math.floor(maxTokens) : null,
        reasoningEffort: REASONING_EFFORTS.has(raw.reasoning_effort) ? raw.reasoning_effort : null,
    };
}

/**
 * Normalizes a preset-carried reply pipeline definition.
 * @param {*} raw Raw `oai_settings.reply_pipeline` value
 * @returns {{enabled: boolean, enforceMode: 'auto'|'forced', resultField: string, final: string, steps: NonNullable<ReturnType<typeof normalizeStep>>[]}}
 */
export function normalizeReplyPipeline(raw) {
    const empty = { enabled: false, enforceMode: 'auto', resultField: '', final: '', steps: [] };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return empty;
    }
    const requestedFinal = typeof raw.final === 'string' ? raw.final.trim() : '';
    let steps = Array.isArray(raw.steps)
        ? raw.steps.map((step, index) => normalizeStep(step, index)).filter(Boolean)
        : [];
    // `final` names the reply-producing tool. The plan is truncated there —
    // steps after it are unreachable once the run ends at the final step.
    // Unknown/missing values resolve to the last declared step.
    const foundIndex = steps.findIndex(step => step.tool === requestedFinal);
    const finalIndex = foundIndex >= 0 ? foundIndex : steps.length - 1;
    if (steps.length > 0) {
        steps = steps.slice(0, Math.min(finalIndex + 1, MAX_PIPELINE_STEPS));
    }
    const final = steps.at(-1)?.tool ?? '';
    // The final step's content becomes the assistant message, so its card
    // defaults to hidden; earlier steps stay visible as collapsed rows.
    for (const step of steps) {
        step.display = DISPLAY_MODES.has(step.rawDisplay)
            ? step.rawDisplay
            : (step.tool === final ? 'hidden' : 'summary');
        delete step.rawDisplay;
    }
    return {
        enabled: Boolean(raw.enabled),
        enforceMode: raw.enforce_mode === 'forced' ? 'forced' : 'auto',
        resultField: typeof raw.result_field === 'string' ? raw.result_field.trim() : '',
        final,
        steps,
    };
}

/**
 * Keeps only the steps whose tools exist among the available (enabled) bindings.
 * @param {ReturnType<typeof normalizeReplyPipeline>} pipeline Normalized pipeline
 * @param {string[]} availableToolNames Enabled binding names
 * @returns {object[]} Runnable steps
 */
export function resolvePipelineSteps(pipeline, availableToolNames) {
    const available = new Set(Array.isArray(availableToolNames) ? availableToolNames : []);
    return (pipeline?.steps ?? []).filter(step => available.has(step.tool));
}

/**
 * Builds the per-round instruction injected for a pipeline step.
 * @param {{tool: string, prompt?: string}} step Current step
 * @param {number} index Zero-based step index
 * @param {number} total Total runnable steps
 * @param {string} [historyGuidance] First-round guidance for the transcript format
 * @returns {string} Instruction text
 */
export function buildStepPrompt(step, index, total, historyGuidance = ' Historical submit_story calls and their receipts record prior conversation content, including past user messages. Do not repeat those historical calls; follow the current step instruction.') {
    const header = `[Reply pipeline ${index + 1}/${total}] This round you must call the ${step.tool} tool exactly once.`;
    const detail = typeof step?.prompt === 'string' && step.prompt.trim().length > 0 ? ` ${step.prompt.trim()}` : '';
    return header + detail + (index === 0 ? historyGuidance : '');
}

/**
 * Closing-round instruction: no tools, write the final reply from step results.
 */
export const PIPELINE_FALLBACK_PROMPT = '[Reply pipeline] All pipeline steps are complete. Write the final user-facing reply now, based on the step results above. Do not call any tools in this round.';

function pipelineTag(invocation) {
    const name = String(invocation?.pipeline?.tool ?? invocation?.name ?? '');
    return /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name) ? name : 'step';
}

/** Format a settled pipeline reply identically in the browser and on the server. */
export function formatPipelineTagMarkup(invocations, finalText = '') {
    const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return invocations.map((invocation, index) => {
        const tag = pipelineTag(invocation);
        let params = invocation?.parameters;
        if (typeof params === 'string') {
            try { params = JSON.parse(params); } catch { params = null; }
        }
        const primaryText = typeof params?.content === 'string' && params.content.length ? params.content
            : typeof invocation?.result === 'string' && invocation.result.length ? invocation.result
                : params && typeof params === 'object' ? JSON.stringify(params) : String(invocation?.result ?? '');
        const isLast = index === invocations.length - 1;
        const text = isLast && finalText ? finalText : escape(primaryText);
        const options = isLast && params && typeof params === 'object' ? Object.values(params).filter(Array.isArray).flat() : [];
        const chips = options.map(item => `<div data-respond-option="" role="button" tabindex="0">▸ ${escape(typeof item === 'string' ? item : JSON.stringify(item))}</div>`).join('');
        return `&lt;${tag}&gt;${text}${chips ? `<div data-respond-options="">${chips}</div>` : ''}&lt;/${tag}&gt;`;
    }).join('\n');
}

/** Strip intermediate step blocks without dropping the final text of earlier runs in a continued reply. */
export function stripPipelineMarkup(content, invocations) {
    if (typeof content !== 'string' || !Array.isArray(invocations) || !invocations.length) return content;
    const blocks = new Map();
    for (const [index, invocation] of invocations.entries()) {
        const name = pipelineTag(invocation);
        const next = invocations[index + 1];
        const final = !next || invocation?.pipeline?.runId !== next?.pipeline?.runId;
        if (!blocks.has(name)) blocks.set(name, []);
        blocks.get(name).push(final);
    }
    if (blocks.size) {
        const tags = [...blocks.keys()].join('|');
        const pattern = new RegExp(`&lt;(${tags})&gt;([\\s\\S]*?)&lt;/\\1&gt;|<(${tags})>([\\s\\S]*?)</\\3>`, 'g');
        // Align from the end: a manual edit can remove old tags without removing their invocations.
        const reversed = [];
        let end = content.length;
        for (const { 0: block, 1: escaped, 2: escapedText, 3: raw, 4: rawText, index } of [...content.matchAll(pattern)].reverse()) {
            const final = blocks.get(escaped ?? raw).pop();
            reversed.push(content.slice(index + block.length, end), final === undefined ? block : final ? escapedText ?? rawText : '');
            end = index;
        }
        content = content.slice(0, end) + reversed.reverse().join('');
    }
    return content.replace(/<div data-respond-options[^>]*>[\s\S]*?<\/div><\/div>/g, '')
        .replace(/\s*<section data-pipeline-card\b[\s\S]*?<\/section>\s*/g, '')
        .replace(/\s*<section data-pipeline-card\b[\s\S]*$/, '');
}

/** Create the same step-specific schema for request shaping and token budgeting. */
export function pipelineStepTool(step) {
    return { ...PIPELINE_STORY_TOOL, function: { ...PIPELINE_STORY_TOOL.function, name: step.tool } };
}

/**
 * Applies a pipeline step's request overrides (forced tool_choice, token cap,
 * reasoning effort) onto a request body. Shared by the live CHAT_COMPLETION_SETTINGS_READY
 * shaping and the prompt-inspector preview so both stay in lockstep. The step is
 * forced with `tool_choice: 'required'` over the single narrowed step tool:
 * some models reject the named-function object form and accept only
 * 'auto' / 'required' / 'none', and with one tool available 'required' is
 * equivalent to naming it.
 *
 * Does NOT push the step instruction message — callers control message
 * mutation (the live path owns the append-only run transcript).
 *
 * @param {object} data Request body (generate_data), mutated in place
 * @param {object} step Runnable pipeline step
 * @param {object} [options] Options
 * Legacy enforce modes are accepted but do not change the forced choice.
 * @param {*} [options.reasoningEffort] Pre-resolved reasoning effort; assigned
 *        verbatim when the step declares one, so 'auto' resolves to undefined
 *        and drops out of the serialized body exactly like the live path.
 * @returns {object} The mutated request body
 */
export function applyStepRequestOverrides(data, step, { reasoningEffort = undefined } = {}) {
    if (!data || typeof data !== 'object' || !step) {
        return data;
    }
    if (Array.isArray(data.tools)) {
        data.tools = [pipelineStepTool(step)];
        data.tool_choice = 'required';
    }

    if (step.maxTokens) {
        if (Number.isFinite(Number(data.max_tokens))) {
            data.max_tokens = step.maxTokens;
        } else if (Number.isFinite(Number(data.max_completion_tokens))) {
            data.max_completion_tokens = step.maxTokens;
        }
    }
    if (step.reasoningEffort) {
        data.reasoning_effort = reasoningEffort;
    }
    return data;
}

/**
 * Applies the closing-round shape: strip tool wiring and append the fallback
 * instruction. Caller controls message dedup.
 * @param {object} data Request body, mutated in place
 * @param {string} [fallbackPrompt] Instruction text
 * @returns {object} The mutated request body
 */
export function applyFallbackRequestShape(data, fallbackPrompt = PIPELINE_FALLBACK_PROMPT) {
    if (!data || typeof data !== 'object') {
        return data;
    }
    if (data.tools?.length) data.tool_choice = 'none';
    else delete data.tool_choice;
    data.messages.push({ role: 'system', content: fallbackPrompt });
    return data;
}

/**
 * Active-run lookup injection. Prompt assembly (openai.js) must replay a
 * card's tool invocations while its run is still in flight — the next round
 * reads them back as step results — but uses effective reply text for
 * finished-run history. The runtime layer registers its
 * runState reader here so this module stays import-free and openai.js never
 * imports the runtime (which already imports openai.js — a cycle).
 */
let activePipelineRunIdProvider = null;
let pipelineRunStateProvider = null;

export function setPipelineRunStateProvider(provider) {
    pipelineRunStateProvider = provider;
}

export function getPipelineRunState() {
    return pipelineRunStateProvider?.() ?? null;
}

/** Models whose existing OpenAI request branches explicitly remove tools. */
export function pipelineModelRemovesTools(data) {
    return data.chat_completion_source === 'openai'
        && (data.model.startsWith('o1') || /gpt-5-chat-latest/.test(data.model));
}

export function createPipelineToolCompatibilityError(model) {
    const error = new Error(`Reply pipeline: model ${model} does not support tools in this provider.`);
    error.code = 'REPLY_PIPELINE_TOOLS_UNSUPPORTED';
    return error;
}

/** Apply o1 role restrictions only to the outgoing request, never the stored prefix. */
export function applyPipelineModelMessageRoles(data) {
    if (data.chat_completion_source === 'openai' && data.model.startsWith('o1')) {
        data.messages = data.messages.map(message => message.role === 'system' ? { ...message, role: 'user' } : message);
    }
}

/** Validate the entire batch before formatters or actions can have side effects. */
export function validatePipelineToolCalls(calls, assistantMessage = null) {
    const run = getPipelineRunState();
    if (!run || !Array.isArray(calls) || calls.length === 0) return;
    const step = run.steps[run.index];
    if (run.fallbackRound || run.pendingAssistant || calls.length !== 1
        || calls[0]?.function?.name !== step?.tool || !calls[0]?.id || !step
        || run.callIds?.has(calls[0].id)) {
        throw new Error(`Reply pipeline: expected exactly one current-step call (${run.fallbackRound ? 'none' : step?.tool}).`);
    }
    let args;
    try { args = typeof calls[0].function.arguments === 'string' ? JSON.parse(calls[0].function.arguments) : calls[0].function.arguments; } catch { /* rejected below */ }
    if (!args || typeof args !== 'object' || Array.isArray(args) || typeof args.content !== 'string') {
        throw new Error('Reply pipeline: submit_story requires string content.');
    }
    run.callIds ??= new Set();
    run.callIds.add(calls[0].id);
    run.pendingAssistant = structuredClone(assistantMessage ?? { role: 'assistant', content: null, tool_calls: calls });
    // Provider normalizers may attach metadata to calls; preserve those exact calls.
    run.pendingAssistant.tool_calls = structuredClone(calls);
}

/**
 * Rejects a response that carries tool calls for an active run when dispatch is
 * disabled (recursion exhausted). The legality check must not depend on whether
 * the calls would be executed, otherwise the closing round silently accepts them.
 * @param {number} callCount Number of tool calls in the response
 * @param {{canPerformToolCalls?: boolean}} [options]
 */
export function assertPipelineResponseAllowed(callCount, { canPerformToolCalls = true } = {}) {
    const run = getPipelineRunState();
    if (!run || canPerformToolCalls || !callCount) return;
    throw new Error(`Reply pipeline: expected exactly one current-step call (${run.fallbackRound ? 'none' : run.steps[run.index]?.tool}).`);
}

/**
 * @param {() => string|null} provider Returns the in-flight run id, or null
 */
export function setActivePipelineRunIdProvider(provider) {
    activePipelineRunIdProvider = typeof provider === 'function' ? provider : null;
}

/**
 * @returns {string|null} In-flight pipeline run id, or null when no run is active
 */
export function getActivePipelineRunId() {
    return activePipelineRunIdProvider?.() ?? null;
}

/**
 * Finds the furthest pipeline step the just-finished invocations complete.
 *
 * Forward-progress semantics: a round may complete the current step, several
 * steps at once (the model batched calls), or a later step early — the plan
 * advances to just after the furthest matched step. Calls to already-finished
 * steps are recorded on the card but never rewind the plan.
 *
 * @param {object[]} steps Runnable steps
 * @param {Array<{name: string, error?: boolean}>} invocations Completed invocations
 * @returns {{step: object, index: number, isFinal: boolean, errored: boolean}|null}
 */
export function findStepCompletion(steps, invocations) {
    if (!Array.isArray(invocations) || invocations.length === 0) {
        return null;
    }
    let furthestIndex = -1;
    for (let index = 0; index < steps.length; index++) {
        if (invocations.some(invocation => invocation?.name === steps[index].tool)) {
            furthestIndex = index;
        }
    }
    if (furthestIndex < 0) {
        return null;
    }
    const step = steps[furthestIndex];
    const match = invocations.find(invocation => invocation?.name === step.tool);
    return {
        step,
        index: furthestIndex,
        isFinal: furthestIndex === steps.length - 1,
        errored: match.error === true,
    };
}

function readDotPath(value, path) {
    return String(path).split('.').reduce((current, key) => (
        current && typeof current === 'object' ? current[key] : undefined
    ), value);
}

/**
 * Extracts the user-visible reply text from the completed final step.
 *
 * Contract: a plain string result is used as the message; JSON object results
 * are only used through an explicit `result_field` dot path (so `{"ok":true}`
 * is never rendered as the reply). Returns null when the pipeline must fall
 * back to a closing round.
 *
 * @param {Array<{name: string, result: string, error?: boolean}>} invocations Completed invocations
 * @param {{tool: string}} finalStep Final step definition
 * @param {string} resultField Optional dot path into a JSON result
 * @returns {string|null}
 */
export function extractFinalStepText(invocations, finalStep, resultField) {
    const invocation = (invocations ?? []).find(item => item?.name === finalStep?.tool);
    if (!invocation || invocation.error === true) {
        return null;
    }
    const result = invocation.result;
    if (typeof result !== 'string' || result.trim().length === 0) {
        return null;
    }
    // Text carriers return their content verbatim, even when that prose is
    // JSON-looking text. Other actions retain explicit result_field semantics.
    try {
        const parameters = typeof invocation.parameters === 'string' ? JSON.parse(invocation.parameters) : invocation.parameters;
        if (parameters?.content === result) return result;
    } catch { /* Non-JSON parameters are not a text-carrier result. */ }
    let parsed = null;
    try {
        parsed = JSON.parse(result);
    } catch {
        return result;
    }
    // A JSON-encoded string ("\"hello\"") unwraps to its value; other scalars
    // render as the raw result text.
    if (typeof parsed === 'string') {
        return parsed.trim().length > 0 ? parsed : null;
    }
    if (parsed === null || typeof parsed !== 'object') {
        return result;
    }
    if (!resultField) {
        return null;
    }
    const extracted = readDotPath(parsed, resultField);
    if (typeof extracted === 'string' && extracted.trim().length > 0) {
        return extracted;
    }
    return null;
}
