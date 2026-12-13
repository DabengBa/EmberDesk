import { MacroParser } from './MacroParser.js';
import { createEmptyFlags, parseFlags } from './MacroFlags.js';
import { MacroRegistry } from './MacroRegistry.js';
import {
    collectDocumentItems,
    getArgumentLocation,
    getMacroRange,
    processScopedMacros,
} from './MacroCstWalker-document.js';
import { evaluateVariableExpr } from './MacroCstWalker-variable-ops.js';

export function evaluateMacroNode(macroNode, context, scopedContent) {
    const meta = readMacroNodeMeta(macroNode);
    if (meta.variableExprNode) {
        return evaluateVariableExpr(macroNode, meta.variableExprNode, context);
    }

    const { text } = context;
    const { args, rawArgs, evaluatedArguments } = collectMacroArguments(meta.argumentNodes, meta.delayArgResolution, scopedContent, meta.flags, text, context);
    evaluatedArguments.sort((a, b) => a.startOffset - b.startOffset);

    const rawInner = rebuildRawInner(text, meta.innerStart, meta.innerEnd, evaluatedArguments);
    /** @type {MacroCall} */
    const call = {
        name: meta.name,
        args,
        flags: meta.flags,
        isScoped: scopedContent != null,
        rawInner,
        rawWithBraces: text.slice(meta.range.startOffset, meta.range.endOffset + 1),
        rawArgs,
        range: meta.range,
        globalOffset: context.contextOffset + meta.range.startOffset,
        cstNode: macroNode,
        env: context.env,
    };

    const value = context.resolveMacro(call);
    return typeof value === 'string' ? value : String(value ?? '');
}

/**
 * Reads the identifying data, flags, range and argument nodes of a macro CST node.
 *
 * @param {CstNode} macroNode
 */
function readMacroNodeMeta(macroNode) {
    const children = macroNode.children || {};
    const variableExprNode = /** @type {CstNode?} */ ((children.variableExpr || [])[0]);
    if (variableExprNode) return { variableExprNode };

    const macroBodyNode = /** @type {CstNode?} */ ((children.macroBody || [])[0]);
    const bodyChildren = macroBodyNode?.children || {};
    const identifierTokens = /** @type {IToken[]} */ (bodyChildren['Macro.identifier'] || []);
    const name = identifierTokens[0]?.image || '';

    const flagTokens = /** @type {IToken[]} */ (children.flags || []);
    const flagSymbols = flagTokens.map(token => token.image);
    const flags = flagSymbols.length > 0 ? parseFlags(flagSymbols) : createEmptyFlags();

    const range = getMacroRange(macroNode);
    const startToken = /** @type {IToken?} */ ((children['Macro.Start'] || [])[0]);
    const endToken = /** @type {IToken?} */ ((children['Macro.End'] || [])[0]);

    const argumentsNode = /** @type {CstNode?} */ ((bodyChildren.arguments || [])[0]);
    const argumentNodes = /** @type {CstNode[]} */ (argumentsNode?.children?.argument || []);
    const macroDef = MacroRegistry.getMacro(name);

    return {
        name,
        flags,
        range,
        argumentNodes,
        innerStart: startToken ? startToken.endOffset + 1 : range.startOffset,
        innerEnd: endToken ? endToken.startOffset - 1 : range.endOffset,
        delayArgResolution: macroDef?.delayArgResolution === true,
    };
}

/**
 * @param {CstNode[]} argumentNodes
 * @param {boolean} delayArgResolution
 * @param {any} scopedContent
 * @param {MacroFlags} flags
 * @param {string} text
 * @param {EvaluationContext} context
 */
function collectMacroArguments(argumentNodes, delayArgResolution, scopedContent, flags, text, context) {
    /** @type {string[]} */
    const args = [];
    /** @type {({ value: string } & TokenRange)[]} */
    const evaluatedArguments = [];
    /** @type {string[]} */
    const rawArgs = [];

    for (const argNode of argumentNodes) {
        const location = getArgumentLocation(argNode);
        const rawArgText = location ? text.slice(location.startOffset, location.endOffset + 1) : '';
        rawArgs.push(rawArgText);

        const argValue = delayArgResolution ? rawArgText : evaluateArgumentNode(argNode, context);
        args.push(argValue);
        if (location) evaluatedArguments.push({ value: argValue, ...location });
    }

    if (scopedContent) {
        appendScopedArgument(args, rawArgs, evaluatedArguments, { scopedContent, delayArgResolution, flags, text, context });
    }

    return { args, rawArgs, evaluatedArguments };
}

/**
 * @param {string[]} args
 * @param {string[]} rawArgs
 * @param {Array<any>} evaluatedArguments
 * @param {{ scopedContent: any, delayArgResolution: boolean, flags: MacroFlags, text: string, context: EvaluationContext }} scope
 */
