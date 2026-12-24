/**
 * Helpers for finding unclosed macro scopes in text.
 */

import { macros as macroSystem } from '../macro-system.ts';
import { chat_metadata } from '../../../stores/chat-store.ts';
import { feature_settings } from '../shell-context.ts';
import { MacroParser } from '../engine/MacroParser.ts';
import { MacroCstWalker } from '../engine/MacroCstWalker.ts';
import { parseMacroContext } from './EnhancedMacroAutoCompleteOption.ts';

export function findUnclosedScopes(textUpToCursor: any) {
    if (!textUpToCursor) return [];

    try {
        // Parse the document to get the CST
        const { cst } = MacroParser.parseDocument(textUpToCursor);
        if (!cst) return [];

        // Use the CST walker to find unclosed scopes
        return MacroCstWalker.findUnclosedScopes({ text: textUpToCursor, cst });
    } catch {
        // If parsing fails (incomplete input), fall back to simple regex approach
        return findUnclosedScopesRegex(textUpToCursor);
    }
}

/**
 * Fallback regex-based approach for finding unclosed scopes.
 * Used when the parser fails on incomplete input.
 *
 * @param {string} text - The text to analyze.
 * @returns {Array<{ name: string, startOffset: number, endOffset: number, paddingBefore: string, paddingAfter: string }>}
 */
function findUnclosedScopesRegex(text: any) {
    // Regex to find macro openings and closings, capturing whitespace padding
    // Group 1: padding after {{, Group 2: optional /, Group 3: macro name
    const macroPattern = /\{\{(\s*)(\/?)([\w-]+)/g;
    const stack = [];

    let match;
    while ((match = macroPattern.exec(text)) !== null) {
        const paddingBefore = match[1];
        const isClosing = match[2] === '/';
        const name = match[3];

        if (isClosing) {
            // Find matching opener in stack (case-insensitive)
            // When closing an outer scope, all inner unclosed scopes are implicitly closed
            const matchIndex = (stack as any).findLastIndex((s: any) => s.name.toLowerCase() === name.toLowerCase());
            if (matchIndex !== -1) {
                // Pop everything from matchIndex to end (inclusive) - closes the matched scope and all nested ones
                stack.splice(matchIndex);
            }
        } else {
            // Check if macro can accept scoped content
            // List-arg macros don't support scopes - they accept arbitrary inline args instead
            const macroDef = macroSystem.registry.getPrimaryMacro(name);
            if (macroDef && macroDef.maxArgs > 0 && macroDef.list === null) {
                // Try to find closing }} to extract trailing whitespace
                let paddingAfter = '';
                const afterMatch = text.slice(match.index + match[0].length);
                const closingMatch = afterMatch.match(/^[^}]*?(\s*)\}\}/);
                if (closingMatch) {
                    paddingAfter = closingMatch[1];
                }

                stack.push({
                    name,
                    startOffset: match.index,
                    endOffset: match.index + match[0].length,
                    paddingBefore,
                    paddingAfter,
                });
            }
        }
    }

    return stack;
}

/**
 * Checks if a scoped macro's scope content is optional (i.e., all required args are already filled).
 * Used to determine whether to show the scope hint by default or only when forced.
 *
 * @param {UnclosedScope} scope - The unclosed scope info.
 * @param {string} textUpToCursor - The text up to cursor to parse the macro content.
 * @returns {boolean} - True if the scope content is optional.
 */
export function isScopeOptional(scope: any, textUpToCursor: any) {
    const def = macroSystem.registry.getPrimaryMacro(scope.name);
    if (!def) {
        // Unknown macro - treat scope as required (show hint)
        return false;
    }

    // Find the macro's closing }} to extract its content
    const openingEnd = textUpToCursor.indexOf('}}', scope.startOffset);
    if (openingEnd === -1) {
        // Macro not closed yet - can't determine
        return false;
    }

    // Extract content between {{ and }} to count arguments
    const macroContent = textUpToCursor.slice(scope.startOffset + 2, openingEnd);
    const context = parseMacroContext(macroContent, macroContent.length);

    // Count current arguments (including space-separated arg if present)
    const currentArgCount = context.args.length;

    // The scoped content would be the next argument (currentArgCount + 1)
    // Scope is optional if:
    // 1. Current args already meet minArgs requirement, AND
    // 2. Adding one more (scope) would still be <= maxArgs
    const wouldBeArgIndex = currentArgCount; // 0-indexed
    const scopeIsOptional = currentArgCount >= def.minArgs && wouldBeArgIndex < def.maxArgs;

    // Check if the argument at wouldBeArgIndex is marked as optional in the definition
    if (def.unnamedArgDefs && def.unnamedArgDefs[wouldBeArgIndex]) {
        return def.unnamedArgDefs[wouldBeArgIndex].optional === true;
    }

    // If no explicit arg definition, use the min/max args logic
    return scopeIsOptional;
}

/**
 * Filters unclosed scopes to exclude those with optional scope content.
 * Used when autocomplete is not force-triggered (Ctrl+Space).
 *
 * @param {UnclosedScope[]} unclosedScopes - The unclosed scopes to filter.
 * @param {string} textUpToCursor - The text up to cursor.
 * @param {boolean} isForced - Whether autocomplete was force-triggered.
 * @returns {UnclosedScope[]} - Filtered scopes (excludes optional scopes unless forced).
 */
export function filterOptionalScopes(unclosedScopes: any, textUpToCursor: any, isForced: any) {
    if (isForced) {
        // When forced, show all scopes including optional ones
        return unclosedScopes;
    }

    // Filter out scopes where the scope content is optional
    return unclosedScopes.filter((scope: any) => !isScopeOptional(scope, textUpToCursor));
}

export function getVariableNames(scope: any) {
    try {
        const variables = scope === 'local' ? chat_metadata?.variables : (feature_settings as Record<string, any>)?.variables?.global;
        return Object.keys(variables ?? {});
    } catch {
        return [];
    }
}

/**
 * Finds macro boundaries at a given cursor position in any text.
 * Works independently of slash command parsing.
 *
 * @param {string} text - The full text content.
 * @param {number} cursorPos - The cursor position in the text.
 * @returns {{ start: number, end: number, content: string } | null}
 */
