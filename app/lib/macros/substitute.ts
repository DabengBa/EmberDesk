import { MacroEnvBuilder } from './engine/MacroEnvBuilder.ts';
import { MacroEngine } from './engine/MacroEngine.ts';
import { registerRegexShellContext } from '../regex/shell-context.ts';

/**
 * @deprecated Function is not needed anymore, as the new signature of substituteParams is more flexible.
 *
 * Substitutes {{macro}} parameters in a string.
 * @returns {string} The string with substituted parameters.
 */
export function substituteParamsExtended(content: any, additionalMacro = {}, postProcessFn = (x: any) => x) {
    return substituteParams(content, { dynamicMacros: additionalMacro, postProcessFn });
}

/**
 * Substitutes {{macro}} parameters in a string.
 * @param {string} content - The string to substitute parameters in.
 * @param {string} [_name1] - The name of the user. Uses global name1 if not provided.
 * @param {string} [_name2] - The name of the character. Uses global name2 if not provided.
 * @param {string} [_original] - The original message for {{original}} substitution.
 * @param {string} [_group] - The group members list for {{group}} substitution.
 * @param {boolean} [_replaceCharacterCard] - Whether to replace character card macros.
 * @param {Record<string,any>} [additionalMacro] - Additional environment variables for substitution.
 * @param {(x: string) => string} [postProcessFn] - Post-processing function for each substituted macro.
 * @returns {string} The string with substituted parameters.
 */
export function substituteParamsLegacy(content: any, ...legacyArgs: any[]): string {
    if (!content) {
        return '';
    }

    return substituteParams(content, buildLegacyOptions(legacyArgs));
}

/**
 * @param {any[]} args
 * @returns {Object}
 */
function buildLegacyOptions(args: any) {
    const [name1Override, name2Override, original, groupOverride, replaceCharacterCard = true, additionalMacro = {}, postProcessFn = (x: any) => x] = args;
    return {
        name1Override,
        name2Override,
        original,
        groupOverride,
        replaceCharacterCard: replaceCharacterCard ?? true,
        dynamicMacros: additionalMacro ?? {},
        postProcessFn: postProcessFn ?? ((x: any) => x),
    };
}

/** @typedef {import('./engine/MacroRegistry.ts').MacroHandler} MacroHandler */

/**
 * Substitutes {{macros}} in a string using the new macro engine.
 *
 * This will replace all registered macros and dynamic additional macros as environment context.
 *
 * @param {string} content - The string to substitute parameters in.
 * @param {Object} [options={}] - Options for the substitution.
 * @param {string} [options.name1Override] - The name of the user. Uses global name1 if not provided.
 * @param {string} [options.name2Override] - The name of the character. Uses global name2 if not provided.
 * @param {string} [options.original] - The original message for {{original}} substitution.
 * @param {string} [options.groupOverride] - The group members list for {{group}} substitution.
 * @param {boolean} [options.replaceCharacterCard=true] - Whether to replace character card macros.
 * @param {Record<string, import('./engine/MacroEnv.types.ts').DynamicMacroValue>} [options.dynamicMacros={}] - Additional environment variables as dynamic macros for substitution. Registered as macro functions.
 * @param {(x: string) => string} [options.postProcessFn=(x) => x] - Post-processing function for each substituted macro.
 * @param {Record<string, any>} [options.promptMap] - Request-scoped extension prompts for macro evaluation.
 * @returns {string} The string with substituted parameters.
 */
export function substituteParams(content: any, options: Record<string, any> = {}, ...rest: any[]): string {
    if (!content) return '';

    if (typeof content !== 'string') {
        console.warn('substituteParams: content will be coerced to string', content);
        content = String(content);
    }

    // Handle legacy signature calls to substituteParams
    // We'll simply re-route them to a temporary legacy function. In the future, we'll remove this and cleanly build the options object ourselves.
    const isOptionsObject = options && typeof options === 'object' && !Array.isArray(options);
    if (!isOptionsObject) {
        return substituteParamsLegacy(content, ...rest);
    }

    const ctx = /** @type {import('./engine/MacroEnvBuilder.ts').MacroEnvRawContext} */ ({
        content,
        name1Override: options.name1Override,
        name2Override: options.name2Override,
        original: options.original,
        groupOverride: options.groupOverride,
        replaceCharacterCard: options.replaceCharacterCard ?? true,
        dynamicMacros: options.dynamicMacros ?? {},
        promptMap: options.promptMap,
        postProcessFn: options.postProcessFn ?? ((x: any) => x),
    });

    const env = MacroEnvBuilder.buildFromRawEnv(ctx);
    const result = MacroEngine.evaluate(content, env);
    return result;
}

registerRegexShellContext({ substituteParams, substituteParamsExtended });

export { extractMessageBias } from './bias.ts';
