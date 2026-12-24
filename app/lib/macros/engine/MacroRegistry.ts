/** @typedef {import('chevrotain').CstNode} CstNode */
/** @typedef {import('./MacroEnv.types.ts').MacroEnv} MacroEnv */
/** @typedef {import('./MacroCstWalker.ts').MacroCall} MacroCall */
/** @typedef {import('./MacroFlags.ts').MacroFlags} MacroFlags */

import { MacroEngine } from './MacroEngine.ts';
import { createMacroRuntimeError, logMacroRegisterError, logMacroRegisterWarning, logMacroRuntimeWarning } from './MacroDiagnostics.ts';
import { buildMacroDefFromOptions } from './MacroRegistry-definition.ts';
import { detectMacroSource, isArgsValid, isIdentifierValid, validateArgTypes } from './MacroRegistry-helpers.ts';

import { MacroCategory, MacroValueType } from './MacroRegistry-types.ts';
export { MacroCategory, MacroValueType };

/**
 * @typedef {Object} MacroDefinitionOptions
 * @property {MacroAliasDef[]} [aliases] - Alternative names for this macro. Each alias creates a lookup entry pointing to the same definition.
 * @property {MacroCategory|string} [category=MacroCategory.UNCATEGORIZED] - Category for grouping in documentation/autocomplete. Use MacroCategory enum values or a custom string.
 * @property {number|MacroUnnamedArgDef[]} [unnamedArgs=0] - Specifies the macro's unnamed positional arguments. Can be a number (all required) or an array of definitions (supports optional args). Optional args must be a suffix.
 * @property {boolean|MacroListSpec} [list] - Whether the macro allows a list of arguments (optional min and max values can be set). These arguments will be added AFTER the unnamed args.
 * @property {boolean} [strictArgs=true] - Whether the macro should be strict about its arguments.
 * @property {string} [description=''] - Add a description of what the macro does.
 * @property {string} [returns] - Add a specific description of what the macro returns, if it is not obvious from the description.
 * @property {MacroValueType|MacroValueType[]} [returnType=MacroValueType.STRING] - The type(s) this macro returns. Defaults to string.
 * @property {string} [displayOverride] - Override the auto-generated macro signature for display (must include curly braces, e.g. "{{macro::arg}}").
 * @property {string|string[]} [exampleUsage] - Example usage(s) shown in documentation (must include curly braces).
 * @property {boolean} [delayArgResolution=false] - If true, nested macros in arguments or scope are NOT resolved before calling the handler. The handler receives raw argument text and must call resolve() manually. Use sparingly - only for control-flow macros like {{if}}.
 * @property {MacroHandler} handler - The handler function for the macro.
 */

/**
 * @typedef {Object} MacroAliasDef
 * @property {string} alias - The alias name.
 * @property {boolean} [visible=true] - Whether this alias appears in documentation/autocomplete. Defaults to true.
 */

/**
 * @typedef {Object} MacroUnnamedArgDef
 * @property {string} name
 * @property {boolean} [optional=false] - Whether this argument is optional. Optional args must form a contiguous suffix (no required args after an optional).
 * @property {string} [defaultValue] - Default value for optional args. ONLY meaningful when optional is true. Shown in docs/autocomplete.
 * @property {MacroValueType|MacroValueType[]} [type=MacroValueType.STRING] - Single type or array of accepted types.
 * @property {string} [sampleValue]
 * @property {string} [description]
 */

/**
 * @typedef {Object} MacroListSpec
 * @property {number} [min]
 * @property {number} [max]
 */

/**
 * @typedef {(context: MacroExecutionContext) => string} MacroHandler
 */

/**
 * @typedef {Object} MacroExecutionContext
 * @property {string} name
 * @property {string[]} args - All unnamed arguments passed to the macro. If delayArgResolution is true, these contain raw (unresolved) text.
 * @property {string[]} unnamedArgs - Unnamed positional arguments (both required and optional, up to the defined count).
 * @property {string[]|null} list - List arguments (after unnamed args), or null if list is not enabled.
 * @property {{ [key: string]: string }|null} namedArgs - Reserved for future named argument support.
 * @property {MacroFlags} flags - Macro execution flags that were applied to this macro invocation.
 * @property {boolean} isScoped - Whether this macro was invoked using scoped syntax (opening + closing tags).
 * @property {string} raw - The inner macro content with nested macros resolved.
 * @property {string} rawOriginal - The original full macro text including braces, before any resolution.
 * @property {string[]} rawArgs - The original arguments passed to the macro (always unresolved).
 * @property {MacroEnv} env
 * @property {CstNode} cstNode
 * @property {{ startOffset: number, endOffset: number }} range - Range relative to the current evaluation context's text.
 * @property {number} globalOffset - The offset of this macro in the original top-level document.
 *           This combines the context's base offset with the local range. Use this for deterministic
 *           seeding (e.g., in {{pick}}) to ensure identical macros at different positions produce different results.
 * @property {(value: any) => string} normalize - Normalize function to use on unsure macro results to make sure they return strings as expected.
 * @property {(content: string, options?: { trimIndent?: boolean }) => string} trimContent - Trims scoped content with optional indentation dedent. Defaults to trimming indentation.
 * @property {(text: string, options?: { offsetDelta?: number }) => string} resolve - Evaluates macros in the given text using the same environment.
 *           Use when delayArgResolution is true. By default, preserves the caller's globalOffset so nested
 *           macros like {{pick}} maintain deterministic position-based behavior. Pass offsetDelta to add
 *           an additional offset for uniqueness (e.g., to differentiate between multiple resolve calls).
 * @property {(message: string, error?: any) => void} warn - Logs a runtime warning with automatic macro call context.
 *           Use this to report issues in how the macro was invoked (e.g., invalid argument values, edge cases).
 */

