import { characters, this_chid } from '/react/login/workspace/characters.js';
import { main_api, oai_settings } from './openai.js';
import { TOKEN_PADDING } from './constants.js';
import { getRequestHeaders } from './request-context.js';
import { getStringHash } from './utils.js';
import { tokenizers, TOKENIZER_URLS, guesstimate, loadTokenCache, tokenCache } from './tokenizers.js';

/**
 * Calls the underlying tokenizer model to the token count for a string.
 * @param {number} type Tokenizer type.
 * @param {string} str String to tokenize.
 * @returns {Promise<number>} Token count.
 */
async function callTokenizerAsync(type, str) {
    if (type === tokenizers.NONE) return guesstimate(str);
    const endpointUrl = TOKENIZER_URLS[type]?.count;
    if (!endpointUrl) {
        console.warn('Unknown tokenizer type', type);
        return apiFailureTokenCount(str);
    }
    return await countTokensFromServer(endpointUrl, str);
}

/**
 * Gets the token count for a string using the current model tokenizer.
 * @param {string} str String to tokenize
 * @param {number | undefined} padding Optional padding tokens. Defaults to 0.
 * @returns {Promise<number>} Token count.
 */
export async function getTokenCountAsync(str, padding = undefined) {
    if (typeof str !== 'string' || !str?.length) {
        return 0;
    }

    let tokenizerType = tokenizers.BEST_MATCH;

    if (main_api === 'openai') {
        if (padding === TOKEN_PADDING) {
            // For main "shadow" prompt building
            tokenizerType = tokenizers.NONE;
        } else {
            // For extensions and WI
            return counterWrapperOpenAIAsync(str);
        }
    }

    if (tokenizerType === tokenizers.BEST_MATCH) {
        tokenizerType = tokenizers.NONE;
    }

    if (padding === undefined) {
        padding = 0;
    }

    const cacheObject = getTokenCacheObject();
    const hash = getStringHash(str);
    const cacheKey = `${tokenizerType}-${hash}+${padding}`;

    if (typeof cacheObject[cacheKey] === 'number') {
        return cacheObject[cacheKey];
    }

    const result = (await callTokenizerAsync(tokenizerType, str)) + padding;

    if (isNaN(result)) {
        console.warn('Token count calculation returned NaN');
        return 0;
    }

    cacheObject[cacheKey] = result;
    return result;
}

/**
 * Gets the token count for a string using the current model tokenizer.
 * @param {string} str String to tokenize
 * @param {number | undefined} padding Optional padding tokens. Defaults to 0.
 * @returns {Promise<number>} Token count.
 * @deprecated Use getTokenCountAsync instead.
 */
export async function getTokenCount(str, padding = undefined) {
    if (typeof str !== 'string' || !str?.length) {
        return 0;
    }

    let tokenizerType = tokenizers.BEST_MATCH;

    if (main_api === 'openai') {
        if (padding === TOKEN_PADDING) {
            // For main "shadow" prompt building
            tokenizerType = tokenizers.NONE;
        } else {
            // For extensions and WI
            return counterWrapperOpenAI(str);
        }
    }

    if (tokenizerType === tokenizers.BEST_MATCH) {
        tokenizerType = tokenizers.NONE;
    }

    if (padding === undefined) {
        padding = 0;
    }

    const cacheObject = getTokenCacheObject();
    const hash = getStringHash(str);
    const cacheKey = `${tokenizerType}-${hash}+${padding}`;

    if (typeof cacheObject[cacheKey] === 'number') {
        return cacheObject[cacheKey];
    }

    const result = (await callTokenizerAsync(tokenizerType, str)) + padding;

    if (isNaN(result)) {
        console.warn('Token count calculation returned NaN');
        return 0;
    }

    cacheObject[cacheKey] = result;
    return result;
}

/**
 * Gets the token count for a string using the OpenAI tokenizer.
 * @param {string} text Text to tokenize.
 * @returns {Promise<number>} Token count.
 * @deprecated Use counterWrapperOpenAIAsync instead.
 */
function counterWrapperOpenAI(text) {
    const message = { role: 'system', content: text };
    return countTokensOpenAI(message, true);
}

/**
 * Gets the token count for a string using the OpenAI tokenizer.
 * @param {string} text Text to tokenize.
 * @returns {Promise<number>} Token count.
 */
function counterWrapperOpenAIAsync(text) {
    const message = { role: 'system', content: text };
    return countTokensOpenAIAsync(message, true);
}

export function getTokenizerModel() {
    return oai_settings.openai_model || 'gpt-3.5-turbo';
}

/**
 * @param {any[] | Object} messages
 * @deprecated Use countTokensOpenAIAsync instead.
 */
export async function countTokensOpenAI(messages, full = false) {
    const model = getTokenizerModel();
    const tokenizerEndpoint = `/api/tokenizers/openai/count?model=${model}`;
    const cacheObject = getTokenCacheObject();

    if (!Array.isArray(messages)) {
        messages = [messages];
    }

    let token_count = -1;

    for (const message of messages) {
        if (model === 'claude') {
            full = true;
        }

        const hash = getStringHash(JSON.stringify(message));
        const cacheKey = `${model}-${hash}`;
        const cachedCount = cacheObject[cacheKey];

        if (typeof cachedCount === 'number') {
            token_count += cachedCount;
        } else {
            try {
                const response = await fetch(tokenizerEndpoint, {
                    method: 'POST', headers: getRequestHeaders(), body: JSON.stringify([message]),
                });
                if (!response.ok) continue;
                const data = await response.json();
                token_count += Number(data.token_count);
                cacheObject[cacheKey] = Number(data.token_count);
            } catch {
                // The legacy synchronous entry skipped failed messages.
            }
        }
    }

    if (!full) token_count -= 2;

    return token_count;
}

