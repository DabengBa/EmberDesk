import { chatCompletionDefaultPrompts, promptManagerDefaultPromptOrders } from '../presets/PromptManager.ts';
import { showLocalDialog } from '../ui-ports.ts';
import { createPresetDialogs } from '../presets/preset-dialogs.ts';
import { setTokenizerModelProvider } from '../../tokenizers/index.ts';
import { t } from '../../i18n/runtime.ts';

// Installed by the workspace composition root before any domain initialization.
// State properties must be getters: the shell can replace them after startup.
export let openAIContext: any;

// Provider settings are live bindings consumed by the workspace and extensions.
export let amount_gen = 80;

export let max_context = 2048;

export function setAmountGen(value: any) { amount_gen = value; }

export function setMaxContext(value: any) { max_context = value; }

export function installOpenAIContext(context: any) {
    openAIContext = context;
}

export function saveSettingsDebounced() {
    return openAIContext.saveSettingsDebounced();
}

export const presetDialogs = createPresetDialogs({ showLocalDialog: (...args: any[]) => (showLocalDialog as any)(...args), t });

const default_wi_format = '{0}';

const default_description_format = '{0}';

const default_new_chat_prompt = '[Start a new Chat]';

const max_64k = 65535;

export const openai_max_stop_strings = 4;

export const chat_completion_sources = {
    OPENAI: 'openai',
};

export const character_names_behavior = {
    NONE: -1,
    DEFAULT: 0,
    COMPLETION: 1,
    CONTENT: 2,
};

export const reasoning_effort_types = {
    auto: 'auto',
    low: 'low',
    medium: 'medium',
    high: 'high',
    min: 'min',
    max: 'max',
};

export function normalizeReasoningEffort(value: any) {
    switch (value) {
        case reasoning_effort_types.auto:
        case reasoning_effort_types.low:
        case reasoning_effort_types.medium:
        case reasoning_effort_types.high:
            return value;
        case reasoning_effort_types.min:
        case reasoning_effort_types.max:
        default:
            return reasoning_effort_types.high;
    }
}

export const verbosity_levels = {
    auto: 'auto',
    low: 'low',
    medium: 'medium',
    high: 'high',
};

export const tool_reasoning_modes = {
    DISABLED: 'disabled',
    SINCE_LAST_USER: 'since_last_user',
    ACTIVE_CHAIN: 'active_chain',
};

// Providers that support interleaved reasoning forwarding in tool-call chains.
export const interleaved_reasoning_providers = [
    chat_completion_sources.OPENAI,
];

export const ZAI_ENDPOINT = {
    COMMON: 'common',
    CODING: 'coding',
};

export const SILICONFLOW_ENDPOINT = {
    GLOBAL: 'global',
    CN: 'cn',
};

export const MINIMAX_ENDPOINT = {
    GLOBAL: 'global',
    CN: 'cn',
};

export const sensitiveFields = [
    'custom_url',
];

/**
 * preset_name -> [selector, setting_name, is_checkbox, is_connection]
 * @type {Record<string, [string, string, boolean, boolean]>}
 */