/**
 * @typedef {Object} MacroDefinition
 * @property {string} name - Primary macro name.
 * @property {MacroResolvedAlias[]} aliases - Parsed alias definitions for this macro.
 * @property {MacroCategory|string} category
 * @property {number} minArgs - Minimum number of unnamed args required (excludes optional args).
 * @property {number} maxArgs - Maximum number of unnamed args accepted (includes optional args).
 * @property {MacroUnnamedArgDef[]} unnamedArgDefs - Definitions for all unnamed positional arguments (required + optional).
 * @property {{ min: number, max: (number|null) }|null} list
 * @property {boolean} strictArgs
 * @property {string} description
 * @property {string|null} returns
 * @property {MacroValueType|MacroValueType[]} returnType - The type(s) this macro returns.
 * @property {string|null} displayOverride - Override for the auto-generated macro signature display.
 * @property {string[]} exampleUsage - Example usage strings for documentation.
 * @property {boolean} delayArgResolution - If true, nested macros in arguments are NOT resolved before calling the handler. The handler receives raw argument text and must call resolve() manually. Use sparingly - only for control-flow macros like {{if}}.
 * @property {MacroHandler} handler
 * @property {MacroSource} source
 * @property {string|null} aliasOf - If this is an alias, the primary macro name this is an alias of. Can also be used to check if this is an alias macro.
 * @property {boolean|null} aliasVisible - If this is an alias, whether this alias is visible in docs/autocomplete.
 */

/**
 * @typedef {Object} MacroResolvedAlias
 * @property {string} alias - The alias name.
 * @property {boolean} visible - Whether this alias is visible in documentation/autocomplete.
 */

/**
 * @typedef {Object} MacroSource
 * @property {string} name - Source identifier (extension name or script path)
 * @property {boolean} isExtension - True if registered from an extension
 * @property {boolean} isThirdParty - True if registered from a third-party extension
 */

/**
 * The singleton instance of the MacroRegistry.
 *
 * @type {MacroRegistry}
 */
let instance: any;
export type MacroDefinition = any;
export { instance as MacroRegistry };

