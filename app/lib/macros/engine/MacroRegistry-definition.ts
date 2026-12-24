/**
 * Builds a normalised macro definition from registration options.
 *
 * Kept as a free function so the registry class remains a thin coordinator.
 */
import { MacroCategory } from './MacroRegistry-types.ts';
import { logMacroRegisterWarning } from './MacroDiagnostics.ts';
import { isIdentifierValid } from './MacroRegistry-helpers.ts';

const VALUE_TYPES = ['string', 'integer', 'number', 'boolean'];

/**
 * @param {string} name
 * @param {any} options
 * @param {{ source?: MacroSource }} [buildOptions]
 * @returns {MacroDefinition}
 */
export function buildMacroDefFromOptions(name: any, options: any, { source }: Record<string, any> = {}) {
    name = typeof name === 'string' ? name.trim() : String(name);

    if (!isIdentifierValid(name)) throw new Error(`Macro name "${name}" is invalid. Must start with a letter, followed by alphanumeric characters or hyphens.`);
    if (!options || typeof options !== 'object') throw new Error(`Macro "${name}" options must be a non-null object.`);

    const {
        aliases: rawAliases,
        category: rawCategory,
        unnamedArgs: rawUnnamedArgs,
        list: rawList,
        strictArgs: rawStrictArgs,
        description: rawDescription,
        returns: rawReturns,
        returnType: rawReturnType,
        displayOverride: rawDisplayOverride,
        exampleUsage: rawExampleUsage,
        delayArgResolution: rawDelayArgResolution,
        handler,
    } = options;

    if (typeof handler !== 'function') throw new Error(`Macro "${name}" options.handler must be a function.`);

    const aliases = buildAliases(name, rawAliases);
    const category = buildCategory(rawCategory);
    const { minArgs, maxArgs, unnamedArgDefs } = buildUnnamedArgs(name, rawUnnamedArgs);
    const list = buildListSpec(name, rawList);
    const strictArgs = buildStrictArgs(name, rawStrictArgs);
    const description = buildDescription(name, rawDescription);
    const returns = buildReturns(name, rawReturns);
    const returnType = buildReturnType(name, rawReturnType);
    const displayOverride = buildDisplayOverride(name, rawDisplayOverride);
    const exampleUsage = buildExampleUsage(name, rawExampleUsage);
    const delayArgResolution = buildDelayArgResolution(name, rawDelayArgResolution);

    return {
        name,
        aliases,
        category,
        minArgs,
        maxArgs,
        unnamedArgDefs,
        list,
        strictArgs,
        description,
        returns,
        returnType,
        displayOverride,
        exampleUsage,
        delayArgResolution,
        handler,
        source: source ?? { name: 'dynamic', isExtension: false, isThirdParty: false },
        aliasOf: null,
        aliasVisible: null,
    };
}

/**
 * @param {string} name
 * @param {any} rawAliases
 * @returns {MacroResolvedAlias[]}
 */
function buildAliases(name: any, rawAliases: any) {
    /** @type {MacroResolvedAlias[]} */
    const aliases: any[] = [];
    if (rawAliases === undefined || rawAliases === null) return aliases;
    if (!Array.isArray(rawAliases)) throw new Error(`Macro "${name}" options.aliases must be an array.`);

    for (const [i, aliasDef] of rawAliases.entries()) {
        if (!aliasDef || typeof aliasDef !== 'object') throw new Error(`Macro "${name}" options.aliases[${i}] must be an object.`);
        if (typeof aliasDef.alias !== 'string' || !aliasDef.alias.trim()) throw new Error(`Macro "${name}" options.aliases[${i}].alias must be a non-empty string.`);
        const aliasName = aliasDef.alias.trim();
        if (!isIdentifierValid(aliasName)) throw new Error(`Macro "${name}" options.aliases[${i}].alias "${aliasName}" is invalid. Must start with a letter, followed by word chars or hyphens.`);
        if (aliasName.toLowerCase() === name.toLowerCase()) throw new Error(`Macro "${name}" options.aliases[${i}].alias cannot be the same as the macro name (insensitive).`);
        aliases.push({ alias: aliasName, visible: aliasDef.visible !== false });
    }
    return aliases;
}

