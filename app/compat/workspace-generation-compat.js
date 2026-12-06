// Native entry for the original-URL generation compatibility facade and the
// generation transport. public/script.js installs the single caller/dispatch
// pair and live shell ports; classic modules consume the same instances.

let installed = null;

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
        sendGenerationRequest: (...args) => sendGenerationRequestWith(ports, ...args),
        sendStreamingRequest: (...args) => sendStreamingRequestWith(ports, ...args),
    });
    return installed;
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
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.stopGeneration();
}

export function sendGenerationRequest(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.sendGenerationRequest(...args);
}

export function sendStreamingRequest(...args) {
    if (!installed) throw new Error('Generation compatibility facade is not installed');
    return installed.sendStreamingRequest(...args);
}
