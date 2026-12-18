import { getWorkspaceSettingsOwner } from '../../stores/workspace-settings-store';
import { tokenizers } from './constants';
import { getTokenizerModel } from './core';

export {
    tokenizers,
    TOKENIZER_URLS,
    guesstimate,
    tokenCache,
    loadTokenCache,
    saveTokenCache,
} from './constants';
export type { TokenizerEndpointSet } from './constants';

export interface TokenizerInfo {
    tokenizerId: number;
    tokenizerKey: string;
    tokenizerName: string;
}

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
 */
export function getFriendlyTokenizerName(forApi?: string): TokenizerInfo {
    const resolvedApi = forApi || getWorkspaceSettingsOwner().getMainApi();

    let tokenizerId: number = tokenizers.BEST_MATCH;
    let tokenizerName = TOKENIZER_OPTIONS.find(option => option.tokenizerId === tokenizerId)?.tokenizerName ?? '';

    if (resolvedApi !== 'openai' && tokenizerId === tokenizers.BEST_MATCH) {
        tokenizerId = tokenizers.NONE;
        tokenizerName = TOKENIZER_OPTIONS.find(option => option.tokenizerId === tokenizerId)?.tokenizerName ?? '';
    }

    tokenizerName = resolvedApi == 'openai'
        ? getTokenizerModel()
        : tokenizerName;

    tokenizerId = resolvedApi == 'openai'
        ? tokenizers.OPENAI
        : tokenizerId;

    const tokenizerKey = Object.entries(tokenizers).find(([, value]) => value === tokenizerId)?.[0]?.toLocaleLowerCase() ?? 'none';

    return { tokenizerName, tokenizerKey, tokenizerId };
}

export {
    getTokenCountAsync,
    getTokenCount,
    getTokenizerModel,
    setTokenizerModelProvider,
    countTokensOpenAI,
    countTokensOpenAIAsync,
    getTextTokens,
    decodeTextTokens,
    initTokenizers,
} from './core';