/**
 * @param {any} rawCategory
 * @returns {MacroCategory|string}
 */
function buildCategory(rawCategory: any) {
    return typeof rawCategory === 'string' && rawCategory.trim() ? rawCategory.trim() : MacroCategory.UNCATEGORIZED;
}

/**
 * @param {string} name
 * @param {any} rawUnnamedArgs
 * @returns {{ minArgs: number, maxArgs: number, unnamedArgDefs: MacroUnnamedArgDef[] }}
 */
function buildUnnamedArgs(name: any, rawUnnamedArgs: any) {
    let minArgs = 0;
    let maxArgs = 0;
    /** @type {MacroUnnamedArgDef[]} */
    let unnamedArgDefs: any[] = [];

    if (rawUnnamedArgs === undefined) return { minArgs, maxArgs, unnamedArgDefs };

    if (Array.isArray(rawUnnamedArgs)) {
        let foundOptional = false;
        unnamedArgDefs = rawUnnamedArgs.map((def, index) => {
            if (!def || typeof def !== 'object') throw new Error(`Macro "${name}" options.unnamedArgs[${index}] must be an object when using argument definitions.`);
            if (typeof def.name !== 'string' || !def.name.trim()) throw new Error(`Macro "${name}" options.unnamedArgs[${index}].name must be a non-empty string when using argument definitions.`);

            if (foundOptional && !def.optional) {
                throw new Error(`Macro "${name}" options.unnamedArgs[${index}] is required but follows an optional argument. Optional args must be a suffix.`);
            }
            if (def.optional) foundOptional = true;

            /** @type {MacroUnnamedArgDef} */
            const normalized = {
                name: def.name.trim(),
                optional: def.optional || false,
                defaultValue: def.defaultValue?.trim(),
                type: Array.isArray(def.type) && def.type.length === 0 ? 'string' : def.type ?? 'string',
                sampleValue: def.sampleValue?.trim(),
                description: typeof def.description === 'string' ? def.description : undefined,
            };

            const type = Array.isArray(normalized.type) ? normalized.type : [normalized.type];
            if (type.some(t => !VALUE_TYPES.includes(t))) {
                throw new Error(`Macro "${name}" options.unnamedArgs[${index}].type must be one of "string", "integer", "number", or "boolean" when provided.`);
            }

            return normalized;
        });

        maxArgs = unnamedArgDefs.length;
        minArgs = unnamedArgDefs.findIndex(d => d.optional);
        if (minArgs === -1) minArgs = maxArgs;
    } else if (typeof rawUnnamedArgs === 'number') {
        if (!Number.isInteger(rawUnnamedArgs) || rawUnnamedArgs < 0) {
            throw new Error(`Macro "${name}" options.unnamedArgs must be a non-negative integer when provided.`);
        }
        minArgs = rawUnnamedArgs;
        maxArgs = rawUnnamedArgs;
        unnamedArgDefs = Array.from({ length: rawUnnamedArgs }, (_, i) => ({
            name: `arg${i + 1}`,
            optional: false,
            type: 'string',
            sampleValue: `arg${i + 1}`,
        }));
    } else {
        throw new Error(`Macro "${name}" options.unnamedArgs must be a non-negative integer or an array of argument definitions when provided.`);
    }

    return { minArgs, maxArgs, unnamedArgDefs };
}

/**
 * @param {string} name
 * @param {any} rawList
 * @returns {{ min: number, max: (number|null) }|null}
 */
function buildListSpec(name: any, rawList: any) {
    if (rawList === undefined) return null;
    if (typeof rawList === 'boolean') return rawList ? { min: 0, max: null } : null;
    if (typeof rawList === 'object' && rawList !== null) {
        if (typeof rawList.min !== 'number' || rawList.min < 0) throw new Error(`Macro "${name}" options.list.min must be a non-negative integer when provided.`);
        if (rawList.max !== undefined && typeof rawList.max !== 'number') throw new Error(`Macro "${name}" options.list.max must be a number when provided.`);
        if (rawList.max !== undefined && rawList.max < rawList.min) throw new Error(`Macro "${name}" options.list.max must be greater than or equal to options.list.min.`);
        return { min: rawList.min, max: rawList.max ?? null };
    }
    throw new Error(`Macro "${name}" options.list must be a boolean or an object with numeric min/max when provided.`);
}