export const settingsToUpdate: Record<string, [string, string, boolean, boolean]> = {
    // Provider-owned fields (source/model/url/fallback) are
    // edited by the React Settings surface; their selectors stay NULL so preset
    // save/load keeps working without the retired API Connections drawer DOM.
    chat_completion_source: ['#NULL_SELECTOR', 'chat_completion_source', false, true],
    temperature: ['#temp_openai', 'temp_openai', false, false],
    frequency_penalty: ['#freq_pen_openai', 'freq_pen_openai', false, false],
    presence_penalty: ['#pres_pen_openai', 'pres_pen_openai', false, false],
    top_p: ['#top_p_openai', 'top_p_openai', false, false],
    openai_model: ['#NULL_SELECTOR', 'openai_model', false, true],
    tool_reasoning_mode: ['#tool_reasoning_mode', 'tool_reasoning_mode', false, false],
    custom_url: ['#NULL_SELECTOR', 'custom_url', false, true],
    openai_max_context: ['#openai_max_context', 'openai_max_context', false, false],
    openai_max_tokens: ['#openai_max_tokens', 'openai_max_tokens', false, false],
    names_behavior: ['#names_behavior', 'names_behavior', false, false],
    send_if_empty: ['#send_if_empty_textarea', 'send_if_empty', false, false],
    new_chat_prompt: ['#newchat_prompt_textarea', 'new_chat_prompt', false, false],
    wi_format: ['#wi_format_textarea', 'wi_format', false, false],
    description_format: ['#description_format_textarea', 'description_format', false, false],
    stream_openai: ['#stream_toggle', 'stream_openai', true, false],
    prompts: ['', 'prompts', false, false],
    prompt_order: ['', 'prompt_order', false, false],
    squash_system_messages: ['#squash_system_messages', 'squash_system_messages', true, false],
    media_inlining: ['#openai_media_inlining', 'media_inlining', true, false],
    inline_image_quality: ['#openai_inline_image_quality', 'inline_image_quality', false, false],
    show_thoughts: ['#openai_show_thoughts', 'show_thoughts', true, false],
    reasoning_effort: ['#openai_reasoning_effort', 'reasoning_effort', false, false],
    verbosity: ['#openai_verbosity', 'verbosity', false, false],
    fallback_provider_model: ['#NULL_SELECTOR', 'fallback_provider_model', false, false],
    extensions: ['#NULL_SELECTOR', 'extensions', false, false],
    reply_pipeline: ['#NULL_SELECTOR', 'reply_pipeline', false, false],
    chat_memory_enabled: ['#NULL_SELECTOR', 'chat_memory_enabled', false, false],
    chat_memory_keep_turns: ['#NULL_SELECTOR', 'chat_memory_keep_turns', false, false],
    chat_memory_prompt: ['#NULL_SELECTOR', 'chat_memory_prompt', false, false],
    chat_memory_wrap: ['#NULL_SELECTOR', 'chat_memory_wrap', false, false],
    chat_memory_role: ['#NULL_SELECTOR', 'chat_memory_role', false, false],
    chat_memory_max_tokens: ['#NULL_SELECTOR', 'chat_memory_max_tokens', false, false],
};

export const default_settings = {
    preset_settings_openai: 'Default',
    temp_openai: 1.0,
    freq_pen_openai: 0,
    pres_pen_openai: 0,
    top_p_openai: 1.0,
    stream_openai: false,
    openai_max_context: max_64k,
    openai_max_tokens: 8000,
    ...chatCompletionDefaultPrompts,
    ...promptManagerDefaultPromptOrders,
    send_if_empty: '',
    new_chat_prompt: default_new_chat_prompt,
    wi_format: default_wi_format,
    description_format: default_description_format,
    openai_model: 'gpt-4-turbo',
    custom_model: '',
    custom_url: '',
    tool_reasoning_mode: tool_reasoning_modes.DISABLED,
    chat_completion_source: chat_completion_sources.OPENAI,
    squash_system_messages: false,
    media_inlining: true,
    inline_image_quality: 'auto',
    names_behavior: character_names_behavior.DEFAULT,
    show_thoughts: true,
    reasoning_effort: reasoning_effort_types.high,
    verbosity: verbosity_levels.auto,
    n: 1,
    fallback_provider_model: '',
    extensions: {},
    reply_pipeline: null,
    chat_memory_enabled: true,
    chat_memory_keep_turns: 5,
    chat_memory_prompt: '',
    chat_memory_wrap: '',
    chat_memory_role: 'system',
    chat_memory_max_tokens: 400,
};

export const oai_settings: Record<string, any> = structuredClone(default_settings);
setTokenizerModelProvider(() => oai_settings.openai_model);
