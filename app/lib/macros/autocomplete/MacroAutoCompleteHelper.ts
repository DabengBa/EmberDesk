/**
 * Shared utilities for macro autocomplete functionality.
 * Used by both SlashCommandParser (for slash command context) and MacroAutoComplete (for free text).
 *
 * This module extracts common macro autocomplete logic to avoid duplication and ensure
 * consistent behavior across all contexts where macro autocomplete is used.
 */

import { AutoCompleteNameResult } from './AutoCompleteNameResult.ts';
import { buildEnhancedMacroOptions } from './MacroOptionBuilders.ts';
import { buildIfConditionResult } from './MacroIfConditionResult.ts';
export * from './MacroOptionBuilders.ts';
import { EnhancedMacroAutoCompleteOption, parseMacroContext } from './EnhancedMacroAutoCompleteOption.ts';

/** @typedef {import('./EnhancedMacroAutoCompleteOption.ts').MacroAutoCompleteContext} MacroAutoCompleteContext */
/** @typedef {import('./EnhancedMacroAutoCompleteOption.ts').EnhancedMacroAutoCompleteOptions} EnhancedMacroAutoCompleteOptions */
/** @typedef {import('./AutoCompleteOption.ts').AutoCompleteOption} AutoCompleteOption */
/*** @typedef {import('../macro-system.ts').MacroDefinition} MacroDefinition */

/**
 * @typedef {Object} MacroInfo
 * @property {number} start - Start position of the macro in text (at first {)
 * @property {number} end - End position of the macro in text (after last })
 * @property {string} content - The content between {{ and }}
 */

/**
 * @typedef {Object} UnclosedScope
 * @property {string} name - Macro name
 * @property {number} startOffset - Start position in text
 * @property {number} endOffset - End position of opening tag
 * @property {string} paddingBefore - Whitespace before macro name
 * @property {string} paddingAfter - Whitespace after macro content
 */

/**
 * @typedef {Object} BuildMacroAutoCompleteOptions
 * @property {MacroInfo|null} [macro=null] - Macro info if cursor is inside a macro
 * @property {string|null} [textUpToCursor=null] - Pre-computed text up to cursor
 * @property {UnclosedScope[]|null} [unclosedScopes=null] - Pre-computed unclosed scopes
 * @property {boolean} [isForced=false] - Whether autocomplete was force-triggered (Ctrl+Space)
 */

/** @typedef {(EnhancedMacroAutoCompleteOption|MacroFlagAutoCompleteOption|MacroClosingTagAutoCompleteOption|VariableShorthandAutoCompleteOption|VariableNameAutoCompleteOption|VariableOperatorAutoCompleteOption|VariableValueContextAutoCompleteOption|SimpleAutoCompleteOption)} AnyMacroAutoCompleteOption */

/**
 * Finds unclosed scoped macros in the text up to cursor position.
 * Uses the MacroParser and MacroCstWalker for accurate analysis.
 *
 * @param {string} textUpToCursor - The document text up to the cursor position.
 * @returns {Array<{ name: string, startOffset: number, endOffset: number, paddingBefore: string, paddingAfter: string }>}
 */
