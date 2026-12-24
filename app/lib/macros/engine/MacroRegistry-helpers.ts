/**
 * Macro definition and argument validation helpers.
 *
 * @module MacroRegistryHelpers
 */
import { MACRO_IDENTIFIER_PATTERN } from './MacroLexer.ts';
import { isFalseBoolean, isTrueBoolean } from '../../utils/index.ts';
import { createMacroRuntimeError, logMacroRuntimeWarning } from './MacroDiagnostics.ts';

export function isIdentifierValid(name: any, { allowComment = true } = {}) {
    if (typeof name !== 'string' || !name.trim()) return false;
    if (allowComment && name === '//') return true;
    return MACRO_IDENTIFIER_PATTERN.test(name);
}

/**
 * Validates the arguments for a macro definition.
 * Supports required args (minArgs), optional args (up to maxArgs), and list tail.
 *
 * @param {MacroDefinition} def - Macro definition.
 * @param {any[]} args - Arguments to validate.
 * @returns {boolean} True if the arguments are valid, false otherwise.
 */
export function isArgsValid(def: any, args: any) {
    const hasListArgs = def.list !== null;

    // Without list: args must be between minArgs and maxArgs (inclusive)
    if (!hasListArgs) {
        return args.length >= def.minArgs && args.length <= def.maxArgs;
    }

    // With list: args must be at least minArgs + list.min
    const minRequired = def.minArgs + def.list.min;
    if (args.length < minRequired) return false;

    // List items are everything after maxArgs positional slots
    const listCount = Math.max(0, args.length - def.maxArgs);
    if (def.list.max !== null && listCount > def.list.max) return false;

    return true;
}

/**
 * Performs type validation for unnamed positional arguments using the metadata
 * defined on the macro definition. When strictArgs is true, invalid argument
 * types cause an error to be thrown. When strictArgs is false, only warnings
 * are logged and execution continues.
 *
 * @param {MacroCall} call
 * @param {MacroDefinition} def
 * @param {string[]} unnamedArgs
 */
export function validateArgTypes(call: any, def: any, unnamedArgs: any) {
    if (def.unnamedArgDefs.length === 0) return;

    const defs = def.unnamedArgDefs;
    const count = Math.min(defs.length, unnamedArgs.length);
    for (let i = 0; i < count; i++) {
        const argDef = defs[i];
        const value = unnamedArgs[i];
        if (!argDef || !argDef.type || typeof value !== 'string') {
            // Misconfigured macro definition: always surface as an error.
            throw new Error(`Macro "${call.name}" (position ${i + 1}) has invalid definition or type.`);
        }

        const types = Array.isArray(argDef.type) ? argDef.type : [argDef.type];
        if (!types.some((type: any) => isValueOfType(value, type))) {
            const argName = argDef.name || `Argument ${i + 1}`;
            const optionalLabel = argDef.optional ? ' (optional)' : '';
            const message = `Macro "${call.name}" (position ${i + 1}${optionalLabel}) argument "${argName}" expected type ${argDef.type} but got value "${value}".`;
            if (def.strictArgs) {
                throw createMacroRuntimeError({ message, call, def: def });
            }
            logMacroRuntimeWarning({ message, call, def: def });
        }
    }
}

/**
 * Checks whether a string value conforms to the given macro argument type.
 *
 * @param {string} value
 * @param {MacroValueType} type
 * @returns {boolean}
 */
function isValueOfType(value: any, type: any) {
    const trimmed = value.trim();

    if (type === 'string') {
        return true;
    }
    if (type === 'integer') {
        return /^-?\d+$/.test(trimmed);
    }
    if (type === 'number') {
        const n = Number(trimmed);
        return Number.isFinite(n);
    }
    if (type === 'boolean') {
        return isTrueBoolean(trimmed) || isFalseBoolean(trimmed);
    }

    // Unknown type: treat it as invalid.
    return false;
}

/**
 * Detects the source of a macro registration from the call stack.
 * Similar to how SlashCommandParser detects command sources.
 *
 * @returns {{ isExtension: boolean, isThirdParty: boolean, source: string }}
 */
export function detectMacroSource() {
    const stack = new Error().stack?.split('\n').map(line => line.trim()) ?? [];

    const thirdPartyPattern = /\/extensions\/third-party\/([^/]+)\//;
    const extensionPattern = /\/extensions\/([^/]+)\//;

    const thirdPartyMatch = stack.map(line => line.match(thirdPartyPattern)).find(Boolean);
    const extensionMatch = stack.map(line => line.match(extensionPattern)).find(Boolean);
    const isThirdParty = Boolean(thirdPartyMatch);
    const isExtension = Boolean(extensionMatch);

    let source = 'unknown';
    if (thirdPartyMatch) {
        source = thirdPartyMatch[1];
    } else if (extensionMatch) {
        source = extensionMatch[1];
    } else {
        // Find the first meaningful caller outside MacroRegistry
        const callerIdx = stack.findIndex(line =>
            line.includes('registerMacro') && line.includes('MacroRegistry'),
        );
        if (callerIdx >= 0 && callerIdx + 1 < stack.length) {
            const callerLine = stack[callerIdx + 1];
            // Extract module path from stack frame
            const scriptMatch = callerLine.match(/\/((?:macros\/)?[^/]+\.js)/);
            if (scriptMatch) {
                source = scriptMatch[1];
            }
        }
    }

    return { isExtension, isThirdParty, source };
}