class MacroRegistry {
    /** @type {MacroRegistry} */ static #instance: any;
    /** @type {MacroRegistry} */ static get instance() { return MacroRegistry.#instance ?? (MacroRegistry.#instance = new MacroRegistry()); }

    /** @type {Map<string, MacroDefinition>} */
    #macros;

    /**
     * @private
     */
    constructor() {
        /** @type {Map<string, MacroDefinition>} */
        this.#macros = new Map();
    }

    /**
     * Registers a macro with the registry.
     * Errors during registration are caught and logged, the macro will not be registered, and the function returns null.
     *
     * @param {string} name - Macro name (identifier).
     * @param {MacroDefinitionOptions} options - Macro registration options including handler and metadata.
     * @returns {MacroDefinition|null} The registered definition, or null if registration failed.
     */
    registerMacro(name: any, options: any) {
        // Extract name early for error logging
        name = typeof name === 'string' ? name.trim() : String(name);

        try {
            // Detect extension/third-party status from call stack
            const { isExtension, isThirdParty, source } = detectMacroSource();

            // Build the definition using the shared helper
            const definition = this.buildMacroDefFromOptions(name, options, {
                source: { name: source, isExtension, isThirdParty },
            });

            // Register the primary macro
            this.#registerMacroEntry(name, definition);

            // Register alias entries pointing to the same definition
            for (const { alias, visible } of definition.aliases) {
                this.#registerMacroEntry(alias, definition, { primaryMacroName: name, aliasVisible: visible });
            }

            return definition;
        } catch (error) {
            logMacroRegisterError({
                message: `Failed to register macro "${name}". The macro will not be available.`,
                macroName: name,
                error,
            });
            return null;
        }
    }

    /**
     * Registers an alias for an existing macro.
     * The alias will point to the same handler and metadata as the original macro.
     * Errors during registration are caught and logged, the alias will not be registered, and the function returns false.
     *
     * @param {string} targetMacroName - The name of the existing macro to create an alias for.
     * @param {string} aliasName - The alias name (identifier).
     * @param {Object} [options] - Alias registration options.
     * @param {boolean} [options.visible=true] - Whether this alias appears in documentation/autocomplete.
     * @returns {boolean} True if the alias was registered successfully, false if registration failed.
     */
    registerMacroAlias(targetMacroName: any, aliasName: any, { visible = true } = {}) {
        // Extract names early for error logging
        targetMacroName = typeof targetMacroName === 'string' ? targetMacroName.trim() : String(targetMacroName);
        aliasName = typeof aliasName === 'string' ? aliasName.trim() : String(aliasName);

        try {
            // Validate alias name
            if (!isIdentifierValid(aliasName)) {
                throw new Error(`Alias name "${aliasName}" is invalid. Must start with a letter, followed by alphanumeric characters or hyphens.`);
            }

            // Check that alias is not the same as target (case insensitive)
            if (aliasName.toLowerCase() === targetMacroName.toLowerCase()) {
                throw new Error(`Alias name "${aliasName}" cannot be the same as the target macro name (case insensitive).`);
            }

            // Check that target macro exists
            const targetDefinition = this.getMacro(targetMacroName);
            if (!targetDefinition) {
                throw new Error(`Target macro "${targetMacroName}" is not registered.`);
            }

            // Get the primary definition (in case target is itself an alias)
            const primaryDefinition = targetDefinition.aliasOf ? this.getMacro(targetDefinition.aliasOf) : targetDefinition;
            if (!primaryDefinition) {
                throw new Error(`Could not resolve primary definition for target macro "${targetMacroName}".`);
            }

            // Detect extension/third-party status from call stack
            const { isExtension, isThirdParty, source } = detectMacroSource();

            // Create alias definition with source detection
            const aliasDefinition = {
                ...primaryDefinition,
                source: { name: source, isExtension, isThirdParty },
            };

            // Register the alias using the shared utility
            this.#registerMacroEntry(aliasName, aliasDefinition, { primaryMacroName: primaryDefinition.name, aliasVisible: visible });

            return true;
        } catch (error) {
            logMacroRegisterError({
                message: `Failed to register alias "${aliasName}" for macro "${targetMacroName}". The alias will not be available.`,
                macroName: aliasName,
                error,
            });
            return false;
        }
    }

    /**
     * Shared utility for registering macro entries (primary or alias).
     *
     * @param {string} name - The registration name (primary macro or alias).
     * @param {MacroDefinition} definition - The definition to register.
     * @param {Object} [options={}] - Options for alias registration.
     * @param {string} [options.primaryMacroName=null] - For aliases, the primary macro name.
     * @param {boolean} [options.aliasVisible=null] - For aliases, visibility flag.
     */
    #registerMacroEntry(name: any, definition: any, { primaryMacroName = null, aliasVisible = null }: { primaryMacroName?: any; aliasVisible?: any } = {}) {
        const nameKey = name.toLowerCase();

        if (this.#macros.has(nameKey)) {
            const warningType = primaryMacroName ? `Alias "${name}" for macro "${primaryMacroName}"` : `Macro "${name}"`;
            const warningMessage = primaryMacroName ? 'overwrites an existing macro.' : 'is already registered and will be overwritten.';
            logMacroRegisterWarning({ macroName: primaryMacroName || name, message: `${warningType} ${warningMessage}` });
        }

        /** @type {MacroDefinition} */
        const entry = primaryMacroName ? {
            ...definition,
            name: name, // The lookup name is the alias (preserves original casing for display)
            aliasOf: primaryMacroName,
            aliasVisible: aliasVisible,
        } : definition;

        this.#macros.set(nameKey, entry);
    }

    /**
     * Unregisters a macro.
     *
     * @param {string} name - Macro name (identifier).
     * @returns {boolean} True if a macro was removed.
     */
    unregisterMacro(name: any) {
        if (typeof name !== 'string' || !name.trim()) throw new Error('Macro name must be a non-empty string');
        name = name.trim();
        return this.#macros.delete(name.toLowerCase());
    }

    /**
     * Checks whether a macro with the given name is registered.
     *
     * @param {string} name - Macro name (identifier).
     * @returns {boolean}
     */
    hasMacro(name: any) {
        if (typeof name !== 'string' || !name.trim()) return false;
        name = name.trim();
        return this.#macros.has(name.toLowerCase());
    }

