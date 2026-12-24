import { main_api } from '../settings/workspace-settings';
import { oai_settings } from './openai/openai.ts';
import { getCustomStoppingStrings } from '../settings/power-user.ts';
import { isDataURL } from '../utils/index.ts';
import { removeReasoningFromString } from '../chat/reasoning/reasoning.ts';
import { extractMessageFromData as extractMessageFromDataCore, extractJsonFromData as extractJsonFromDataCore } from '../workspace-runtime-helpers';

/**
 * Gets stopping sequences for the prompt.
 * @param {string} [_api] Optional API name to get API-specific stopping sequences for
 * @returns {string[]} Array of stopping strings
 */
export function getStoppingStrings(_api = main_api) {
    return getCustomStoppingStrings();
}

export function extractTitleFromData(_data: any) {
    return undefined;
}

/**
 * Extracts the image from the response data.
 * @param {object} data Response data
 * @param {object} [options] Extraction options
 * @param {string} [options.mainApi] Main API to use
 * @param {string} [options.chatCompletionSource] Chat completion source
 * @returns {string[]} Extracted images or empty array
 */
export function extractImagesFromData(data: any, { mainApi = null, chatCompletionSource: _chatCompletionSource = null }: Record<string, any> = {}) {
    switch (mainApi ?? main_api) {
        case 'openai': {
            // Data-shape-driven: OpenAI-compatible endpoints may return Gemini-style
            // responseContent parts with inline media.
            const inlineData = data?.responseContent?.parts?.filter((x: any) => x.inlineData && !x.thought)?.map((x: any) => x.inlineData);
            if (Array.isArray(inlineData) && inlineData.length > 0) {
                return inlineData.map(x => `data:${x.mimeType};base64,${x.data}`).filter(isDataURL);
            }
        } break;
    }

    return [];
}

/**
 * Extracts the message from the response data.
 * @param {object} data Response data
 * @param {string} activeApi If it's set, ignores active API
 * @returns {string} Extracted message
 */
export function extractMessageFromData(data: any, activeApi = null) {
    return extractMessageFromDataCore(data, activeApi, main_api);
}

/**
 * Extracts JSON from the response data.
 * @param {object} data Response data
 * @param {object} [options] Extraction options
 * @param {string} [options.mainApi] Main API to use
 * @param {string} [options.chatCompletionSource] Chat completion source
 * @param {boolean} [options.returnInvalidJson=false] Whether to return the raw JSON string even if it fails to parse
 * @returns {string} Extracted JSON string from the response data
 */
export function extractJsonFromData(data: any, { mainApi = null, chatCompletionSource = null, returnInvalidJson = false }: Record<string, any> = {}) {
    return extractJsonFromDataCore(data, {
        mainApi: mainApi ?? main_api,
        chatCompletionSource: chatCompletionSource ?? oai_settings.chat_completion_source,
        returnInvalidJson,
        removeReasoning: removeReasoningFromString,
    });
}
