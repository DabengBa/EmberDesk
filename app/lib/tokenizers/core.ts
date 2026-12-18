import { getCharactersOwner } from '../../stores/characters-store';
import { getWorkspaceSettingsOwner } from '../../stores/workspace-settings-store';
import { TOKEN_PADDING } from '../constants';
import { getRequestHeaders } from '../request-context';
import { getStringHash } from '../utils/primitives';
import { tokenizers, TOKENIZER_URLS, guesstimate, loadTokenCache, tokenCache } from './constants';

type TokenizerModelProvider = () => string | undefined;

let tokenizerModelProvider: TokenizerModelProvider | null = null;
let warnedMissingProvider = false;

export function setTokenizerModelProvider(provider: TokenizerModelProvider | null): void {
    tokenizerModelProvider = provider;
    if (provider) {
        warnedMissingProvider = false;
    }
}

async function callTokenizerAsync(type: number, str: string): Promise<number> {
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
 */
export async function getTokenCountAsync(str: string, padding: number | undefined = undefined): Promise<number> {
    if (typeof str !== 'string' || !str?.length) {
        return 0;
    }

    let tokenizerType: number = tokenizers.BEST_MATCH;

    if (getWorkspaceSettingsOwner().getMainApi() === 'openai') {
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

    const resolvedPadding = padding === undefined ? 0 : padding;

    const cacheObject = getTokenCacheObject();
    const hash = getStringHash(str);
    const cacheKey = `${tokenizerType}-${hash}+${resolvedPadding}`;

    if (typeof cacheObject[cacheKey] === 'number') {
        return cacheObject[cacheKey];
    }

    const result = (await callTokenizerAsync(tokenizerType, str)) + resolvedPadding;

    if (isNaN(result)) {
        console.warn('Token count calculation returned NaN');
        return 0;
    }

    cacheObject[cacheKey] = result;
    return result;
}

/**
 * Gets the token count for a string using the current model tokenizer.
 * @deprecated Use getTokenCountAsync instead.
 */
export async function getTokenCount(str: string, padding: number | undefined = undefined): Promise<number> {
    if (typeof str !== 'string' || !str?.length) {
        return 0;
    }

    let tokenizerType: number = tokenizers.BEST_MATCH;

    if (getWorkspaceSettingsOwner().getMainApi() === 'openai') {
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

    const resolvedPadding = padding === undefined ? 0 : padding;

    const cacheObject = getTokenCacheObject();
    const hash = getStringHash(str);
    const cacheKey = `${tokenizerType}-${hash}+${resolvedPadding}`;

    if (typeof cacheObject[cacheKey] === 'number') {
        return cacheObject[cacheKey];
    }

    const result = (await callTokenizerAsync(tokenizerType, str)) + resolvedPadding;

    if (isNaN(result)) {
        console.warn('Token count calculation returned NaN');
        return 0;
    }

    cacheObject[cacheKey] = result;
    return result;
}

function counterWrapperOpenAI(text: string): Promise<number> {
    const message = { role: 'system', content: text };
    return countTokensOpenAI(message, true);
}

function counterWrapperOpenAIAsync(text: string): Promise<number> {
    const message = { role: 'system', content: text };
    return countTokensOpenAIAsync(message, true);
}

export function getTokenizerModel(): string {
    if (!tokenizerModelProvider) {
        if (!warnedMissingProvider) {
            warnedMissingProvider = true;
            console.warn('Tokenizer model provider is not registered yet; falling back to gpt-3.5-turbo.');
        }
        return 'gpt-3.5-turbo';
    }
    return tokenizerModelProvider() || 'gpt-3.5-turbo';
}

/**
 * @deprecated Use countTokensOpenAIAsync instead.
 */
export async function countTokensOpenAI(messages: any[] | Record<string, any>, full = false): Promise<number> {
    const model = getTokenizerModel();
    const tokenizerEndpoint = `/api/tokenizers/openai/count?model=${model}`;
    const cacheObject = getTokenCacheObject();

    const list = Array.isArray(messages) ? messages : [messages];
    let token_count = -1;

    for (const message of list) {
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
 */
export async function countTokensOpenAIAsync(messages: any[] | Record<string, any>, full = false): Promise<number> {
    const model = getTokenizerModel();
    const tokenizerEndpoint = `/api/tokenizers/openai/count?model=${model}`;
    const cacheObject = getTokenCacheObject();

    const list = Array.isArray(messages) ? messages : [messages];
    let token_count = -1;

    for (const message of list) {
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

function getTokenCacheObject(): Record<string, number> {
    let chatId = 'undefined';

    try {
        const charactersOwner = getCharactersOwner();
        const thisChid = charactersOwner.getCharacterId();
        const characters = charactersOwner.getCharacters();
        const numericChid = (thisChid !== undefined && thisChid !== null && thisChid !== '') ? Number(thisChid) : Number.NaN;
        if (Number.isInteger(numericChid)) {
            chatId = (characters[numericChid] as { chat?: string } | undefined)?.chat ?? 'undefined';
        }
    } catch {
        console.log('No character selected. Using default cache item');
    }

    if (typeof tokenCache[chatId] !== 'object') {
        tokenCache[chatId] = {};
    }

    return tokenCache[String(chatId)];
}

async function countTokensFromServer(endpoint: string, str: string): Promise<number> {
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

async function getTextTokensFromServer(endpoint: string, str: string): Promise<number[] & { chunks?: string[] }> {
    try {
        const response = await fetch(endpoint, {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ text: str }),
        });
        if (!response.ok) return [];
        const data = await response.json();
        const ids = data.ids as number[] & { chunks?: string[] };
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
 */
export async function getTextTokens(tokenizerType: number, str: string): Promise<number[] & { chunks?: string[] }> {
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

/**
 * Decodes token ids to text using the server API.
 */
export async function decodeTextTokens(
    tokenizerType: number,
    ids: number[],
): Promise<{ text: string; chunks?: string[] }> {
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

function apiFailureTokenCount(str: string): number {
    console.error('Error counting tokens');
    return guesstimate(str);
}

async function decodeTextTokensFromServer(
    endpoint: string,
    ids: number[],
): Promise<{ text: string; chunks?: string[] }> {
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

export async function initTokenizers(): Promise<void> {
    await loadTokenCache();
}