    /**
     * Returns the macro definition for a given name.
     *
     * @param {string} name - Macro name (identifier).
     * @returns {MacroDefinition|undefined}
     */
    getMacro(name: any) {
        if (typeof name !== 'string' || !name.trim()) return undefined;
        name = name.trim();
        return this.#macros.get(name.toLowerCase());
    }

    /**
     * Returns the primary (non-alias) definition for a macro.
     * If given an alias name, returns the primary definition it points to.
     *
     * @param {string} name - Macro name or alias.
     * @returns {MacroDefinition|undefined}
     */
    getPrimaryMacro(name: any) {
        const def = this.getMacro(name);
        if (!def) return undefined;
        return def.aliasOf ? this.getMacro(def.aliasOf) : def;
    }

    /**
     * Returns an array of all registered macros.
     *
     * @param {Object} [options] - Filter options.
     * @param {boolean} [options.excludeAliases=false] - If true, excludes alias entries (only returns primary definitions).
     * @param {boolean} [options.excludeHiddenAliases=false] - If true, excludes alias entries where visible=false.
     * @returns {MacroDefinition[]}
     */
    getAllMacros({ excludeAliases = false, excludeHiddenAliases = false } = {}) {
        let macros = Array.from(this.#macros.values());
        if (excludeAliases) {
            macros = macros.filter(m => !m.aliasOf);
        } else if (excludeHiddenAliases) {
            macros = macros.filter(m => !m.aliasOf || m.aliasVisible !== false);
        }
        return macros;
    }

    /**
     * Executes a macro for a given call.
     *
     * @param {MacroCall} call - Macro call information.
     * @param {Object} [options] - Additional options.
     * @param {MacroDefinition} [options.defOverride] - Override the macro definition.
     * @returns {string}
     */
    executeMacro(call: any, { defOverride }: Record<string, any> = {}) {
        const name = call.name;
        const def = defOverride || this.getMacro(name);
        if (!def) {
            throw new Error(`Macro "${name}" is not registered`);
        }

        const args = Array.isArray(call.args) ? call.args : [];

        if (!isArgsValid(def, args)) {
            const expectedMin = def.list ? def.minArgs + def.list.min : def.minArgs;
            const expectedMax = def.list && def.list.max !== null
                ? def.maxArgs + def.list.max
                : (def.list ? null : def.maxArgs);

            const expectation = (() => {
                if (expectedMax !== null && expectedMax !== expectedMin) return `between ${expectedMin} and ${expectedMax}`;
                if (expectedMax !== null && expectedMax === expectedMin) return `${expectedMin}`;
                return `at least ${expectedMin}`;
            })();

            const message = `Macro "${def.name}" called with ${args.length} unnamed arguments but expects ${expectation}.`;
            if (def.strictArgs) {
                throw createMacroRuntimeError({ message, call, def });
            }
            logMacroRuntimeWarning({ message, call, def });
        }

        // Compute unnamed args (required + optional, up to maxArgs)
        const unnamedArgsCount = Math.min(args.length, def.maxArgs);
        const unnamedArgsValues = args.slice(0, unnamedArgsCount);
        const listValues = !def.list ? null : args.length > def.maxArgs ? args.slice(def.maxArgs) : [];

        // Perform best-effort type validation for documented positional arguments.
        // This can throw an error if the arguments are invalid.
        validateArgTypes(call, def, unnamedArgsValues);

        const namedArgs = null;

        /** @type {MacroExecutionContext} */
        const executionContext = {
            name: def.name,
            args,
            unnamedArgs: unnamedArgsValues,
            list: listValues,
            namedArgs,
            flags: call.flags,
            isScoped: call.isScoped,
            raw: call.rawInner,
            rawOriginal: call.rawWithBraces,
            rawArgs: call.rawArgs,
            env: call.env,
            cstNode: call.cstNode,
            range: call.range,
            globalOffset: call.globalOffset,
            normalize: MacroEngine.normalizeMacroResult.bind(MacroEngine),
            trimContent: MacroEngine.trimScopedContent.bind(MacroEngine),
            resolve: (text: any, { offsetDelta = 0 } = {}) => MacroEngine.evaluate(text, call.env, {
                contextOffset: call.globalOffset + offsetDelta,
            }),
            warn: (message: any, error = undefined) => logMacroRuntimeWarning({ message, call, def, error }),
        };

        const result = def.handler(executionContext);
        return executionContext.normalize(result);
    }

    buildMacroDefFromOptions(name: any, options: any, buildOptions: any) {
        return buildMacroDefFromOptions(name, options, buildOptions);
    }
}

instance = MacroRegistry.instance;
