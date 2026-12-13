/** @import { MacroAutoCompleteContext } from './EnhancedMacroAutoCompleteOption.js' */

/**
 * Enum of variable shorthand prefix types.
 * @readonly
 * @enum {string}
 */
export const VariableShorthandType = Object.freeze({
    /** Local variable prefix (`.`) */
    LOCAL: '.',
    /** Global variable prefix (`$`) */
    GLOBAL: '$',
});

/**
 * @typedef {Object} VariableShorthandDefinition
 * @property {VariableShorthandType} type - The prefix symbol.
 * @property {string} name - Human-readable name.
 * @property {string} description - Description of what this prefix does.
 * @property {string[]} operations - List of supported operations.
 */

/**
 * Definitions for variable shorthand prefixes.
 * @type {Map<string, VariableShorthandDefinition>}
 */
export const VariableShorthandDefinitions = new Map([
    [VariableShorthandType.LOCAL, {
        type: VariableShorthandType.LOCAL,
        name: 'Local Variable',
        description: 'Access or modify a local variable (scoped to current chat).',
        operations: ['get', 'set (=)', 'increment (++)', 'decrement (--)', 'add (+=)', 'subtract (-=)', 'logical or (||)', 'nullish coalescing (??)', 'logical or assign (||=)', 'nullish coalescing assign (??=)', 'equals (==)', 'not equals (!=)', 'greater than (>)', 'greater than or equal (>=)', 'less than (<)', 'less than or equal (<=)'],
    }],
    [VariableShorthandType.GLOBAL, {
        type: VariableShorthandType.GLOBAL,
        name: 'Global Variable',
        description: 'Access or modify a global variable (shared across all chats).',
        operations: ['get', 'set (=)', 'increment (++)', 'decrement (--)', 'add (+=)', 'subtract (-=)', 'logical or (||)', 'nullish coalescing (??)', 'logical or assign (||=)', 'nullish coalescing assign (??=)', 'equals (==)', 'not equals (!=)', 'greater than (>)', 'greater than or equal (>=)', 'less than (<)', 'less than or equal (<=)'],
    }],
]);

/**
 * Set of valid variable shorthand prefix symbols.
 * @type {Set<string>}
 */
export const ValidVariableShorthandSymbols = new Set(Object.values(VariableShorthandType));

/**
 * Regex pattern for valid variable shorthand names.
 * Must start with a letter, can contain word chars, underscores and hyphens, but must not end with an underscore or hyphen.
 * Examples: myVar, my-var, my_var, myVar123, my-long-var-name
 * Invalid: my-, my--, -var, 123var
 * @type {RegExp}
 */
export const VARIABLE_SHORTHAND_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_-]*[a-zA-Z0-9_]|^[a-zA-Z]/;

/**
 * Checks if a variable name is valid for use with variable shorthand syntax.
 * @param {string} name - The variable name to validate.
 * @returns {boolean} True if the name is valid for shorthand syntax.
 */
export function isValidVariableShorthandName(name) {
    if (!name || typeof name !== 'string') return false;
    return VARIABLE_SHORTHAND_NAME_PATTERN.test(name);
}

/**
 * Checks if an operator is a short one that could be a prefix of a longer operator.
 * For example, '>' is a prefix of '>=', '<' is a prefix of '<='.
 * @param {string} op - The operator to check.
 * @returns {boolean} True if the operator could be a prefix of a longer operator.
 */
export function isShortOperatorPrefix(op) {
    // These operators could have longer variants typed after them
    const shortPrefixes = ['>', '<', '=', '|', '?', '+', '-', '!'];
    return shortPrefixes.includes(op);
}

/**
 * Variable shorthand operators with metadata.
 * @type {Map<string, { symbol: string, name: string, description: string, needsValue: boolean }>}
 */
export const VariableOperatorDefinitions = new Map([
    ['=', {
        symbol: '=',
        name: 'Set',
        description: 'Set the variable to a new value. Returns nothing.',
        needsValue: true,
    }],
    ['++', {
        symbol: '++',
        name: 'Increment',
        description: 'Increment the variable by 1 (numeric). Returns the new value.',
        needsValue: false,
    }],
    ['--', {
        symbol: '--',
        name: 'Decrement',
        description: 'Decrement the variable by 1 (numeric). Returns the new value.',
        needsValue: false,
    }],
    ['+=', {
        symbol: '+=',
        name: 'Add',
        description: 'Add to the variable (numeric addition or string concatenation). Returns nothing.',
        needsValue: true,
    }],
    ['-=', {
        symbol: '-=',
        name: 'Subtract',
        description: 'Subtract a numeric value from the variable. Returns nothing.',
        needsValue: true,
    }],
    ['||', {
        symbol: '||',
        name: 'Logical Or',
        description: 'Return the fallback value if the variable is falsy, otherwise return the variable value.',
        needsValue: true,
    }],
    ['??', {
        symbol: '??',
        name: 'Nullish Coalescing',
        description: 'Return the fallback value only if the variable does not exist, otherwise return the variable value (even if falsy).',
        needsValue: true,
    }],
    ['||=', {
        symbol: '||=',
        name: 'Logical Or Assign',
        description: 'If the variable is falsy, set it to the value and return it; otherwise return the current value.',
        needsValue: true,
    }],
    ['??=', {
        symbol: '??=',
        name: 'Nullish Coalescing Assign',
        description: 'If the variable does not exist, set it to the value and return it; otherwise return the current value.',
        needsValue: true,
    }],
    ['==', {
        symbol: '==',
        name: 'Equals',
        description: 'Compare the variable value to another value. Returns "true" or "false".',
        needsValue: true,
    }],
    ['!=', {
        symbol: '!=',
        name: 'Not Equals',
        description: 'Compare the variable value to another value. Returns "true" if not equal, "false" if equal.',
        needsValue: true,
    }],
    ['>', {
        symbol: '>',
        name: 'Greater Than',
        description: 'Numeric comparison. Returns "true" if variable is greater than value, "false" otherwise.',
        needsValue: true,
    }],
    ['>=', {
        symbol: '>=',
        name: 'Greater Than or Equal',
        description: 'Numeric comparison. Returns "true" if variable is greater than or equal to value, "false" otherwise.',
        needsValue: true,
    }],
    ['<', {
        symbol: '<',
        name: 'Less Than',
        description: 'Numeric comparison. Returns "true" if variable is less than value, "false" otherwise.',
        needsValue: true,
    }],
    ['<=', {
        symbol: '<=',
        name: 'Less Than or Equal',
        description: 'Numeric comparison. Returns "true" if variable is less than or equal to value, "false" otherwise.',
        needsValue: true,
    }],
]);