function appendScopedArgument(args, rawArgs, evaluatedArguments, scope) {
    const { scopedContent, delayArgResolution, flags, text, context } = scope;
    if (scopedContent.startOffset > scopedContent.endOffset) {
        args.push('');
        rawArgs.push('');
        return;
    }

    const rawScopedText = text.slice(scopedContent.startOffset, scopedContent.endOffset + 1);
    rawArgs.push(rawScopedText);

    let scopedValue;
    if (delayArgResolution) {
        scopedValue = rawScopedText;
    } else {
        scopedValue = evaluateScopedContent(scopedContent, context);
        if (!flags.preserveWhitespace) scopedValue = context.trimContent(scopedValue);
    }
    args.push(scopedValue);

    evaluatedArguments.push({
        value: scopedValue,
        startOffset: scopedContent.startOffset,
        endOffset: scopedContent.endOffset,
    });
}

/**
 * @param {string} text
 * @param {number} innerStart
 * @param {number} innerEnd
 * @param {Array<{ value: string, startOffset: number, endOffset: number }>} evaluatedArguments
 */
function rebuildRawInner(text, innerStart, innerEnd, evaluatedArguments) {
    if (innerStart > innerEnd) return '';

    let rawInner = '';
    let cursor = innerStart;
    for (const entry of evaluatedArguments) {
        if (entry.startOffset > cursor) rawInner += text.slice(cursor, entry.startOffset);
        rawInner += entry.value;
        cursor = entry.endOffset + 1;
    }
    if (cursor <= innerEnd) rawInner += text.slice(cursor, innerEnd + 1);
    return rawInner;
}


export function evaluateArgumentNode(argNode, context) {
    const location = getArgumentLocation(argNode);
    if (!location) {
        return '';
    }

    const { text, contextOffset } = context;
    const rawContent = text.slice(location.startOffset, location.endOffset + 1);

    // Calculate the new base offset: parent's contextOffset + this argument's start position
    const newContextOffset = contextOffset + location.startOffset;

    // Use the shared helper to evaluate the content, which handles scoped macros
    return evaluateRawContent(rawContent, newContextOffset, context);
}

export function evaluateRawContent(rawContent, newContextOffset, context) {
    // If empty, return as-is
    if (!rawContent) {
        return '';
    }

    // Re-evaluate the content to find all nested macros including scoped pairs
    // We need to parse and evaluate this content as if it were a standalone document
    const { cst } = MacroParser.parseDocument(rawContent);

    // If parsing fails, return the raw content
    if (!cst || typeof cst !== 'object' || !cst.children) {
        return rawContent;
    }

    // Create a new context with the content as the text and updated contextOffset
    // This is important: positions in the parsed CST are relative to rawContent,
    // but contextOffset tracks the absolute position in the original document
    /** @type {EvaluationContext} */
    const contentContext = { ...context, text: rawContent, contextOffset: newContextOffset };

    // Collect items and process scoped macros
    let items = collectDocumentItems(cst);
    items = processScopedMacros(items, rawContent);

    // If no items, return raw content
    if (items.length === 0) {
        return rawContent;
    }

    // Evaluate items in order
    let result = '';
    let cursor = 0;

    for (const item of items) {
        if (item.startOffset > cursor) {
            result += rawContent.slice(cursor, item.startOffset);
        }

        if (item.type === 'plaintext') {
            result += rawContent.slice(item.startOffset, item.endOffset + 1);
            cursor = item.endOffset + 1;
        } else if (item.keepRaw) {
            // Unmatched closing macros stay as raw text
            result += rawContent.slice(item.startOffset, item.endOffset + 1);
            cursor = item.endOffset + 1;
        } else {
            result += evaluateMacroNode(item.node, contentContext, item.scopedContent);
            // If this macro has scoped content, skip past the closing macro
            if (item.scopedContent && item.scopedContent.closingEndOffset > item.endOffset) {
                cursor = item.scopedContent.closingEndOffset + 1;
            } else {
                cursor = item.endOffset + 1;
            }
        }
    }

    if (cursor < rawContent.length) {
        result += rawContent.slice(cursor);
    }

    return result;
}

export function evaluateScopedContent(scopedContent, context) {
    const { text, contextOffset } = context;
    const { startOffset, endOffset } = scopedContent;

    // Extract the raw content between opening and closing tags
    const rawContent = text.slice(startOffset, endOffset + 1);

    // Calculate the new base offset: parent's contextOffset + this scoped content's start position
    const newContextOffset = contextOffset + startOffset;

    // Use the shared helper to evaluate the content
    return evaluateRawContent(rawContent, newContextOffset, context);
}
