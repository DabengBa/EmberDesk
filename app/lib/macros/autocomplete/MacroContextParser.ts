/** @import { MacroAutoCompleteContext } from './EnhancedMacroAutoCompleteOption.ts' */
import { ValidFlagSymbols } from '../engine/MacroFlags.ts';
import { VARIABLE_SHORTHAND_NAME_PATTERN, VariableOperatorDefinitions, isShortOperatorPrefix } from './MacroVariableDefinitions.ts';

/**
 * Parses the macro text to determine current argument context.
 * Handles leading whitespace and flags before the identifier.
 *
 * @param {string} macroText - The text inside {{ }}, e.g., "roll::1d20" or "!user" or "  description  ".
 * @param {number} cursorOffset - Cursor position within macroText.
 * @returns {MacroAutoCompleteContext}
 */
function parseFlags(macroText: any) {
    let i = 0;
    while (i < macroText.length && /[ \t]/.test(macroText[i])) i++;
    const flags = [];
    const flagEndPositions = [];
    while (i < macroText.length) {
        const char = macroText[i];
        if (char === '/' && i + 1 < macroText.length && /[a-zA-Z/]/.test(macroText[i + 1])) break;
        if (ValidFlagSymbols.has(char)) {
            flags.push(char);
            i++;
            flagEndPositions.push(i);
            while (i < macroText.length && /[ \t]/.test(macroText[i])) i++;
        } else {
            break;
        }
    }
    return { i, flags, flagEndPositions };
}

function getCurrentFlag(flags: any, flagEndPositions: any, cursorOffset: any) {
    if (flags.length === 0) return null;
    const lastFlagEnd = flagEndPositions[flagEndPositions.length - 1];
    return cursorOffset >= lastFlagEnd - 1 ? flags[flags.length - 1] : null;
}

function detectOperator(operatorText: any) {
    const operators = ['++', '--', '||=', '??=', '||', '??', '+=', '-=', '==', '!=', '>=', '>', '<=', '<', '='];
    for (const op of operators) {
        if (operatorText.startsWith(op)) return { operator: op, consumed: op.length, partial: '', invalidTrailingChars: '' };
    }
    if (/^[+\-|?!><]/.test(operatorText)) return { operator: null, consumed: 0, partial: operatorText[0], invalidTrailingChars: '' };
    if (operatorText.length > 0 && !/^\s/.test(operatorText) && !operatorText.startsWith('}')) {
        return { operator: null, consumed: 0, partial: '', invalidTrailingChars: operatorText.trim() };
    }
    return { operator: null, consumed: 0, partial: '', invalidTrailingChars: '' };
}

function detectClosingBrace({ operatorText, cursorOffset, hasOperator, operatorNeedsValue, macroLength, variableName, variableValue }: any) {
    if (operatorText.startsWith('}') && !hasOperator) return { isTypingClosingBrace: true, variableValue };
    if (cursorOffset > macroLength && !hasOperator) return { isTypingClosingBrace: true, variableValue };
    if (cursorOffset > macroLength && hasOperator) return { isTypingClosingBrace: true, variableValue };
    if (cursorOffset >= macroLength && hasOperator && !operatorNeedsValue) return { isTypingClosingBrace: true, variableValue };
    if (cursorOffset >= macroLength && !hasOperator && variableName.length > 0) return { isTypingClosingBrace: true, variableValue };
    if (operatorNeedsValue && variableValue.length > 0 && variableValue.endsWith('}')) return { isTypingClosingBrace: true, variableValue: variableValue.slice(0, -1) };
    if (operatorNeedsValue && cursorOffset >= macroLength && variableValue.length > 0) return { isTypingClosingBrace: true, variableValue };
    return { isTypingClosingBrace: false, variableValue };
}

