import { SimpleMutex } from '../../public/scripts/util/SimpleMutex.js';

export { createGenerationCallerService } from '../lib/generation/caller';
export { createGenerationDispatch } from '../lib/generation/dispatch.js';

export * from '../lib/generation/workspace';
export { createMainChatGenerationTransportProjection } from '../lib/generation/transport-projection.js';
export { createGenerationRecoveryActions } from '../lib/generation/recovery-actions.js';
export { createGenerationPromptBridges } from '../lib/generation/prompt-bridges.js';
export { createPromptPanelService } from '../lib/prompt-panel-service';
export * from '../lib/generation/shared-state';

// Native entry for the original-URL generation compatibility facade and the
// generation transport. public/script.js installs the single caller/dispatch
// pair and live shell ports; classic modules consume the same instances.

let installed = null;

/**
 * @typedef {object} JsonSchema
 * @property {string} name Name of the schema.
 * @property {object} value JSON schema value.
 * @property {string} [description] Description of the schema.
 * @property {boolean} [strict] If true, the schema will be used in strict mode, meaning that only the fields defined in the schema will be allowed.
 * @property {boolean} [returnInvalid] If true, a string that can't be parsed as a JSON will be returned as is, instead of an empty object.
 */

/** @typedef {{ image?: string, title?: string, inline?: boolean }} ParsedImage */

/**
 * @typedef {object} GenerateQuietPromptParams
 * @property {string} [quietPrompt] Instruction prompt for the AI.
 * @property {boolean} [quietToLoud] Whether the message should be sent in foreground (loud) or background (quiet) mode.
 * @property {boolean} [skipWIAN] Whether to skip addition of World Info and Author's Note into the prompt.
 * @property {string} [quietImage] Image to use for the quiet prompt.
 * @property {string} [quietName] Name to use for the quiet prompt (defaults to "System:").
 * @property {number} [responseLength] Maximum response length.
 * @property {JsonSchema} [jsonSchema] JSON schema for structured generation.
 * @property {boolean} [backgroundGeneration] Whether this quiet request is a background helper flow.
 * @property {boolean} [removeReasoning] Parses and removes the reasoning block according to reasoning format preferences.
 * @property {boolean} [trimToSentence] Whether to trim the response to the last complete sentence.
 * @property {(result: string, ownsRun: () => boolean) => Promise<void>} [onOwnedCompletion] Internal publication hook.
 */

/**
 * @typedef {object} GenerateRawParams
 * @property {string | object[]} [prompt] Prompt to generate a message from.
 * @property {string} [api] API to use. Main API is used if not specified.
 * @property {boolean} [instructOverride] Deprecated no-op kept for positional-call compatibility.
 * @property {boolean} [quietToLoud] Whether to generate a message in system mode.
 * @property {string} [systemPrompt] System prompt to use.
 * @property {number} [responseLength] Maximum response length.
 * @property {boolean} [trimNames] Whether to allow trimming user and character names.
 * @property {string} [prefill] Optional prefill for the prompt.
 * @property {JsonSchema} [jsonSchema] JSON schema for structured generation.
 */

/**
 * @typedef {object} GenerateOptions
 * @property {boolean} [automatic_trigger] If the generation was triggered automatically.
 * @property {boolean} [force_name2] If a character name should be forced to add to the prompt's last line.
 * @property {string} [quiet_prompt] A system instruction to use for the quiet prompt.
 * @property {boolean} [quietToLoud] Whether the system instruction should be sent in background or foreground.
 * @property {boolean} [skipWIAN] Skip adding World Info and Author's Note to the prompt.
 * @property {AbortSignal} [signal] Abort signal to cancel the generation.
 * @property {string} [quietImage] Image URL to use for the quiet prompt.
 * @property {string} [quietName] Name to use for the quiet prompt.
 * @property {number} [depth] Recursion depth for tool calls.
 * @property {JsonSchema} [jsonSchema] JSON schema for structured generation.
 * @property {(result: string, ownsRun: () => boolean) => Promise<void>} [onOwnedCompletion] Internal completion hook.
 */

/**
 * @typedef {object} AdditionalRequestOptions
 * @property {JsonSchema} [jsonSchema]
 * @property {object} [trace] Request-local diagnostic context
 */

/**
 * Sends a non-streaming request to the API.
 * @param {object} ports Live generation transport ports
 * @param {string} type Generation type
 * @param {object} data Generation data
 * @param {AdditionalRequestOptions} [options] Additional request-local options
 * @returns {Promise<object>} Response data from the API
 * @throws {Error|object}
 */
