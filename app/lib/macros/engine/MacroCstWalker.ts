/** @typedef {import('chevrotain').CstNode} CstNode */
/** @typedef {import('chevrotain').IToken} IToken */
/** @typedef {import('./MacroEnv.types.ts').MacroEnv} MacroEnv */
/** @typedef {import('./MacroFlags.ts').MacroFlags} MacroFlags */

import {
    collectDocumentItems,
    extractMacroInfo as extractScopedMacroInfo,
    extractMacroPadding,
    canAcceptScopedContent,
    processScopedMacros,
} from './MacroCstWalker-document.ts';
import { evaluateMacroNode, evaluateRawContent } from './MacroCstWalker-evaluation.ts';
import { MacroFlagType } from './MacroFlags.ts';

/**
 * @typedef {Object} MacroCall
 * @property {string} name
 * @property {string[]} args
 * @property {MacroFlags} flags - Parsed macro execution flags.
 * @property {boolean} isScoped - Whether this macro was invoked using scoped syntax (opening + closing tags).
 * @property {boolean} [isVariableShorthand] - Whether this call originated from variable shorthand syntax.
 * @property {MacroEnv} env
 * @property {string} rawInner
 * @property {string} rawWithBraces
 * @property {string[]} rawArgs
 * @property {{ startOffset: number, endOffset: number }} range - Range relative to the current evaluation context's text.
 * @property {number} globalOffset - The offset of this macro in the original top-level document.
 *           This combines the context's base offset with the local range. Use this for deterministic
 *           seeding (e.g., in {{pick}}) to ensure identical macros at different positions produce different results.
 * @property {CstNode} cstNode
 */

/**
 * @typedef {Object} VariableExprInfo
 * @property {'local' | 'global'} scope - Whether this is a local (.) or global ($) variable.
 * @property {string} varName - The variable name.
 * @property {'get' | 'set' | 'inc' | 'dec' | 'add'} operation - The operation to perform.
 * @property {string | null} value - The value for set/add operations, null for get/inc/dec.
 */

/**
 * Context passed through the CST evaluation process.
 *
 * @typedef {Object} EvaluationContext
 * @property {string} text - The text being evaluated at the current level. This is NOT the same as env.content.
 *           At the top level, this is the full document text. When evaluating nested content (arguments or scoped
 *           content), this is the substring being evaluated. CST node positions are always relative to this text.
 *
 *           - Careful, this also means when resolving macros inside macro arguments, this will NOT be the text of
 *           the argument currently being resolved, but the full macro text with identifier and all macros.
 * @property {number} contextOffset - Base offset from the original top-level document. At the top level this is 0.
 *           When re-parsing nested content (arguments/scoped), this is set to the substring's start position in
 *           the original document. Used to calculate globalOffset for macros that need deterministic positioning.
 * @property {MacroEnv} env - The macro environment containing context like user/char names, variables, and the
 *           original full content (env.content). This remains constant throughout the evaluation.
 * @property {(call: MacroCall) => string} resolveMacro - Callback to resolve a macro call to its result string.
 * @property {(content: string, options?: { trimIndent?: boolean }) => string} trimContent - Shared utility function that trims scoped content with optional indentation dedent.
 */

/**
 * @typedef {Object} TokenRange
 * @property {number} startOffset
 * @property {number} endOffset
 */

/**
 * @typedef {Object} MacroNodeInfo
 * @property {string} name - The macro identifier name.
 * @property {boolean} isClosing - Whether this macro has the closing block flag (/).
 * @property {number} startOffset - Start position in the source text.
 * @property {number} endOffset - End position in the source text (inclusive).
 * @property {number} argCount - Number of arguments provided to the macro.
 */

/**
 * The singleton instance of the MacroCstWalker.
 *
 * @type {MacroCstWalker}
 */
let instance: any;
export { instance as MacroCstWalker };

