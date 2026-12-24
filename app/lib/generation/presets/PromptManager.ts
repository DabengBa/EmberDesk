'use strict';

import { eventSource, event_types } from '../../events.ts';
import { TokenHandler } from '../openai/openai-token-handler.ts';
import { uuidv4 } from '../../utils/index.ts';

/** Drop the retired built-in example marker without touching custom prompts. */
export function removeRetiredExamplePrompts(settings: any) {
    if (Array.isArray(settings.prompts)) {
        settings.prompts = settings.prompts.filter((prompt: any) => prompt?.identifier !== 'dialogueExamples');
    }
    for (const bucket of Array.isArray(settings.prompt_order) ? settings.prompt_order : []) {
        if (Array.isArray(bucket?.order)) {
            bucket.order = bucket.order.filter((entry: any) => entry?.identifier !== 'dialogueExamples');
        }
    }
}

/**
 * @enum {number}
 */
export const INJECTION_POSITION = {
    RELATIVE: 0,
    ABSOLUTE: 1,
};

/**
 * Register migrations for the prompt manager when settings are loaded or an Open AI preset is loaded.
 */
const registerPromptManagerMigration = () => {
    const migrate = (settings: any, savePreset = null, presetName = null) => {
        if ('Default' === presetName) return;

        // The target prompts are retired; legacy flat fields are dropped so
        // they don't keep round-tripping through settings.
        const legacyKeys = ['main_prompt', 'nsfw_prompt', 'jailbreak_prompt', 'personality_format', 'scenario_format', 'group_nudge_prompt', 'new_group_chat_prompt'];
        let touched = false;
        for (const key of legacyKeys) {
            if (key in settings) {
                delete settings[key];
                touched = true;
            }
        }

        if (touched && savePreset && presetName) (savePreset as any)(presetName, settings, false);
    };

    eventSource.on(event_types.SETTINGS_LOADED_BEFORE, settings => migrate(settings));
    eventSource.on(event_types.OAI_PRESET_CHANGED_BEFORE, event => migrate(event.preset, event.savePreset, event.presetName));
};

/** Install the typed domain before manager initialization; defaults remain synchronous. */
let promptDomain: any = null;

/**
 * @param {Function} createDomain Typed domain factory.
 * @param {Function} substituteParams Synchronous substitution from the existing owner.
 */
export function installPromptManagerDomain(createDomain: any, substituteParams: any) {
    if (promptDomain) return;
    promptDomain = createDomain({
        defaults: chatCompletionDefaultPrompts,
        defaultOrder: promptManagerDefaultPromptOrder,
        removeRetiredExamples: removeRetiredExamplePrompts,
        subscribe: (event: any, listener: any) => eventSource.on(event, listener),
        eventTypes: event_types,
        substitute: (text: any, options: any) => substituteParams(text, options),
        uuid: uuidv4,
        createTokenHandler: () => new TokenHandler(() => { throw new Error('Token handler not set'); }),
    });
    registerPromptManagerMigration();
}

function requirePromptDomain() {
    if (!promptDomain) throw new Error('Prompt manager domain must be installed before use');
    return promptDomain;
}

class Prompt {
    [key: string]: any;
    constructor(...args: any[]) { return new (requirePromptDomain().Prompt)(...args); }
    static [Symbol.hasInstance](value: any) { return Boolean(promptDomain && value instanceof promptDomain.Prompt); }
}

export class PromptCollection {
    [key: string]: any;
    constructor(...args: any[]) { return new (requirePromptDomain().PromptCollection)(...args); }
    static [Symbol.hasInstance](value: any) { return Boolean(promptDomain && value instanceof promptDomain.PromptCollection); }
}

class PromptManager {
    [key: string]: any;
    constructor(...args: any[]) { return new (requirePromptDomain().PromptManager)(...args); }
    static [Symbol.hasInstance](value: any) { return Boolean(promptDomain && value instanceof promptDomain.PromptManager); }
}

const chatCompletionDefaultPrompts = {
    'prompts': [
        {
            'identifier': 'chatHistory',
            'name': 'Chat History',
            'system_prompt': true,
            'marker': true,
        },
        {
            'identifier': 'worldInfo',
            'name': 'World Info',
            'system_prompt': true,
            'marker': true,
        },
        {
            'identifier': 'charDescription',
            'name': 'Char Description',
            'system_prompt': true,
            'marker': true,
        },
    ],
};

const promptManagerDefaultPromptOrders = {
    'prompt_order': [],
};

const promptManagerDefaultPromptOrder = [
    {
        'identifier': 'worldInfo',
        'enabled': true,
    },
    {
        'identifier': 'charDescription',
        'enabled': true,
    },
    {
        'identifier': 'chatHistory',
        'enabled': true,
    },
];

export {
    PromptManager,

    chatCompletionDefaultPrompts,
    promptManagerDefaultPromptOrders,
    Prompt,
};
