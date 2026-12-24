/**
 * Helpers for building macro autocomplete option lists.
 */

import { EnhancedMacroAutoCompleteOption, MacroFlagAutoCompleteOption, MacroClosingTagAutoCompleteOption, VariableShorthandAutoCompleteOption, VariableNameAutoCompleteOption, VariableOperatorAutoCompleteOption, VariableValueContextAutoCompleteOption, SimpleAutoCompleteOption, VariableShorthandDefinitions, VariableOperatorDefinitions, isValidVariableShorthandName } from './EnhancedMacroAutoCompleteOption.ts';
import { macros as macroSystem } from '../macro-system.ts';
import { findUnclosedScopes, isScopeOptional, getVariableNames } from './MacroScopeHelpers.ts';
import { MacroFlagDefinitions, MacroFlagType } from '../engine/MacroFlags.ts';

/**
 * @typedef {import('./EnhancedMacroAutoCompleteOption.ts').MacroAutoCompleteContext} MacroAutoCompleteContext
 */
/** @typedef {(EnhancedMacroAutoCompleteOption|MacroFlagAutoCompleteOption|MacroClosingTagAutoCompleteOption|VariableShorthandAutoCompleteOption|VariableNameAutoCompleteOption|VariableOperatorAutoCompleteOption|VariableValueContextAutoCompleteOption|SimpleAutoCompleteOption)} AnyMacroAutoCompleteOption */

/**
 * Builds autocomplete options for variable shorthand syntax (.varName or $varName).
 * @param {MacroAutoCompleteContext} context
 * @param {Object} [opts] - Optional configuration.
 * @param {boolean} [opts.forIfCondition=false] - If true, options are for {{if}} condition (closes with }}).
 * @param {string} [opts.paddingAfter=''] - Whitespace to add before closing }}.
 * @returns {AnyMacroAutoCompleteOption[]}
 */
function configureOption(option: any, { value = null, selectable = null, priority = null, alwaysMatch = false }: Record<string, any>) {
    if (value !== null) option.valueProvider = () => value;
    if (selectable !== null) option.makeSelectable = selectable;
    if (priority !== null) option.sortPriority = priority;
    if (alwaysMatch) option.matchProvider = () => true;
    return option;
}

function addContextOption(options: any, option: any, priority: any, value = '') {
    options.push(configureOption(option, { value, selectable: false, priority, alwaysMatch: true } as any));
}

function addOperatorContext(options: any, context: any, scope: any, { includeValue = false } = {}) {
    addContextOption(options, new VariableNameAutoCompleteOption(context.variableName, scope, false), 2);
    if (!context.variableOperator) return;
    const opDef = VariableOperatorDefinitions.get(context.variableOperator);
    if (!opDef) return;
    addContextOption(options, new VariableOperatorAutoCompleteOption(opDef), 3);
    if (includeValue) addContextOption(options, new VariableValueContextAutoCompleteOption(opDef, context.variableValue), 4);
}

function addPrefixOption(options: any, context: any) {
    const prefixDef = VariableShorthandDefinitions.get(context.variablePrefix);
    if (!prefixDef) return;
    addContextOption(options, new VariableShorthandAutoCompleteOption(prefixDef), 1);
}

function addVariableNameOptions(options: any, context: any, scope: any, existingVariables: any, forIfCondition: any, paddingAfter: any) {
    for (const varName of existingVariables) {
        const option = new VariableNameAutoCompleteOption(varName, scope, false);
        if (varName === context.variableName) {
            option.valueProvider = () => '';
            option.makeSelectable = false;
        }
        if (forIfCondition) {
            option.valueProvider = () => `${varName}${paddingAfter}}}`;
            option.makeSelectable = true;
        }
        option.sortPriority = varName.startsWith(context.variableName) ? 3 : 10;
        options.push(option);
    }
    if (context.variableName.length > 0 && !existingVariables.includes(context.variableName)) {
        const isInvalid = !isValidVariableShorthandName(context.variableName);
        const newVarOption = new VariableNameAutoCompleteOption(context.variableName, scope, true, isInvalid);
        newVarOption.sortPriority = isInvalid ? 2 : 4;
        if (isInvalid) {
            newVarOption.valueProvider = () => '';
            newVarOption.makeSelectable = false;
        } else if (forIfCondition) {
            newVarOption.valueProvider = () => `${context.variablePrefix}${context.variableName}${paddingAfter}}}`;
            newVarOption.makeSelectable = true;
        }
        options.push(newVarOption);
    }
}

