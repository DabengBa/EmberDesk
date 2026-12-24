import { getMacroShellContext } from '../shell-context.ts';
import { logMacroInternalError, logMacroRuntimeWarning } from './MacroDiagnostics.ts';
import { MacroEngine } from './MacroEngine.ts';
import { isFalseBoolean } from '../../utils/index.ts';
import { getMacroRange } from './MacroCstWalker-document.ts';

const operations = new Map([
    ['++', 'inc'], ['--', 'dec'], ['=', 'set'], ['+=', 'add'], ['-=', 'sub'],
    ['||', 'logicalOr'], ['??', 'nullishCoalescing'],
    ['||=', 'logicalOrAssign'], ['??=', 'nullishCoalescingAssign'],
    ['==', 'equals'], ['!=', 'notEquals'], ['>', 'greaterThan'],
    ['>=', 'greaterThanOrEqual'], ['<', 'lessThan'], ['<=', 'lessThanOrEqual'],
]);

export function evaluateVariableExpr(macroNode: any, variableExprNode: any, context: any) {
    const children = variableExprNode.children ?? {};
    const isGlobal = !children['Var.scope']?.some((token: any) => token.tokenType?.name === 'Var.LocalPrefix');
    const name = children['Var.identifier']?.[0]?.image ?? '';
    const operator = children.variableOperator?.[0]?.children;
    const token = operator?.['Var.operator']?.[0];
    const operation = operations.get(token?.image) ?? 'get';
    if (token && operation === 'get') {
        logMacroInternalError({ message: `Lexer found macro operator that is not implemented for variable shorthand expressions in macro node '${macroNode.name}'.` });
    }
    const lazyValue = ['get', 'inc', 'dec'].includes(operation) ? () => '' : createLazyValue(operator, context);
    return executeVariableOperation(name, isGlobal, operation, lazyValue);
}

function createLazyValue(operatorChildren: any, context: any) {
    let cached: any = null;
    let resolved = false;

    return () => {
        if (!resolved) {
            cached = evaluateVariableValue(operatorChildren, context);
            resolved = true;
        }
        return cached;
    };
}

function executeVariableOperation(varName: any, isGlobal: any, operation: any, lazyValue: any) {
    const ctx: Record<string, any> = getMacroShellContext();
    const vars = isGlobal ? ctx.variables.global : ctx.variables.local;
    const normalize = MacroEngine.normalizeMacroResult.bind(MacroEngine);

    /**
     * Checks if a value is falsy (empty string, 0, '0', false, 'false', null, undefined).
     * @param {any} val
     * @returns {boolean}
     */
    const isFalsy = (val: any) => !val || isFalseBoolean(normalize(val));

    if (operation === 'get') return normalize(vars.get(varName));
    if (operation === 'set') {
        vars.set(varName, lazyValue());
        return '';
    }
    if (operation === 'inc') return normalize(vars.inc(varName));
    if (operation === 'dec') return normalize(vars.dec(varName));
    if (operation === 'add') {
        vars.add(varName, lazyValue());
        return '';
    }
    if (operation === 'sub') return subtractVariable(vars, varName, lazyValue);
    if (operation === 'logicalOr' || operation === 'logicalOrAssign') {
        return applyLogicalOr(vars, varName, lazyValue, normalize, isFalsy, operation === 'logicalOrAssign');
    }
    if (operation === 'nullishCoalescing' || operation === 'nullishCoalescingAssign') {
        return applyNullishCoalescing(vars, varName, lazyValue, normalize, operation === 'nullishCoalescingAssign');
    }
    if (operation === 'equals' || operation === 'notEquals') {
        return compareStringEquality(vars, varName, lazyValue, normalize, operation === 'equals');
    }
    if (operation === 'greaterThan' || operation === 'greaterThanOrEqual' || operation === 'lessThan' || operation === 'lessThanOrEqual') {
        return compareNumericOperands(vars, varName, lazyValue, operation);
    }

    logMacroRuntimeWarning({ message: `Unknown variable shorthand operation: "${operation}"` });
    return '';
}

function subtractVariable(vars: any, varName: any, lazyValue: any) {
    const numValue = Number(lazyValue());
    if (!isNaN(numValue)) vars.add(varName, -numValue);
    else logMacroRuntimeWarning({ message: `Variable shorthand "-=" operator requires a numeric value, got: "${lazyValue()}"` });
    return '';
}