import { findUnclosedScopes, isScopeOptional, filterOptionalScopes } from './MacroScopeHelpers.ts';
import { macros as macroSystem } from '../macro-system.ts';
export * from './MacroScopeHelpers.ts';
export function findMacroAtCursor(text: any, cursorPos: any) {
    // Search backwards for opening {{ while tracking nesting depth for nested macros
    let openPos = -1;
    let depth = 0;

    // If cursor is right after }}, those are the closing braces of the macro we're looking for,
    // not nested braces. Skip them by starting the search before them.
    let searchStart = cursorPos - 1;
    let cursorAfterClosingBraces = false;
    if (cursorPos >= 2 && text[cursorPos - 1] === '}' && text[cursorPos - 2] === '}') {
        searchStart = cursorPos - 3; // Start before the }}
        cursorAfterClosingBraces = true;
    }

    for (let i = searchStart; i >= 0; i--) {
        if (text[i] === '}' && i > 0 && text[i - 1] === '}') {
            // Found }}, going backwards means we're entering a nested macro
            depth++;
            i--; // Skip the other brace
            continue;
        }
        if (text[i] === '{' && i > 0 && text[i - 1] === '{') {
            if (depth > 0) {
                // This {{ closes a nested macro we entered going backwards
                depth--;
                i--; // Skip the other brace
                continue;
            }
            // Found our opening {{ at depth 0
            openPos = i - 1;
            break;
        }
    }

    if (openPos === -1) return null;

    // Search forwards for closing }} while tracking nesting depth
    let closePos = -1;

    // If cursor is right after }}, we already know where the closing braces are
    if (cursorAfterClosingBraces) {
        closePos = cursorPos;
    } else {
        depth = 0;
        for (let i = cursorPos; i < text.length - 1; i++) {
            if (text[i] === '{' && text[i + 1] === '{') {
                // Found {{, entering a nested macro
                depth++;
                i++; // Skip the other brace
                continue;
            }
            if (text[i] === '}' && text[i + 1] === '}') {
                if (depth > 0) {
                    // This }} closes a nested macro
                    depth--;
                    i++; // Skip the other brace
                    continue;
                }
                // Found our closing }} at depth 0
                closePos = i + 2;
                break;
            }
        }

        if (closePos === -1) {
            closePos = text.length;
        }
    }

    const hasClosingBraces = closePos <= text.length && text.slice(closePos - 2, closePos) === '}}';
    const content = text.slice(openPos + 2, hasClosingBraces ? closePos - 2 : closePos);

    return {
        start: openPos,
        end: closePos,
        content,
    };
}

/**
 * Core function to build macro autocomplete results.
 * Used by both SlashCommandParser (slash command context) and MacroAutoComplete (free text).
 *
 * This is the shared implementation that handles:
 * - Scoped content detection and context display
 * - {{if}} condition special handling
 * - Variable shorthand syntax (.var, $var)
 * - Flag handling
 * - Regular macro options
 *
 * @param {string} text - The full text content.
 * @param {number} cursorPos - The cursor position.
 * @param {BuildMacroAutoCompleteOptions} [options={}] - Optional pre-computed values.
 * @returns {Promise<AutoCompleteNameResult|null>}
 */