function addOperatorSuggestions(options: any, context: any) {
    const partialOp = context.partialOperator || '';
    const currentOp = context.variableOperator || '';
    const filterPrefix = partialOp || currentOp;
    for (const [, operatorDef] of VariableOperatorDefinitions) {
        if (filterPrefix && !operatorDef.symbol.startsWith(filterPrefix)) continue;
        const opOption = new VariableOperatorAutoCompleteOption(operatorDef);
        opOption.sortPriority = operatorDef.symbol === currentOp ? 4 : 5;
        if (operatorDef.symbol === currentOp) {
            opOption.valueProvider = () => '';
            opOption.makeSelectable = false;
        }
        opOption.matchProvider = () => true;
        options.push(opOption);
    }
}

function addInvalidNameWarning(options: any, context: any, scope: any) {
    const fullInvalidName = context.variableName + (context.invalidTrailingChars || '');
    const invalidOption = new VariableNameAutoCompleteOption(fullInvalidName, scope, false, true);
    addContextOption(options, invalidOption, 2);
}

function buildVariableShorthandOptions(context: any, opts: Record<string, any> = {}) {
    const { forIfCondition = false, paddingAfter = '' } = opts;
    const options: any[] = [];
    const isLocal = context.variablePrefix === '.';
    const scope = isLocal ? 'local' : 'global';
    addPrefixOption(options, context);
    const existingVariables = getVariableNames(scope).filter(name => isValidVariableShorthandName(name));
    const variableNameMatchesExisting = context.variableName.length > 0 && existingVariables.includes(context.variableName);
    if (context.isTypingVariableName) {
        addVariableNameOptions(options, context, scope, existingVariables, forIfCondition, paddingAfter);
        if (variableNameMatchesExisting) {
            for (const [, operatorDef] of VariableOperatorDefinitions) {
                const opOption = new VariableOperatorAutoCompleteOption(operatorDef);
                opOption.sortPriority = 6;
                opOption.matchProvider = () => true;
                opOption.replacementStartOffset = context.variableName.length;
                options.push(opOption);
            }
        }
    }
    if (context.hasInvalidTrailingChars) {
        addInvalidNameWarning(options, context, scope);
        return options;
    }
    if (context.isTypingOperator) {
        addContextOption(options, new VariableNameAutoCompleteOption(context.variableName, scope, false), 2);
        addOperatorSuggestions(options, context);
    }
    if (context.isTypingValue && !context.isTypingOperator && !context.isTypingClosingBrace) {
        addOperatorContext(options, context, scope, { includeValue: true });
    }
    if (context.isOperatorComplete && !context.isTypingOperator) {
        addOperatorContext(options, context, scope);
    }
    if (context.isTypingClosingBrace && !context.isOperatorComplete && !context.isTypingOperator && !context.isTypingValue) {
        addContextOption(options, new VariableNameAutoCompleteOption(context.variableName, scope, false), 2);
    }
    if (context.isTypingClosingBrace && context.variableOperator && context.isTypingValue) {
        addOperatorContext(options, context, scope, { includeValue: true });
    }
    return options;
}

/**
 * Builds enhanced macro autocomplete options from the MacroRegistry.
 * When in the flags area (before identifier), includes flag options.
 * When typing arguments (after ::), prioritizes the exact macro match.
 * @param {MacroAutoCompleteContext} context
 * @param {string} [textUpToCursor] - Full document text up to cursor, for unclosed scope detection.
 * @param {Object} [opts] - Additional options.
 * @param {boolean} [opts.isForced=false] - Whether autocomplete was force-triggered (Ctrl+Space).
 * @returns {AnyMacroAutoCompleteOption[]}
 */
function addClosingScopeOptions(options: any, context: any, textUpToCursor: any) {
    const unclosedScopes = findUnclosedScopes(textUpToCursor);
    if (unclosedScopes.length === 0) return unclosedScopes;
    let firstRequiredPriority = 1;
    let optionalPriority = 3;
    let foundRequired = false;
    let elseOptionAdded = false;
    for (let i = unclosedScopes.length - 1; i >= 0; i--) {
        const scope = unclosedScopes[i];
        const isOptional = isScopeOptional(scope, textUpToCursor);
        const nestingLevel = unclosedScopes.length - 1 - i;
        if (foundRequired && !isOptional) break;
        const closingOption = new MacroClosingTagAutoCompleteOption(scope.name, {
            paddingBefore: scope.paddingBefore,
            paddingAfter: scope.paddingAfter,
            currentPadding: context.paddingBefore,
            isOptional,
            nestingLevel,
        });
        if (isOptional) {
            closingOption.sortPriority = optionalPriority++;
        } else {
            closingOption.sortPriority = firstRequiredPriority;
            foundRequired = true;
        }
        options.push(closingOption);
        if (!elseOptionAdded && scope.name === 'if') {
            const macroDef = macroSystem.registry.getPrimaryMacro('else');
            const elseOption = new EnhancedMacroAutoCompleteOption(macroDef);
            elseOption.sortPriority = 2;
            options.push(elseOption);
            elseOptionAdded = true;
        }
        if (foundRequired) break;
    }
    return unclosedScopes;
}