function determineCursorContext({ cursorOffset, prefixEnd, variableNameEnd, variableName, variableOperator, hasInvalidTrailingChars, isTypingClosingBrace, variableOperatorEnd, operatorNeedsValue }: any) {
    if (cursorOffset < prefixEnd) return { isTypingVariableName: false, isTypingOperator: false, isTypingValue: false };
    if (cursorOffset <= variableNameEnd) return { isTypingVariableName: true, isTypingOperator: false, isTypingValue: false };
    if (variableName.length > 0 && !variableOperator && !hasInvalidTrailingChars && !isTypingClosingBrace) return { isTypingVariableName: false, isTypingOperator: true, isTypingValue: false };
    if (variableName.length > 0 && variableOperator && isShortOperatorPrefix(variableOperator) && cursorOffset <= variableOperatorEnd) return { isTypingVariableName: false, isTypingOperator: true, isTypingValue: false };
    if (operatorNeedsValue) return { isTypingVariableName: false, isTypingOperator: false, isTypingValue: true };
    return { isTypingVariableName: false, isTypingOperator: false, isTypingValue: false };
}

/**
 * Parse the variable prefix and name from macro text at the given offset.
 * @returns {{variablePrefix:'.'|'$'|null, variableName:string, variableNameEnd:number, cursor:number}}
 */
function parseShorthandName(macroText: any, i: any) {
    const remainingAfterFlags = macroText.slice(i);
    if (!remainingAfterFlags.startsWith('.') && !remainingAfterFlags.startsWith('$')) {
        return { variablePrefix: null, variableName: '', variableNameEnd: i, cursor: i };
    }
    const variablePrefix = /** @type {'.'|'$'} */ (remainingAfterFlags[0]);
    i++; // Move past the prefix
    // Variable names: start with letter, can have hyphens inside, must not end with hyphen
    const varNameMatch = macroText.slice(i).match(VARIABLE_SHORTHAND_NAME_PATTERN);
    let variableName = '';
    if (varNameMatch) {
        variableName = varNameMatch[0];
        i += variableName.length;
    }
    return { variablePrefix, variableName, variableNameEnd: i, cursor: i };
}

/**
 * Parse the operator and (when required) its value after a variable name.
 */
function parseShorthandOperator(macroText: any, i: any) {
    while (i < macroText.length && /\s/.test(macroText[i])) i++;
    const operatorText = macroText.slice(i);
    const operatorMatch = detectOperator(operatorText);
    const variableOperator = operatorMatch.operator;
    i += operatorMatch.consumed;
    const variableOperatorEnd = i;
    const operatorDef = variableOperator ? VariableOperatorDefinitions.get(variableOperator) : null;
    const operatorNeedsValue = operatorDef?.needsValue ?? false;
    let variableValue = '';
    if (operatorNeedsValue) {
        while (i < macroText.length && /\s/.test(macroText[i])) i++;
        variableValue = macroText.slice(i).trimEnd();
    }
    return {
        operatorText,
        variableOperator,
        variableOperatorEnd,
        partialOperator: operatorMatch.partial,
        hasInvalidTrailingChars: operatorMatch.invalidTrailingChars.length > 0,
        invalidTrailingChars: operatorMatch.invalidTrailingChars,
        operatorNeedsValue,
        variableValue,
        cursor: i,
    };
}

/**
 * Build the context object returned for variable shorthand input.
 */
function buildShorthandContext({ macroText, cursorOffset, flags, currentFlag, variablePrefix, variableName, variableNameEnd, variableOperator, variableOperatorEnd, variableValue, partialOperator, invalidTrailingChars, hasInvalidTrailingChars, operatorNeedsValue, operatorText }: any) {
    const brace = detectClosingBrace({
        operatorText,
        cursorOffset,
        hasOperator: Boolean(variableOperator),
        operatorNeedsValue,
        macroLength: macroText.length,
        variableName,
        variableValue,
    });
    const isTypingClosingBrace = brace.isTypingClosingBrace;
    variableValue = brace.variableValue;
    const prefixEnd = (macroText.indexOf(variablePrefix) ?? 0) + 1;
    const cursorContext = determineCursorContext({
        cursorOffset,
        prefixEnd,
        variableNameEnd,
        variableName,
        variableOperator,
        hasInvalidTrailingChars,
        isTypingClosingBrace,
        variableOperatorEnd,
        operatorNeedsValue,
    });
    const isOperatorComplete = (variableOperator === '++' || variableOperator === '--');
    return {
        fullText: macroText,
        cursorOffset,
        paddingBefore: macroText.match(/^\s+/)?.[0] ?? '',
        identifier: '',
        identifierStart: -1,
        isInFlagsArea: false,
        flags,
        currentFlag,
        args: [],
        currentArgIndex: -1,
        isTypingSeparator: false,
        isTypingClosingBrace,
        hasSpaceAfterIdentifier: false,
        hasSpaceArgContent: false,
        separatorCount: 0,
        isVariableShorthand: true,
        variablePrefix,
        variableName,
        variableNameEnd,
        variableOperator,
        variableOperatorEnd,
        variableValue,
        isTypingVariableName: cursorContext.isTypingVariableName,
        isTypingOperator: cursorContext.isTypingOperator,
        isTypingValue: cursorContext.isTypingValue,
        isOperatorComplete,
        hasInvalidTrailingChars,
        invalidTrailingChars,
        partialOperator,
    };
}

