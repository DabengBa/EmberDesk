import { localforage } from '../lib.js';
import { main_api } from './openai.js';

export { BYTES_PER_TOKEN as CHARACTERS_PER_TOKEN_RATIO };

export const BYTES_PER_TOKEN = 3.35;

export const tokenizers = {
    NONE: 0,
    GPT2: 1,
    OPENAI: 2,
    LLAMA: 3,
    MISTRAL: 7,
    YI: 8,
    CLAUDE: 11,
    LLAMA3: 12,
    GEMMA: 13,
    JAMBA: 14,
    QWEN2: 15,
    COMMAND_R: 16,
    NEMO: 17,
    DEEPSEEK: 18,
    COMMAND_A: 19,
    BEST_MATCH: 99,
};

// A list of local tokenizers that support encoding and decoding token ids.
export const ENCODE_TOKENIZERS = [
    tokenizers.LLAMA,
    tokenizers.MISTRAL,
    tokenizers.YI,
    tokenizers.LLAMA3,
    tokenizers.GEMMA,
    tokenizers.JAMBA,
    tokenizers.QWEN2,
    tokenizers.COMMAND_R,
    tokenizers.COMMAND_A,
    tokenizers.NEMO,
    tokenizers.DEEPSEEK,
];

export const TOKENIZER_URLS = {
    [tokenizers.GPT2]: {
        encode: '/api/tokenizers/gpt2/encode',
        decode: '/api/tokenizers/gpt2/decode',
        count: '/api/tokenizers/gpt2/encode',
    },
    [tokenizers.OPENAI]: {
        encode: '/api/tokenizers/openai/encode',
        decode: '/api/tokenizers/openai/decode',
        count: '/api/tokenizers/openai/encode',
    },
    [tokenizers.LLAMA]: {
        encode: '/api/tokenizers/llama/encode',
        decode: '/api/tokenizers/llama/decode',
        count: '/api/tokenizers/llama/encode',
    },
    [tokenizers.MISTRAL]: {
        encode: '/api/tokenizers/mistral/encode',
        decode: '/api/tokenizers/mistral/decode',
        count: '/api/tokenizers/mistral/encode',
    },
    [tokenizers.YI]: {
        encode: '/api/tokenizers/yi/encode',
        decode: '/api/tokenizers/yi/decode',
        count: '/api/tokenizers/yi/encode',
    },
    [tokenizers.CLAUDE]: {
        encode: '/api/tokenizers/claude/encode',
        decode: '/api/tokenizers/claude/decode',
        count: '/api/tokenizers/claude/encode',
    },
    [tokenizers.LLAMA3]: {
        encode: '/api/tokenizers/llama3/encode',
        decode: '/api/tokenizers/llama3/decode',
        count: '/api/tokenizers/llama3/encode',
    },
    [tokenizers.GEMMA]: {
        encode: '/api/tokenizers/gemma/encode',
        decode: '/api/tokenizers/gemma/decode',
        count: '/api/tokenizers/gemma/encode',
    },
    [tokenizers.JAMBA]: {
        encode: '/api/tokenizers/jamba/encode',
        decode: '/api/tokenizers/jamba/decode',
        count: '/api/tokenizers/jamba/encode',
    },
    [tokenizers.QWEN2]: {
        encode: '/api/tokenizers/qwen2/encode',
        decode: '/api/tokenizers/qwen2/decode',
        count: '/api/tokenizers/qwen2/encode',
    },
    [tokenizers.COMMAND_R]: {
        encode: '/api/tokenizers/command-r/encode',
        decode: '/api/tokenizers/command-r/decode',
        count: '/api/tokenizers/command-r/encode',
    },
    [tokenizers.COMMAND_A]: {
        encode: '/api/tokenizers/command-a/encode',
        decode: '/api/tokenizers/command-a/decode',
        count: '/api/tokenizers/command-a/encode',
    },
    [tokenizers.NEMO]: {
        encode: '/api/tokenizers/nemo/encode',
        decode: '/api/tokenizers/nemo/decode',
        count: '/api/tokenizers/nemo/encode',
    },
    [tokenizers.DEEPSEEK]: {
        encode: '/api/tokenizers/deepseek/encode',
        decode: '/api/tokenizers/deepseek/decode',
        count: '/api/tokenizers/deepseek/encode',
    },
};

const textEncoder = new TextEncoder();
const objectStore = localforage.createInstance({ name: 'SillyTavern_ChatCompletions' });

export let tokenCache = {};