/**
 * Returns the token count for a message using the OpenAI tokenizer.
 * @param {object[]|object} messages
 * @param {boolean} full
 * @returns {Promise<number>} Token count.
 */
export async function countTokensOpenAIAsync(messages, full = false) {
    const model = getTokenizerModel();
    const tokenizerEndpoint = `/api/tokenizers/openai/count?model=${model}`;
    const cacheObject = getTokenCacheObject();

    if (!Array.isArray(messages)) {
        messages = [messages];
    }

    let token_count = -1;

    for (const message of messages) {
        if (model === 'claude') {
            full = true;
        }

        const hash = getStringHash(JSON.stringify(message));
        const cacheKey = `${model}-${hash}`;
        const cachedCount = cacheObject[cacheKey];

        if (typeof cachedCount === 'number') {
            token_count += cachedCount;
        } else {
            const response = await fetch(tokenizerEndpoint, {
                method: 'POST',
                headers: getRequestHeaders(),
                body: JSON.stringify([message]),
            });
            if (!response.ok) throw new Error(`Got response status ${response.status}`);
            const data = await response.json();

            token_count += Number(data.token_count);
            cacheObject[cacheKey] = Number(data.token_count);
        }
    }

    if (!full) token_count -= 2;

    return token_count;
}

/**
 * Gets the token cache object for the current chat.
 * @returns {Object} Token cache object for the current chat.
 */
function getTokenCacheObject() {
    let chatId = 'undefined';

    try {
        if (this_chid !== undefined) {
            chatId = characters[this_chid].chat;
        }
    } catch {
        console.log('No character selected. Using default cache item');
    }

    if (typeof tokenCache[chatId] !== 'object') {
        tokenCache[chatId] = {};
    }

    return tokenCache[String(chatId)];
}

/**
 * Count tokens using the server API.
 * @param {string} endpoint API endpoint.
 * @param {string} str String to tokenize.
 * @returns {Promise<number>} Token count.
 */
async function countTokensFromServer(endpoint, str) {
    try {
        const response = await fetch(endpoint, {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ text: str }),
        });
        if (!response.ok) return 0;
        const data = await response.json();
        return typeof data.count === 'number' ? data.count : apiFailureTokenCount(str);
    } catch {
        return 0;
    }
}

/**
 * Calls the underlying tokenizer model to encode a string to tokens.
 * @param {string} endpoint API endpoint.
 * @param {string} str String to tokenize.
 * @returns {Promise<number[]>} Array of token ids.
 */
async function getTextTokensFromServer(endpoint, str) {
    try {
        const response = await fetch(endpoint, {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ text: str }),
        });
        if (!response.ok) return [];
        const data = await response.json();
        const ids = data.ids;
        if (Array.isArray(data.chunks)) {
            Object.defineProperty(ids, 'chunks', { value: data.chunks });
        }
        return ids;
    } catch {
        return [];
    }
}

/**
 * Encodes a string to tokens using the server API.
 * @param {number} tokenizerType Tokenizer type.
 * @param {string} str String to tokenize.
 * @returns {Promise<number[]>} Array of token ids.
 */
export async function getTextTokens(tokenizerType, str) {
    switch (tokenizerType) {
        default: {
            const tokenizerEndpoints = TOKENIZER_URLS[tokenizerType];
            if (!tokenizerEndpoints) {
                apiFailureTokenCount(str);
                console.warn('Unknown tokenizer type', tokenizerType);
                return [];
            }
            let endpointUrl = tokenizerEndpoints.encode;
            if (!endpointUrl) {
                apiFailureTokenCount(str);
                console.warn('This tokenizer type does not support encoding', tokenizerType);
                return [];
            }
            if (tokenizerType === tokenizers.OPENAI) {
                endpointUrl += `?model=${getTokenizerModel()}`;
            }
            return getTextTokensFromServer(endpointUrl, str);
        }
    }
}

/**
 * Decodes token ids to text using the server API.
 * @param {number} tokenizerType Tokenizer type.
 * @param {number[]} ids Array of token ids
 * @returns {Promise<{ text: string, chunks?: string[] }>} Decoded token text as a single string and individual chunks (if available).
 */
export async function decodeTextTokens(tokenizerType, ids) {
    const tokenizerEndpoints = TOKENIZER_URLS[tokenizerType];
    if (!tokenizerEndpoints) {
        console.warn('Unknown tokenizer type', tokenizerType);
        return { text: '', chunks: [] };
    }
    let endpointUrl = tokenizerEndpoints.decode;
    if (!endpointUrl) {
        console.warn('This tokenizer type does not support decoding', tokenizerType);
        return { text: '', chunks: [] };
    }
    if (tokenizerType === tokenizers.OPENAI) {
        endpointUrl += `?model=${getTokenizerModel()}`;
    }
    return decodeTextTokensFromServer(endpointUrl, ids);
}

function apiFailureTokenCount(str) {
    console.error('Error counting tokens');
    return guesstimate(str);
}

/**
 * Calls the server API to decode token ids to text.
 * @param {string} endpoint API endpoint.
 * @param {number[]} ids Array of token ids.
 * @returns {Promise<{ text: string, chunks?: string[] }>} Decoded token text.
 */
async function decodeTextTokensFromServer(endpoint, ids) {
    try {
        const response = await fetch(endpoint, {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ ids }),
        });
        if (!response.ok) return { text: '', chunks: [] };
        const data = await response.json();
        return { text: data.text, chunks: data.chunks };
    } catch {
        return { text: '', chunks: [] };
    }
}

export async function initTokenizers() {
    await loadTokenCache();
}