/**
 * Parse variable-shorthand context when the text begins with `.` or `$`.
 * @returns {MacroAutoCompleteContext|null}
 */
function parseVariableShorthand(macroText: any, cursorOffset: any, i: any, flags: any, currentFlag: any) {
    const name = parseShorthandName(macroText, i);
    if (!name.variablePrefix) return null;
    const operator = parseShorthandOperator(macroText, name.cursor);
    return buildShorthandContext({
        macroText,
        cursorOffset,
        flags,
        currentFlag,
        variablePrefix: name.variablePrefix,
        variableName: name.variableName,
        variableNameEnd: name.variableNameEnd,
        variableOperator: operator.variableOperator,
        variableOperatorEnd: operator.variableOperatorEnd,
        variableValue: operator.variableValue,
        partialOperator: operator.partialOperator,
        invalidTrailingChars: operator.invalidTrailingChars,
        hasInvalidTrailingChars: operator.hasInvalidTrailingChars,
        operatorNeedsValue: operator.operatorNeedsValue,
        operatorText: operator.operatorText,
    });
}

/**
 * Split macro text into parts, respecting nested macros and `::` separators.
 */
function parseMacroParts(macroText: any, i: any, cursorOffset: any) {
    const remainingText = macroText.slice(i);
    /** @type {{text:string,start:number,end:number}[]} */
    const parts = [];
    /** @type {{start:number,end:number}[]} */
    const separatorPositions = [];
    let currentPart = '';
    let partStart = i;
    let j = 0;
    let nestedDepth = 0;
    let hasSeenSeparator = false;
    let brokeEarly = false;
    while (j < remainingText.length) {
        if (!hasSeenSeparator && nestedDepth === 0 && (remainingText[j] === '\n' || remainingText[j] === '\r')) {
            brokeEarly = true;
            break;
        }
        if (remainingText[j] === '{' && remainingText[j + 1] === '{') {
            nestedDepth++;
            currentPart += '{{';
            j += 2;
            continue;
        }
        if (remainingText[j] === '}' && remainingText[j + 1] === '}') {
            nestedDepth = Math.max(0, nestedDepth - 1);
            currentPart += '}}';
            j += 2;
            continue;
        }
        if (nestedDepth === 0 && remainingText[j] === ':' && remainingText[j + 1] === ':') {
            parts.push({ text: currentPart, start: partStart, end: i + j });
            separatorPositions.push({ start: i + j, end: i + j + 2 });
            currentPart = '';
            j += 2;
            partStart = i + j;
            hasSeenSeparator = true;
        } else {
            currentPart += remainingText[j];
            j++;
        }
    }
    const lastPartEnd = brokeEarly ? i + j : macroText.length;
    if (!brokeEarly || cursorOffset <= lastPartEnd) {
        parts.push({ text: currentPart, start: partStart, end: lastPartEnd });
    }
    return { parts, separatorPositions };
}

/**
 * Split the first part into identifier and space-separated argument.
 */