/**
 * Guesstimates the token count for a string.
 * @param {string} str String to tokenize.
 * @returns {number} Token count.
 */
export function guesstimate(str) {
    const byteLength = textEncoder.encode(str).length;
    return Math.ceil(byteLength / BYTES_PER_TOKEN);
}
export async function loadTokenCache() {
    try {
        console.debug('Chat Completions: loading token cache');
        tokenCache = await objectStore.getItem('tokenCache') || {};
    } catch (e) {
        console.log('Chat Completions: unable to load token cache, using default value', e);
        tokenCache = {};
    }
}

export async function saveTokenCache() {
    try {
        console.debug('Chat Completions: saving token cache');
        await objectStore.setItem('tokenCache', tokenCache);
    } catch (e) {
        console.warn('Chat Completions: unable to save token cache', e);
    }
}


/**
 * @typedef {object} Tokenizer
 * @property {number} tokenizerId - The id of the tokenizer option
 * @property {string} tokenizerKey - Internal name/key of the tokenizer
 * @property {string} tokenizerName - Human-readable detailed name of the tokenizer (as displayed in the UI)
 */

/**
 * Gets all tokenizers available to the user.
 * @returns {Tokenizer[]} Tokenizer info.
 */
/**
 * Static tokenizer option list used for friendly-name lookups. Manual
 * tokenizer selection was retired; the runtime always uses BEST_MATCH.
 */
const TOKENIZER_OPTIONS = [
    { tokenizerId: tokenizers.BEST_MATCH, tokenizerName: 'Best match (recommended)' },
    { tokenizerId: tokenizers.NONE, tokenizerName: 'None / Estimated' },
    { tokenizerId: tokenizers.GPT2, tokenizerName: 'GPT-2' },
    { tokenizerId: tokenizers.LLAMA, tokenizerName: 'Llama 1/2' },
    { tokenizerId: tokenizers.LLAMA3, tokenizerName: 'Llama 3' },
    { tokenizerId: tokenizers.GEMMA, tokenizerName: 'Gemma / Gemini' },
    { tokenizerId: tokenizers.JAMBA, tokenizerName: 'Jamba' },
    { tokenizerId: tokenizers.QWEN2, tokenizerName: 'Qwen2' },
    { tokenizerId: tokenizers.COMMAND_R, tokenizerName: 'Command-R' },
    { tokenizerId: tokenizers.COMMAND_A, tokenizerName: 'Command-A' },
    { tokenizerId: tokenizers.MISTRAL, tokenizerName: 'Mistral V1' },
    { tokenizerId: tokenizers.NEMO, tokenizerName: 'Mistral Nemo' },
    { tokenizerId: tokenizers.YI, tokenizerName: 'Yi' },
    { tokenizerId: tokenizers.CLAUDE, tokenizerName: 'Claude 1/2' },
    { tokenizerId: tokenizers.DEEPSEEK, tokenizerName: 'DeepSeek V3' },
];

/**
 * Gets the friendly name of the current tokenizer.
 * @param {string} forApi API to get the tokenizer for. Defaults to the main API.
 * @returns {Tokenizer} Tokenizer info
 */
export function getFriendlyTokenizerName(forApi) {
    if (!forApi) {
        forApi = main_api;
    }

    let tokenizerId = tokenizers.BEST_MATCH;
    let tokenizerName = TOKENIZER_OPTIONS.find(option => option.tokenizerId === tokenizerId)?.tokenizerName ?? '';

    if (forApi !== 'openai' && tokenizerId === tokenizers.BEST_MATCH) {
        tokenizerId = tokenizers.NONE;
        tokenizerName = TOKENIZER_OPTIONS.find(option => option.tokenizerId === tokenizerId)?.tokenizerName ?? '';
    }

    tokenizerName = forApi == 'openai'
        ? getTokenizerModel()
        : tokenizerName;

    tokenizerId = forApi == 'openai'
        ? tokenizers.OPENAI
        : tokenizerId;

    const tokenizerKey = Object.entries(tokenizers).find(([_, value]) => value === tokenizerId)?.[0]?.toLocaleLowerCase() ?? 'none';

    return { tokenizerName, tokenizerKey, tokenizerId };
}


import { getTokenizerModel } from './tokenizers-core.js';

// Token counting API lives in the dedicated core module; re-exported to keep the public surface.
export {
    getTokenCountAsync, getTokenCount, getTokenizerModel,
    countTokensOpenAI, countTokensOpenAIAsync, getTextTokens,
    decodeTextTokens, initTokenizers,
} from './tokenizers-core.js';