async function buildMacroAutoCompleteResult(text: any, cursorPos: any, {
    macro = null,
    textUpToCursor = null,
    unclosedScopes = null,
    isForced = false,
} = {}) {
    // Compute textUpToCursor if not provided
    if (textUpToCursor === null) {
        textUpToCursor = text.slice(0, cursorPos);
    }

    // Compute unclosedScopes if not provided
    if (unclosedScopes === null) {
        unclosedScopes = findUnclosedScopes(textUpToCursor);
    }

    // Filter out optional scopes unless forced (Ctrl+Space)
    // This prevents intrusive hints for macros like {{trim}} where scope is optional
    const filteredScopes = filterOptionalScopes(unclosedScopes, textUpToCursor, isForced);

    // If cursor is NOT inside a macro, check if we're in scoped content
    if (!macro) {
        if (filteredScopes.length > 0) {
            const scopedMacro = filteredScopes[filteredScopes.length - 1];

            // Find where the opening macro ends
            const openingEnd = text.indexOf('}}', scopedMacro.startOffset);
            if (openingEnd !== -1 && cursorPos >= openingEnd + 2) {
                // We're in scoped content - show parent macro's details
                const macroContent = text.slice(scopedMacro.startOffset + 2, openingEnd);
                const baseContext = parseMacroContext(macroContent, macroContent.length);

                // Check if this scope is optional (for display purposes)
                const scopeIsOptional = isScopeOptional(scopedMacro, textUpToCursor);

                const scopedContext = {
                    ...baseContext,
                    currentArgIndex: baseContext.args.length,
                    isInScopedContent: true,
                    isScopedContentOptional: scopeIsOptional,
                    scopedMacroName: scopedMacro.name,
                };

                const macroDef = macroSystem.registry.getPrimaryMacro(scopedMacro.name);
                if (macroDef) {
                    const scopedOption = new EnhancedMacroAutoCompleteOption(macroDef, scopedContext as any);
                    scopedOption.valueProvider = () => '';
                    scopedOption.makeSelectable = false;

                    return new (AutoCompleteNameResult as any)(
                        scopedMacro.name,
                        scopedMacro.startOffset + 2,
                        [scopedOption] as any,
                        false,
                    );
                }
            }
        }
        return null;
    }

    // Cursor is inside a macro - parse context
    const cursorInMacro = cursorPos - (macro as any).start - 2;
    const context: any = parseMacroContext((macro as any).content, cursorInMacro);

    // Check if cursor is at/after closing }}
    const macroEndsBrackets = text.slice((macro as any).end - 2, (macro as any).end) === '}}';
    const isCursorAtClosing = macroEndsBrackets && cursorPos >= (macro as any).end - 1;

    if (isCursorAtClosing) {
        // Cursor is at the closing }} - check if this is an unclosed scoped macro
        if (filteredScopes.length > 0) {
            const scopedMacro = filteredScopes[filteredScopes.length - 1];
            // Check if the current macro IS the unclosed scoped macro
            if (scopedMacro.startOffset === (macro as any).start) {
                // Show scoped context - cursor is right at the end of the opening tag
                // Check if this scope is optional (for display purposes)
                const scopeIsOptional = isScopeOptional(scopedMacro, textUpToCursor);

                const scopedContext = {
                    ...context,
                    currentArgIndex: context.args.length,
                    isInScopedContent: true,
                    isScopedContentOptional: scopeIsOptional,
                    scopedMacroName: scopedMacro.name,
                };

                const macroDef = macroSystem.registry.getPrimaryMacro(scopedMacro.name);
                if (macroDef) {
                    const scopedOption = new EnhancedMacroAutoCompleteOption(macroDef, scopedContext as any);
                    scopedOption.valueProvider = () => '';
                    scopedOption.makeSelectable = false;

                    return new (AutoCompleteNameResult as any)(
                        scopedMacro.name,
                        (macro as any).start + 2,
                        [scopedOption] as any,
                        false,
                    );
                }
            }
        }

        // Check if this is a closing tag ({{/macroName}}) - show original macro's details
        // Note: We look up the macro directly, not from unclosedScopes, because the closing tag
        // itself has already closed the scope by this point in the text
        if (context.identifier.startsWith('/')) {
            const closingMacroName = context.identifier.slice(1);
            const macroDef = macroSystem.registry.getPrimaryMacro(closingMacroName);
            if (macroDef) {
                const closingContext = /** @type {MacroAutoCompleteContext} */ ({
                    ...context,
                    identifier: macroDef.name,
                    currentArgIndex: -1, // No argument highlight
                    isClosingTag: true,
                });
                const closingOption = new EnhancedMacroAutoCompleteOption(macroDef, closingContext as any);
                closingOption.valueProvider = () => '';
                closingOption.makeSelectable = false;

                return new (AutoCompleteNameResult as any)(
                    macroDef.name,
                    (macro as any).start + 2,
                    [closingOption],
                    false,
                );
            }
        }

        // Not a scoped macro, just clear arg highlighting
        context.currentArgIndex = -1;
    }

    // Use the identifier from context (handles whitespace and flags)
    // Start position must be where the identifier actually begins (after whitespace/flags)
    // so that the autocomplete range calculation works correctly
    const identifier = context.identifier;
    const identifierStartInText = (macro as any).start + 2 + context.identifierStart;
    // Special case for {{if}} condition: handled by a dedicated builder
    if (context.identifier === 'if' && context.currentArgIndex === 0) {
        return buildIfConditionResult(context, macro, identifier);
    }

    // Build regular macro options
    /** @type {()=>string|undefined} */
    let makeNoMatchText = undefined;
    /** @type {()=>string|undefined} */
    let makeNoOptionsText = undefined;

    const options = buildEnhancedMacroOptions(context, textUpToCursor);

    // For variable shorthands, calculate the correct identifier and start position
    // based on what the user is currently typing (variable name, operator, or value)
    let resultIdentifier = identifier;
    let resultStart = identifierStartInText;
    if (context.isVariableShorthand && context.variablePrefix) {
        // Find where the prefix is in the macro content
        const prefixIndex = (macro as any).content.indexOf(context.variablePrefix);

        if (context.isTypingVariableName) {
            // Typing variable name: identifier = variableName, start = after prefix
            resultIdentifier = context.variableName;
            if (prefixIndex >= 0) {
                resultStart = (macro as any).start + 2 + prefixIndex + 1; // +1 to skip the prefix
            }
        } else if (context.isTypingOperator) {
            // Typing operator: identifier = partial operator or current operator, start = after variable name
            resultIdentifier = context.partialOperator || context.variableOperator || '';
            // Use actual variableNameEnd position from parsing (accounts for whitespace)
            resultStart = (macro as any).start + 2 + context.variableNameEnd;
            // Skip whitespace between variable name and operator
            while (resultStart < cursorPos && /\s/.test(text[resultStart])) {
                resultStart++;
            }
        } else if (context.isOperatorComplete) {
            // Operator complete (++ or --) - show context but no value input needed
            resultIdentifier = '';
            resultStart = cursorPos; // Cursor at end
        } else if (context.hasInvalidTrailingChars) {
            // Invalid chars after variable name: show the invalid chars for warning
            resultIdentifier = context.invalidTrailingChars || '';
            // Use actual variableNameEnd position from parsing
            resultStart = (macro as any).start + 2 + context.variableNameEnd;
        } else if (context.isTypingValue && !context.isTypingClosingBrace) {
            // Typing value: identifier = value being typed, start = after operator
            resultIdentifier = context.variableValue;
            // Use actual operatorEnd position from parsing (accounts for whitespace)
            resultStart = (macro as any).start + 2 + context.variableOperatorEnd;
            // Skip any whitespace between operator and value
            while (resultStart < cursorPos && /\s/.test(text[resultStart])) {
                resultStart++;
            }

            makeNoMatchText = () => `Type any value you want to ${context.variableOperator == '+=' ? `add to the variable '${context.variableName}'` : `set the variable '${context.variableName}' to`}.`;
            makeNoOptionsText = () => 'Enter a variable value';
        } else if (context.isTypingClosingBrace) {
            // Typing closing brace on variable shorthand - show context, no replacement needed
            resultIdentifier = '';
            resultStart = cursorPos;
        } else {
            // Fallback: use variable name
            resultIdentifier = context.variableName;
            if (prefixIndex >= 0) {
                resultStart = (macro as any).start + 2 + prefixIndex + 1;
            }
        }

        if (!makeNoMatchText && !makeNoOptionsText) {
            makeNoMatchText = () => 'Invalid syntax or variable name (must be alphanumeric, not ending in hyphen or underscore). Use a valid macro name or syntax.';
            makeNoOptionsText = () => 'Enter a variable name to create or use a new variable';
        }
    }

    return new (AutoCompleteNameResult as any)(
        resultIdentifier,
        resultStart,
        options as any,
        false,
        makeNoMatchText,
        makeNoOptionsText,
    );
}

/**
 * Entry point for macro autocomplete in free text contexts.
 * Finds the macro at cursor position and delegates to the shared builder.
 *
 * @param {string} text - The full text content.
 * @param {number} cursorPos - The cursor position.
 * @param {Object} [options={}] - Additional options.
 * @param {boolean} [options.isForced=false] - Whether autocomplete was force-triggered (Ctrl+Space).
 * @returns {Promise<AutoCompleteNameResult|null>}
 */
export async function getMacroAutoCompleteAt(text: any, cursorPos: any, { isForced = false } = {}) {
    const macro = findMacroAtCursor(text, cursorPos);
    return buildMacroAutoCompleteResult(text, cursorPos, { macro, isForced } as any);
}