function resolveIdentifier(parts: any, i: any, separatorPositions: any) {
    const identifierStartPos = parts[0]?.start ?? i;
    const firstPartText = parts[0]?.text || '';
    const trimmedFirstPart = firstPartText.trimStart();
    const firstSpaceInIdentifier = trimmedFirstPart.search(/\s/);
    let identifierOnly;
    let spaceArgText = '';
    let hasSpaceAfterIdentifier = false;
    if (firstSpaceInIdentifier > 0 && separatorPositions.length === 0) {
        identifierOnly = trimmedFirstPart.slice(0, firstSpaceInIdentifier);
        const afterIdentifier = trimmedFirstPart.slice(firstSpaceInIdentifier);
        const contentAfterSpace = afterIdentifier.trimStart();
        hasSpaceAfterIdentifier = afterIdentifier.length > 0;
        if (contentAfterSpace.length > 0 && !contentAfterSpace.startsWith(':')) {
            spaceArgText = contentAfterSpace;
        }
    } else {
        identifierOnly = trimmedFirstPart.trimEnd();
    }
    const identifierEndPos = identifierStartPos + (firstPartText.length - firstPartText.trimStart().length) + identifierOnly.length;
    return { identifierStartPos, identifierOnly, spaceArgText, hasSpaceAfterIdentifier, identifierEndPos };
}

function resolveCurrentArgIndex(separatorPositions: any, cursorOffset: any, spaceArgText: any, hasSpaceAfterIdentifier: any, identifierEndPos: any, isTypingSeparator: any) {
    let currentArgIndex = -1;
    if (separatorPositions.length > 0) {
        for (let sepIdx = 0; sepIdx < separatorPositions.length; sepIdx++) {
            if (cursorOffset >= separatorPositions[sepIdx].end) currentArgIndex = sepIdx;
        }
    } else if (spaceArgText.length > 0 || (hasSpaceAfterIdentifier && cursorOffset > identifierEndPos)) {
        currentArgIndex = 0;
    }
    if (isTypingSeparator) currentArgIndex = -1;
    return currentArgIndex;
}

export function parseMacroContext(macroText: any, cursorOffset: any) {
    const { i: flagsEnd, flags, flagEndPositions } = parseFlags(macroText);
    const currentFlag = getCurrentFlag(flags, flagEndPositions, cursorOffset);
    const shorthand = parseVariableShorthand(macroText, cursorOffset, flagsEnd, flags, currentFlag);
    if (shorthand) return shorthand;
    const i = flagsEnd;
    const { parts, separatorPositions } = parseMacroParts(macroText, i, cursorOffset);
    const identifierStartPos = parts[0]?.start ?? i;
    const isInFlagsArea = cursorOffset <= identifierStartPos;
    const isTypingSeparator = remainingTextHasSeparator(macroText, cursorOffset, identifierStartPos);
    const { identifierOnly, spaceArgText, hasSpaceAfterIdentifier, identifierEndPos } = resolveIdentifier(parts, i, separatorPositions);
    const currentArgIndex = resolveCurrentArgIndex(separatorPositions, cursorOffset, spaceArgText, hasSpaceAfterIdentifier, identifierEndPos, isTypingSeparator);
    let cleanIdentifier = identifierOnly.replace(/:+$/, '');
    let isTypingClosingBrace = false;
    if (separatorPositions.length === 0 && !hasSpaceAfterIdentifier && cleanIdentifier.endsWith('}')) {
        cleanIdentifier = cleanIdentifier.slice(0, -1);
        isTypingClosingBrace = true;
    }
    let args = parts.slice(1).map(p => p.text.trim());
    if (spaceArgText.length > 0) args = [spaceArgText, ...args];
    return {
        fullText: macroText,
        cursorOffset,
        paddingBefore: macroText.match(/^\s+/)?.[0] ?? '',
        identifier: cleanIdentifier,
        identifierStart: identifierStartPos,
        isInFlagsArea,
        flags,
        currentFlag,
        args,
        currentArgIndex,
        isTypingSeparator,
        isTypingClosingBrace,
        hasSpaceAfterIdentifier,
        hasSpaceArgContent: spaceArgText.length > 0,
        separatorCount: separatorPositions.length,
        isVariableShorthand: false,
        variablePrefix: null,
        variableName: '',
        variableNameEnd: null,
        variableOperator: null,
        variableOperatorEnd: null,
        variableValue: '',
        isTypingVariableName: false,
        isTypingOperator: false,
        isTypingValue: false,
    };
}

function remainingTextHasSeparator(macroText: any, cursorOffset: any, identifierStartPos: any) {
    return macroText.length > 0 &&
        cursorOffset > identifierStartPos &&
        macroText[cursorOffset - 1] === ':' &&
        macroText[cursorOffset] !== ':' &&
        (cursorOffset < 2 || macroText[cursorOffset - 2] !== ':');
}