class MacroCstWalker {
    /** @type {MacroCstWalker} */ static #instance: any;
    /** @type {MacroCstWalker} */ static get instance() { return MacroCstWalker.#instance ?? (MacroCstWalker.#instance = new MacroCstWalker()); }

    constructor() { }

    /**
     * Evaluates a full document CST into a resolved string.
     *
     * @param {EvaluationContext & { cst: CstNode }} options
     * @returns {string}
     */

    evaluateDocument(options: any) {
        const { text, cst, contextOffset, env, resolveMacro, trimContent } = options;

        if (typeof text !== 'string') {
            throw new Error('MacroCstWalker.evaluateDocument: text must be a string');
        }
        if (!cst || typeof cst !== 'object' || !cst.children) {
            throw new Error('MacroCstWalker.evaluateDocument: cst must be a CstNode');
        }
        if (typeof resolveMacro !== 'function') {
            throw new Error('MacroCstWalker.evaluateDocument: resolveMacro must be a function');
        }
        if (typeof trimContent !== 'function') {
            throw new Error('MacroCstWalker.evaluateDocument: trimContent must be a function');
        }

        /** @type {EvaluationContext} */
        const context = { text, contextOffset, env, resolveMacro, trimContent, evaluateMacroNode, evaluateRawContent };
        let items = collectDocumentItems(cst);

        // Process scoped macros: find opening/closing pairs and merge them
        items = processScopedMacros(items, text);

        if (items.length === 0) {
            return text;
        }

        let result = '';
        let cursor = 0;

        // Iterate over all items in the document. Evaluate any macro being found, and keep them in the exact same place.
        for (const item of items) {
            if (item.startOffset > cursor) {
                result += text.slice(cursor, item.startOffset);
            }

            // Items can be either plaintext or macro nodes
            if (item.type === 'plaintext') {
                result += text.slice(item.startOffset, item.endOffset + 1);
                cursor = item.endOffset + 1;
            } else if ((item as any).keepRaw) {
                // Unmatched closing macros stay as raw text
                result += text.slice(item.startOffset, item.endOffset + 1);
                cursor = item.endOffset + 1;
            } else {
                result += evaluateMacroNode(item.node, context, (item as any).scopedContent);
                // If this macro has scoped content, skip past the closing macro
                if ((item as any).scopedContent && (item as any).scopedContent.closingEndOffset > item.endOffset) {
                    cursor = (item as any).scopedContent.closingEndOffset + 1;
                } else {
                    cursor = item.endOffset + 1;
                }
            }
        }

        if (cursor < text.length) {
            result += text.slice(cursor);
        }

        return result;
    }

    extractMacroInfo(macroNode: any) {
        const children = macroNode?.children || {};

        // Variable expressions don't have standard macro identifiers
        if ((children.variableExpr || [])[0]) {
            return null;
        }

        // Get start/end tokens for position
        const startToken = /** @type {IToken?} */ ((children['Macro.Start'] || [])[0]);
        const endToken = /** @type {IToken?} */ ((children['Macro.End'] || [])[0]);
        if (!startToken || !endToken) {
            return null;
        }

        // Get identifier and arguments from macroBody
        const macroBodyNode = /** @type {CstNode?} */ ((children.macroBody || [])[0]);
        const bodyChildren = macroBodyNode?.children || {};
        const identifierTokens = /** @type {IToken[]} */ (bodyChildren['Macro.identifier'] || []);
        const name = identifierTokens[0]?.image || '';

        if (!name) return null;

        // Count arguments (arguments rule contains argument nodes)
        const argumentsNode = /** @type {CstNode?} */ ((bodyChildren.arguments || [])[0]);
        const argumentNodes = /** @type {CstNode[]} */ (argumentsNode?.children?.argument || []);
        const argCount = argumentNodes.length;

        // Check for closing block flag
        const flagTokens = /** @type {IToken[]} */ (children.flags || []);
        const isClosing = flagTokens.some((token: any) => token.image === MacroFlagType.CLOSING_BLOCK);

        return {
            name,
            isClosing,
            startOffset: startToken.startOffset,
            endOffset: endToken.endOffset,
            argCount,
        };
    }

    findUnclosedScopes(options: any) {
        const { text, cst } = options;

        if (typeof text !== 'string' || !cst?.children) {
            return [];
        }

        let items = collectDocumentItems(cst);
        // Don't process scoped macros - we want to find the raw opening/closing pairs
        // Just extract macro info and find unmatched openers

        /** @type {Array<{ name: string, startOffset: number, endOffset: number, paddingBefore: string, paddingAfter: string }>} */
        const unclosedStack = [];

        // Extract macro names and closing status
        for (const item of items) {
            if (item.type !== 'macro') continue;

            const info = extractScopedMacroInfo(item.node);
            if (!info) continue;

            if (info.isClosing) {
                // Find matching opener in stack (case-insensitive)
                // When closing an outer scope, all inner unclosed scopes are implicitly closed
                const matchIndex = (unclosedStack as any).findLastIndex((s: any) => s.name.toLowerCase() === info.name.toLowerCase());
                if (matchIndex !== -1) {
                    // Pop everything from matchIndex to end (inclusive) - closes the matched scope and all nested ones
                    unclosedStack.splice(matchIndex);
                }
                // If no matching opener, ignore (orphan closing tag)
            } else {
                // Opening tag - check if this macro can accept scoped content
                if (canAcceptScopedContent(item.node, info.name)) {
                    // Extract whitespace padding from the macro
                    const { paddingBefore, paddingAfter } = extractMacroPadding(item.node, text);

                    unclosedStack.push({
                        name: info.name,
                        startOffset: item.startOffset,
                        endOffset: item.endOffset,
                        paddingBefore,
                        paddingAfter,
                    });
                }
            }
        }

        return unclosedStack;
    }
}

instance = MacroCstWalker.instance;