/**
 * @param {string} name
 * @param {any} rawStrictArgs
 * @returns {boolean}
 */
function buildStrictArgs(name: any, rawStrictArgs: any) {
    if (rawStrictArgs === undefined) return true;
    if (typeof rawStrictArgs !== 'boolean') throw new Error(`Macro "${name}" options.strictArgs must be a boolean when provided.`);
    return rawStrictArgs;
}

/**
 * @param {string} name
 * @param {any} rawDescription
 * @returns {string}
 */
function buildDescription(name: any, rawDescription: any) {
    if (rawDescription === undefined) return '<no description>';
    if (typeof rawDescription !== 'string') throw new Error(`Macro "${name}" options.description must be a string when provided.`);
    return rawDescription;
}

/**
 * @param {string} name
 * @param {any} rawReturns
 * @returns {string|null}
 */
function buildReturns(name: any, rawReturns: any) {
    if (rawReturns === undefined || rawReturns === null) return null;
    if (typeof rawReturns !== 'string') throw new Error(`Macro "${name}" options.returns must be a string when provided.`);
    return rawReturns || '<empty string>';
}

/**
 * @param {string} name
 * @param {any} rawReturnType
 * @returns {MacroValueType|MacroValueType[]}
 */
function buildReturnType(name: any, rawReturnType: any) {
    if (rawReturnType === undefined || rawReturnType === null) return 'string';
    const returnType = Array.isArray(rawReturnType) && rawReturnType.length === 0 ? 'string' : rawReturnType;
    const typesToValidate = Array.isArray(returnType) ? returnType : [returnType];
    if (typesToValidate.some(t => !VALUE_TYPES.includes(t))) {
        throw new Error(`Macro "${name}" options.returnType must be one of "string", "integer", "number", or "boolean" (or an array of these) when provided.`);
    }
    return returnType;
}

/**
 * @param {string} name
 * @param {any} rawDisplayOverride
 * @returns {string|null}
 */
function buildDisplayOverride(name: any, rawDisplayOverride: any) {
    if (rawDisplayOverride === undefined || rawDisplayOverride === null) return null;
    if (typeof rawDisplayOverride !== 'string') throw new Error(`Macro "${name}" options.displayOverride must be a string when provided.`);
    let displayOverride = rawDisplayOverride.trim();
    if (displayOverride && !displayOverride.startsWith('{{')) {
        logMacroRegisterWarning({ macroName: name, message: `Macro "${name}" options.displayOverride should include curly braces. Auto-wrapping.` });
        displayOverride = `{{${displayOverride}}}`;
    }
    return displayOverride;
}

/**
 * @param {string} name
 * @param {any} rawExampleUsage
 * @returns {string[]}
 */
function buildExampleUsage(name: any, rawExampleUsage: any) {
    /** @type {string[]} */
    const exampleUsage: any[] = [];
    if (rawExampleUsage === undefined || rawExampleUsage === null) return exampleUsage;

    const examples = Array.isArray(rawExampleUsage) ? rawExampleUsage : [rawExampleUsage];
    for (const [i, ex] of examples.entries()) {
        if (typeof ex !== 'string') throw new Error(`Macro "${name}" options.exampleUsage[${i}] must be a string.`);
        let trimmed = ex.trim();
        if (trimmed && !trimmed.startsWith('{{')) {
            logMacroRegisterWarning({ macroName: name, message: `Macro "${name}" options.exampleUsage[${i}] should include curly braces. Auto-wrapping.` });
            trimmed = `{{${trimmed}}}`;
        }
        if (trimmed) exampleUsage.push(trimmed);
    }
    return exampleUsage;
}

/**
 * @param {string} name
 * @param {any} rawDelayArgResolution
 * @returns {boolean}
 */
function buildDelayArgResolution(name: any, rawDelayArgResolution: any) {
    if (rawDelayArgResolution === undefined) return false;
    if (typeof rawDelayArgResolution !== 'boolean') throw new Error(`Macro "${name}" options.delayArgResolution must be a boolean when provided.`);
    return rawDelayArgResolution;
}
