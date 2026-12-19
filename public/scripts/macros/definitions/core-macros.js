import {

    getMaxContextTokens,
    getMaxPromptTokens,
    getMaxResponseTokens,
} from '/react/login/workspace/prompt-runtime.js';
import { getComposerValue } from '/react/login/workspace/foundation.js';
import { MacroRegistry, MacroCategory, MacroValueType } from '../engine/MacroRegistry.js';
import { registerWhitespaceMacros, registerTextUtilityMacros, registerLegacyCompatMacros } from './core-macros-utility.js';
import { registerConditionalMacros } from './core-macros-conditional.js';
import { registerRandomMacros } from './core-macros-random.js';

/**
 * Marker used by {{else}} to split content in {{if}} blocks.
 * Uses control characters to minimize collision with real content.
 *
 * This marker is used internally by the macro engine to separate if/else branches.
 * It should never appear in user-generated content.
 *
 * @type {string}
 */
export const ELSE_MARKER = '\u0000\u001FELSE\u001F\u0000';

/**
 * Registers SillyTavern's core built-in macros in the MacroRegistry.
 *
 * These macros correspond to the main {{...}} macros that are available
 * in prompts (time/date/chat info, utility macros, etc.). They are
 * intended to preserve the behavior of the existing regex-based macros
 * in macros.js while using the new MacroRegistry/MacroEngine pipeline.
 */
export function registerCoreMacros() {
    registerWhitespaceMacros();
    registerConditionalMacros(ELSE_MARKER);

    // {{input}} -> current textarea content
    MacroRegistry.registerMacro('input', {
        category: MacroCategory.UTILITY,
        description: 'Current text from the send textarea.',
        returns: 'Current text from the send textarea.',
        handler: () => getComposerValue(),
    });

    // {{maxPrompt}} -> max context size (context minus response)
    MacroRegistry.registerMacro('maxPrompt', {
        aliases: [{ alias: 'maxPromptTokens', visible: true }],
        category: MacroCategory.STATE,
        description: 'Maximum prompt context size.',
        returns: 'Maximum prompt context size.',
        returnType: MacroValueType.INTEGER,
        handler: () => String(getMaxPromptTokens()),
    });

    // {{maxContext}} -> max context token limit
    MacroRegistry.registerMacro('maxContext', {
        aliases: [{ alias: 'maxContextTokens', visible: true }],
        category: MacroCategory.STATE,
        description: 'Maximum context token limit.',
        returns: 'Maximum context token limit.',
        returnType: MacroValueType.INTEGER,
        handler: () => String(getMaxContextTokens()),
    });

    // {{maxResponse}} -> max response token limit
    MacroRegistry.registerMacro('maxResponse', {
        aliases: [{ alias: 'maxResponseTokens', visible: true }],
        category: MacroCategory.STATE,
        description: 'Maximum response token limit.',
        returns: 'Maximum response token limit.',
        returnType: MacroValueType.INTEGER,
        handler: () => String(getMaxResponseTokens()),
    });

    registerTextUtilityMacros();
    registerRandomMacros();
    registerLegacyCompatMacros();
}
