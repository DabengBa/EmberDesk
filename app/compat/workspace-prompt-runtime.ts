export { parseMesExamples } from '../lib/workspace-runtime-helpers';
export * from '../lib/macros/substitute.js';
export * from '../lib/generation/character-card.js';
export * from '../lib/generation/prompt-injections.js';
export * from '../lib/generation/markdown.js';
export * from '../lib/generation/response-data.js';
import { createPromptTokenUtilities } from '../lib/generation/prompt-budget.js';
import { main_api } from './workspace-settings';
// @ts-expect-error The native provider exposes live bindings at this URL.
import { amount_gen, getOpenAIPresetService, max_context, oai_settings } from '/scripts/openai.js';

export { getOpenAIPresetService };

export const { getMaxContextTokens, getMaxResponseTokens, getMaxPromptTokens } = createPromptTokenUtilities(() => ({
    context: main_api === 'openai' ? oai_settings.openai_max_context : max_context,
    response: main_api === 'openai' ? oai_settings.openai_max_tokens : amount_gen,
}));
