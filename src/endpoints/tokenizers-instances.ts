import { SentencePieceTokenizer, WebTokenizer, REMOTE_TOKENIZER_BASE_URL, REMOTE_EXTRA_TOKENIZER_BASE_URL } from './tokenizers-loader.ts';

export const spp_llama = new SentencePieceTokenizer('src/tokenizers/llama.model');
export const spp_mistral = new SentencePieceTokenizer(`${REMOTE_TOKENIZER_BASE_URL}/mistral.model`);
export const spp_yi = new SentencePieceTokenizer(`${REMOTE_TOKENIZER_BASE_URL}/yi.model`);
export const spp_gemma = new SentencePieceTokenizer(`${REMOTE_TOKENIZER_BASE_URL}/gemma.model`);
export const spp_jamba = new SentencePieceTokenizer(`${REMOTE_TOKENIZER_BASE_URL}/jamba.model`);
export const claude_tokenizer = new WebTokenizer('src/tokenizers/claude.json');
export const llama3_tokenizer = new WebTokenizer(`${REMOTE_TOKENIZER_BASE_URL}/llama3.json`);
export const commandRTokenizer = new WebTokenizer(`${REMOTE_EXTRA_TOKENIZER_BASE_URL}/command-r.json.gz`, `${REMOTE_TOKENIZER_BASE_URL}/llama3.json`);
export const commandATokenizer = new WebTokenizer(`${REMOTE_EXTRA_TOKENIZER_BASE_URL}/command-a.json.gz`, `${REMOTE_TOKENIZER_BASE_URL}/llama3.json`);
export const qwen2Tokenizer = new WebTokenizer(`${REMOTE_EXTRA_TOKENIZER_BASE_URL}/qwen2.json.gz`, `${REMOTE_TOKENIZER_BASE_URL}/llama3.json`);
export const nemoTokenizer = new WebTokenizer(`${REMOTE_EXTRA_TOKENIZER_BASE_URL}/nemo.json.gz`, `${REMOTE_TOKENIZER_BASE_URL}/llama3.json`);
export const deepseekTokenizer = new WebTokenizer(`${REMOTE_EXTRA_TOKENIZER_BASE_URL}/deepseek.json.gz`, `${REMOTE_TOKENIZER_BASE_URL}/llama3.json`);

export const sentencepieceTokenizers = [
    'llama',
    'mistral',
    'yi',
    'gemma',
    'jamba',
];

export const webTokenizers = [
    'claude',
    'llama3',
    'command-r',
    'command-a',
    'qwen2',
    'nemo',
    'deepseek',
];

/**
 * Gets the Sentencepiece tokenizer by the model name.
 * @param {string} model Sentencepiece model name
 * @returns {SentencePieceTokenizer|null} Sentencepiece tokenizer
 */
export function getSentencepiceTokenizer(model: string) {
    if (model.includes('llama')) {
        return spp_llama;
    }

    if (model.includes('mistral')) {
        return spp_mistral;
    }

    if (model.includes('yi')) {
        return spp_yi;
    }

    if (model.includes('gemma')) {
        return spp_gemma;
    }

    if (model.includes('jamba')) {
        return spp_jamba;
    }

    return null;
}

/**
 * Gets the Web tokenizer by the model name.
 * @param {string} model Web tokenizer model name
 * @returns {WebTokenizer|null} Web tokenizer
 */
export function getWebTokenizer(model: string) {
    if (model.includes('llama3')) {
        return llama3_tokenizer;
    }

    if (model.includes('claude')) {
        return claude_tokenizer;
    }

    if (model.includes('command-r')) {
        return commandRTokenizer;
    }

    if (model.includes('command-a')) {
        return commandATokenizer;
    }

    if (model.includes('qwen2')) {
        return qwen2Tokenizer;
    }

    if (model.includes('nemo')) {
        return nemoTokenizer;
    }

    if (model.includes('deepseek')) {
        return deepseekTokenizer;
    }

    return null;
}