function applyLogicalOr(vars: any, varName: any, lazyValue: any, normalize: any, isFalsy: any, assign: any) {
    const currentValue = vars.get(varName);
    if (isFalsy(currentValue)) {
        const value = lazyValue();
        if (assign) vars.set(varName, value);
        return normalize(value);
    }
    return normalize(currentValue);
}

function applyNullishCoalescing(vars: any, varName: any, lazyValue: any, normalize: any, assign: any) {
    const exists = vars.has(varName);
    if (!exists) {
        const value = lazyValue();
        if (assign) vars.set(varName, value);
        return normalize(value);
    }
    return normalize(vars.get(varName));
}

function compareStringEquality(vars: any, varName: any, lazyValue: any, normalize: any, wantEqual: any) {
    const currentValue = normalize(vars.get(varName));
    const compareValue = normalize(lazyValue());
    return (currentValue === compareValue) === wantEqual ? 'true' : 'false';
}

/**
 * Compares a variable against a lazily evaluated numeric operand.
 *
 * @param {any} vars
 * @param {string} varName
 * @param {() => any} lazyValue
 * @param {string} operation
 */
function compareNumericOperands(vars: any, varName: any, lazyValue: any, operation: any) {
    const symbols = { greaterThan: '>', greaterThanOrEqual: '>=', lessThan: '<', lessThanOrEqual: '<=' };
    const symbol = (symbols as Record<string, any>)[operation];
    const operators = {
        greaterThan: (a: any, b: any) => a > b,
        greaterThanOrEqual: (a: any, b: any) => a >= b,
        lessThan: (a: any, b: any) => a < b,
        lessThanOrEqual: (a: any, b: any) => a <= b,
    };
    const currentNum = Number(vars.get(varName));
    const compareNum = Number(lazyValue());
    if (isNaN(currentNum) || isNaN(compareNum)) {
        logMacroRuntimeWarning({ message: `Variable shorthand "${symbol}" operator requires numeric values. Got: "${vars.get(varName)}" ${symbol} "${lazyValue()}"` });
        return 'false';
    }
    return (operators as Record<string, any>)[operation](currentNum, compareNum) ? 'true' : 'false';
}

function evaluateVariableValue(operatorChildren: any, context: any) {
    const { text } = context;

    const valueNodes = /** @type {CstNode[]} */ (operatorChildren['Var.value'] || []);
    const valueNode = valueNodes[0];

    if (!valueNode) {
        return '';
    }

    const valueChildren = valueNode.children || {};

    // Get all tokens and nested macros from the value
    const identifierTokens = /** @type {IToken[]} */ (valueChildren.Identifier || []);
    const unknownTokens = /** @type {IToken[]} */ (valueChildren.Unknown || []);
    const nestedMacros = /** @type {CstNode[]} */ (valueChildren.macro || []);

    // Get the range of the value
    const allTokens = [...identifierTokens, ...unknownTokens];
    const allRanges = [
        ...allTokens.map(t => ({ startOffset: t.startOffset, endOffset: t.endOffset })),
        ...nestedMacros.map((m: any) => getMacroRange(m)),
    ];

    if (allRanges.length === 0) {
        return '';
    }

    const startOffset = Math.min(...allRanges.map(r => r.startOffset));
    const endOffset = Math.max(...allRanges.map(r => r.endOffset));

    // If no nested macros, return the raw text (trimmed)
    if (nestedMacros.length === 0) {
        return text.slice(startOffset, endOffset + 1).trim();
    }

    // Evaluate nested macros
    const nestedWithRange = nestedMacros.map((node: any) => ({
        node,
        range: getMacroRange(node),
    }));

    nestedWithRange.sort((a: any, b: any) => a.range.startOffset - b.range.startOffset);

    let result = '';
    let cursor = startOffset;

    for (const entry of nestedWithRange) {
        if (entry.range.startOffset > cursor) {
            result += text.slice(cursor, entry.range.startOffset);
        }
        result += context.evaluateMacroNode(entry.node, context);
        cursor = entry.range.endOffset + 1;
    }

    if (cursor <= endOffset) {
        result += text.slice(cursor, endOffset + 1);
    }

    return result.trim();
}