function addFlagOptions(options: any, context: any, unclosedScopes: any) {
    if (!context.isInFlagsArea) return;
    const lastTypedFlag = context.flags.length > 0 ? context.flags[context.flags.length - 1] : null;
    if (lastTypedFlag) {
        const lastFlagDef = MacroFlagDefinitions.get(lastTypedFlag);
        if (lastFlagDef) {
            const lastFlagOption = new MacroFlagAutoCompleteOption(lastFlagDef);
            lastFlagOption.valueProvider = () => '';
            lastFlagOption.makeSelectable = false;
            lastFlagOption.sortPriority = 2;
            options.push(lastFlagOption);
        }
    }
    for (const [symbol, flagDef] of MacroFlagDefinitions) {
        if (context.flags.includes(symbol)) continue;
        const flagOption = new MacroFlagAutoCompleteOption(flagDef);
        let isSelectable = flagDef.implemented;
        if (flagDef.type === MacroFlagType.CLOSING_BLOCK && !unclosedScopes.length) isSelectable = false;
        if (!isSelectable) {
            flagOption.valueProvider = () => '';
            flagOption.makeSelectable = false;
        }
        flagOption.sortPriority = isSelectable ? 10 : 12;
        options.push(flagOption);
    }
    for (const [, varShorthandDef] of VariableShorthandDefinitions) {
        const varOption = new VariableShorthandAutoCompleteOption(varShorthandDef);
        varOption.sortPriority = 8;
        options.push(varOption);
    }
}

function macroContextFor(context: any, isExactMatch: any, isAliasMatch: any) {
    if (isExactMatch || isAliasMatch) return context;
    return /** @type {EnhancedMacroAutoCompleteOptions} */ ({
        paddingAfter: context.paddingBefore,
        flags: context.flags,
        currentFlag: context.currentFlag,
        fullText: context.fullText,
    });
}

function addMacroOptions(options: any, context: any, shouldShowMatchingMacroDetails: any, isInsideScopedIf: any) {
    const allMacros = macroSystem.registry.getAllMacros({ excludeHiddenAliases: true });
    let hasMatchingMacro = false;
    for (const macro of allMacros) {
        const isExactMatch = macro.name === context.identifier;
        const isAliasMatch = macro.aliasOf === context.identifier;
        if (isExactMatch || isAliasMatch) hasMatchingMacro = true;
        const option = new EnhancedMacroAutoCompleteOption(macro, macroContextFor(context, isExactMatch, isAliasMatch));
        if (macro.name === 'else' && !isInsideScopedIf) {
            option.valueProvider = () => '';
            option.makeSelectable = false;
        }
        if (shouldShowMatchingMacroDetails && (isExactMatch || isAliasMatch)) options.unshift(option);
        else options.push(option);
    }
    return { allMacros, hasMatchingMacro };
}

function addClosingMacroOrNoMatch(options: any, context: any) {
    const isClosingMacro = context.identifier.startsWith('/');
    const closingMacroName = isClosingMacro ? context.identifier.slice(1) : null;
    const macroDef = closingMacroName ? macroSystem.registry.getPrimaryMacro(closingMacroName) : null;
    let hasMatchingMacro = false;
    if (macroDef) {
        const closingContext = /** @type {MacroAutoCompleteContext} */ ({
            ...context,
            identifier: macroDef.name,
            currentArgIndex: -1,
            isClosingTag: true,
        });
        const closingOption = new EnhancedMacroAutoCompleteOption(macroDef, closingContext);
        closingOption.valueProvider = () => '';
        closingOption.makeSelectable = false;
        closingOption.matchProvider = () => true;
        closingOption.sortPriority = 0;
        options.unshift(closingOption);
        hasMatchingMacro = true;
    }
    if (!hasMatchingMacro) {
        const noMatchOption = new SimpleAutoCompleteOption({
            name: context.identifier,
            symbol: '❌',
            description: `No macro found: "${context.identifier}"`,
            detailedDescription: `The macro name <code>${context.identifier}</code> does not exist.<br><br>Check spelling or use a different macro name.`,
            type: 'error',
        });
        noMatchOption.valueProvider = () => '';
        noMatchOption.makeSelectable = false;
        noMatchOption.matchProvider = () => true;
        noMatchOption.sortPriority = 0;
        options.unshift(noMatchOption);
    }
}