async function sendGenerationRequestWith(ports, type, data, options = {}) {
    const mainApi = ports.mainApi();
    if (mainApi === 'openai') {
        return await ports.sendOpenAIRequest(type, data.prompt, ports.abortController().signal, options);
    }

    throw new Error(`sendGenerationRequest: unsupported API: ${mainApi}`);
}

/**
 * Sends a streaming request to the API.
 * @param {object} ports Live generation transport ports
 * @param {string} type Generation type
 * @param {object} data Generation data
 * @param {AdditionalRequestOptions} [options] Additional request-local options
 * @returns {Promise<any>} Streaming generator
 */
async function sendStreamingRequestWith(ports, type, data, options = {}) {
    const controller = ports.abortController();
    if (controller?.signal?.aborted) {
        throw new Error('Generation was aborted.');
    }

    switch (ports.mainApi()) {
        case 'openai':
            return await ports.sendOpenAIRequest(type, data.prompt, ports.streamingProcessor().abortController.signal, options);
        default:
            throw new Error('Streaming is enabled, but the current API does not support streaming.');
    }
}

export function resetGenerationCompatFacadeForTests() {
    installed = null;
}

export function installGenerationCompatFacade(caller, dispatch, transport = {}) {
    if (installed) return installed;
    const composerMutex = new SimpleMutex(submission => dispatch.submitComposerMessage(submission));
    const ports = {
        mainApi: transport.mainApi ?? (() => 'openai'),
        abortController: transport.abortController ?? (() => null),
        streamingProcessor: transport.streamingProcessor ?? (() => null),
        sendOpenAIRequest: transport.sendOpenAIRequest,
    };
    installed = Object.freeze({
        Generate: (type, options, dryRun) => dispatch.Generate(type, options, dryRun),
        generateQuietPrompt: (...args) => caller.generateQuietPrompt(...args),
        generateRawData: (...args) => caller.generateRawData(...args),
        generateRaw: (...args) => caller.generateRaw(...args),
        stopGeneration: () => dispatch.stopGeneration(),
        canRegenerateLastReply: () => dispatch.canRegenerateLastReply(),
        canContinueLastReply: () => dispatch.canContinueLastReply(),
        hasContinuableReply: () => dispatch.hasContinuableReply(),
        usesWorkspaceGeneration: transport.usesWorkspaceGeneration,
        getWorkspaceGenerationTarget: transport.getWorkspaceGenerationTarget,
        previewWorkspaceGeneration: transport.previewWorkspaceGeneration,
        sendTextareaMessage: submission => composerMutex.update(submission ?? transport.composerSnapshot()),
        getGeneratingApi: transport.getGeneratingApi,
        getGeneratingModel: transport.getGeneratingModel,
        sendGenerationRequest: (...args) => sendGenerationRequestWith(ports, ...args),
        sendStreamingRequest: (...args) => sendStreamingRequestWith(ports, ...args),
    });
    return installed;
}

export function getGeneratingApi() {
    return installed?.getGeneratingApi?.() ?? '';
}

export function getGeneratingModel(mes) {
    if (!installed?.getGeneratingModel) return '';
    return mes !== undefined ? installed.getGeneratingModel(mes) : installed.getGeneratingModel();
}

export function Generate(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.Generate(...args);
}

export async function generateQuietPrompt(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.generateQuietPrompt(...args);
}

export async function generateRawData(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.generateRawData(...args);
}

export async function generateRaw(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.generateRaw(...args);
}

export function stopGeneration() {
    return installed ? installed.stopGeneration() : false;
}

export function canRegenerateLastReply() {
    return installed?.canRegenerateLastReply() ?? false;
}

export function canContinueLastReply() {
    return installed?.canContinueLastReply() ?? false;
}

export function hasContinuableReply() {
    return installed?.hasContinuableReply() ?? false;
}

export function usesWorkspaceGeneration() {
    return installed?.usesWorkspaceGeneration?.() ?? false;
}

export function getWorkspaceGenerationTarget(options) {
    return installed?.getWorkspaceGenerationTarget?.(options) ?? null;
}

export function previewWorkspaceGeneration(round, action) {
    if (!installed?.previewWorkspaceGeneration) throw new Error('Workspace generation preview is not installed');
    return installed.previewWorkspaceGeneration(round, action);
}

export async function sendTextareaMessage(submission) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.sendTextareaMessage(submission);
}

export function sendGenerationRequest(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.sendGenerationRequest(...args);
}

export function sendStreamingRequest(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.sendStreamingRequest(...args);
}