export function buildEnhancedMacroOptions(context: any, textUpToCursor: any, { isForced: _isForced = false } = {}) {
    const options: any[] = [];
    if (context.isVariableShorthand) return buildVariableShorthandOptions(context);
    const unclosedScopes = addClosingScopeOptions(options, context, textUpToCursor);
    addFlagOptions(options, context, unclosedScopes);
    const isTypingArgs = context.currentArgIndex >= 0;
    const isTypingClosingBrace = context.isTypingClosingBrace ?? false;
    const shouldShowMatchingMacroDetails = isTypingArgs || isTypingClosingBrace;
    const isInsideScopedIf = unclosedScopes.some((scope: any) => scope.name === 'if');
    const { hasMatchingMacro } = addMacroOptions(options, context, shouldShowMatchingMacroDetails, isInsideScopedIf);
    if (shouldShowMatchingMacroDetails && !hasMatchingMacro && context.identifier.length > 0) {
        addClosingMacroOrNoMatch(options, context);
    }
    return options;
}

/**
 * Builds autocomplete options for {{if}} condition - shows zero-arg macros as shorthand.
 * @param {MacroAutoCompleteContext} context
 * @param {MacroDefinition[]} allMacros
 * @param {string} macroInnerText - The text inside the macro braces (e.g., "  if  pers" from "{{  if  pers").
 * @returns {AutoCompleteOption[]}
 */
function createInversionOption() {
    return new SimpleAutoCompleteOption({
        name: '!',
        symbol: '🔁',
        description: 'Invert condition (NOT)',
        detailedDescription: 'Inverts the condition result. If the condition is truthy, it becomes falsy, and vice versa.<br><br>Example: <code>{{if !myVar}}</code> executes when <code>myVar</code> is empty or zero.',
        type: 'inverse',
    });
}

function addInversionContext(options: any, inversionOption: any, typed: any, priority: any) {
    inversionOption.valueProvider = () => typed;
    inversionOption.makeSelectable = typed === '!';
    inversionOption.sortPriority = priority;
    options.push(inversionOption);
}

function createVariableShorthandConditionContext(context: any, prefix: any, varNameTyped: any) {
    return /** @type {MacroAutoCompleteContext} */ ({
        ...context,
        isVariableShorthand: true,
        variablePrefix: prefix,
        variableName: varNameTyped,
        isTypingVariableName: true,
        isTypingOperator: false,
        isTypingValue: false,
        isOperatorComplete: false,
        hasInvalidTrailingChars: false,
        variableOperator: null,
        variableValue: '',
    });
}

function addVariablePrefixOptions(options: any) {
    for (const [, prefixDef] of VariableShorthandDefinitions) {
        const prefixOption = new VariableShorthandAutoCompleteOption(prefixDef);
        prefixOption.valueProvider = () => prefixDef.type;
        prefixOption.makeSelectable = true;
        prefixOption.sortPriority = 0;
        options.push(prefixOption);
    }
}

function addZeroArgMacroOptions(options: any, allMacros: any, paddingAfter: any) {
    for (const macro of allMacros) {
        if (macro.minArgs !== 0) continue;
        if (['else', 'noop', 'trim', '//'].includes(macro.name)) continue;
        options.push(new (EnhancedMacroAutoCompleteOption as any)(macro, {
            noBraces: true,
            paddingAfter,
            closeWithBraces: true,
        }));
    }
}

export function buildIfConditionOptions(context: any, allMacros: any, macroInnerText: any) {
    const options: any[] = [];
    const leadingMatch = macroInnerText.match(/^(\s*)/);
    const paddingAfter = leadingMatch ? leadingMatch[1] : '';
    const conditionText = (context.args[0] || '').trim();
    const hasInversionPrefix = conditionText.startsWith('!');
    const conditionAfterInversion = hasInversionPrefix ? conditionText.slice(1).trimStart() : conditionText;
    const inversionOption = createInversionOption();
    if (conditionAfterInversion.startsWith('.') || conditionAfterInversion.startsWith('$')) {
        const prefix = /** @type {'.'|'$'} */ (conditionAfterInversion[0]);
        if (hasInversionPrefix) addInversionContext(options, inversionOption, '', 0);
        const varContext = createVariableShorthandConditionContext(context, prefix, conditionAfterInversion.slice(1));
        options.push(...buildVariableShorthandOptions(varContext, { forIfCondition: true, paddingAfter }));
        return options;
    }
    if (conditionText.length === 0) addInversionContext(options, inversionOption, '!', -1);
    else if (hasInversionPrefix && conditionAfterInversion.length === 0) addInversionContext(options, inversionOption, '', -1);
    if (conditionAfterInversion.length === 0) addVariablePrefixOptions(options);
    addZeroArgMacroOptions(options, allMacros, paddingAfter);
    return options;
}
