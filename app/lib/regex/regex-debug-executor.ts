/** Regex debugger replacement rendering and step execution, kept apart from the panel controller. */
import { escapeHtml, regexFromString } from '../utils/string.ts';

export interface RegexDebugResult {
    output: string;
    highlightedOutput: string;
    error: string | null;
    charsCaptured: number;
    charsAdded: number;
    charsRemoved: number;
}

/**
 * Builds an HTML string for a replacement, highlighting literal parts in green
 * and keeping back-referenced parts plain.
 */
function buildReplacementHtml(match: RegExpMatchArray, pattern: string): string {
    const container = document.createDocumentFragment();
    let lastIndex = 0;
    const backrefRegex = /\$\$|\$&|\$`|\$'|\$(\d{1,2})/g;
    const matchInput = match.input ?? '';
    const matchIndex = match.index ?? 0;

    let reMatch: RegExpExecArray | null;
    while ((reMatch = backrefRegex.exec(pattern)) !== null) {
        // Part of the pattern before the back-reference is a literal.
        const literalPart = pattern.substring(lastIndex, reMatch.index);
        if (literalPart) {
            const mark = document.createElement('mark');
            mark.className = 'green_hl';
            mark.innerText = literalPart;
            container.appendChild(mark);
        }

        const backref = reMatch[0];
        if (backref === '$$') {
            container.appendChild(document.createTextNode('$'));
        } else if (backref === '$&') {
            const mark = document.createElement('mark');
            mark.className = 'yellow_hl';
            mark.innerText = match[0];
            container.appendChild(mark);
        } else if (backref === '$`') {
            container.appendChild(document.createTextNode(matchInput.substring(0, matchIndex)));
        } else if (backref === '$\'') {
            container.appendChild(document.createTextNode(matchInput.substring(matchIndex + match[0].length)));
        } else { // It's a numbered capture group, $n.
            const groupIndex = parseInt(reMatch[1], 10);
            if (groupIndex > 0 && groupIndex < match.length && match[groupIndex] !== undefined) {
                const mark = document.createElement('mark');
                mark.className = 'yellow_hl';
                mark.innerText = match[groupIndex];
                container.appendChild(mark);
            } else {
                // Not a valid group index, treat it as a literal.
                const mark = document.createElement('mark');
                mark.className = 'green_hl';
                mark.innerText = backref;
                container.appendChild(mark);
            }
        }
        lastIndex = backrefRegex.lastIndex;
    }

    // The final part of the pattern after the last back-reference.
    const finalLiteralPart = pattern.substring(lastIndex);
    if (finalLiteralPart) {
        const mark = document.createElement('mark');
        mark.className = 'green_hl';
        mark.innerText = finalLiteralPart;
        container.appendChild(mark);
    }

    // To get the HTML content, we need a temporary parent element.
    const tempDiv = document.createElement('div');
    tempDiv.appendChild(container);
    return tempDiv.innerHTML;
}

const BACKREF_PATTERN = /\$\$|\$&|\$`|\$'|\$(\d{1,2})/g;

function replacementStats(match: RegExpMatchArray, pattern: string): { added: number; kept: number; plain: string } {
    let added = 0;
    let kept = 0;
    let plain = '';
    let last = 0;
    let reMatch: RegExpExecArray | null;
    const matchInput = match.input ?? '';
    const matchIndex = match.index ?? 0;
    BACKREF_PATTERN.lastIndex = 0;
    while ((reMatch = BACKREF_PATTERN.exec(pattern)) !== null) {
        const literal = pattern.substring(last, reMatch.index);
        added += literal.length;
        plain += literal;
        const backref = reMatch[0];
        if (backref === '$$') {
            plain += '$';
        } else if (backref === '$&') {
            const keptText = match[0] || '';
            kept += keptText.length;
            plain += keptText;
        } else if (backref === '$`') {
            const part = matchInput.substring(0, matchIndex);
            kept += part.length;
            plain += part;
        } else if (backref === '$\'') {
            const part = matchInput.substring(matchIndex + match[0].length);
            kept += part.length;
            plain += part;
        } else {
            const groupIndex = parseInt(reMatch[1], 10);
            if (groupIndex > 0 && groupIndex < match.length && match[groupIndex] !== undefined) {
                kept += match[groupIndex].length;
                plain += match[groupIndex];
            }
        }
        last = BACKREF_PATTERN.lastIndex;
    }
    const trailing = pattern.substring(last);
    added += trailing.length;
    plain += trailing;
    return { added, kept, plain };
}

function compileDebugRegex(findRegex: string): RegExp {
    const originalRegex = regexFromString(findRegex);
    if (!originalRegex) throw new Error('Invalid regex string');
    return new RegExp(originalRegex.source, originalRegex.flags.includes('g') ? originalRegex.flags : originalRegex.flags + 'g');
}

function emptyResult(text: string, error: string | null): RegexDebugResult {
    return { output: text, highlightedOutput: text, error, charsCaptured: 0, charsAdded: 0, charsRemoved: 0 };
}

function debugMatch(
    match: RegExpMatchArray,
    pattern: string,
    text: string,
    lastIndex: number,
    totals: { captured: number; added: number; removed: number },
): { output: string; highlightedOutput: string; lastIndex: number } {
    const original = match[0];
    const matchIndex = match.index ?? 0;
    totals.captured += original.length;
    const preceding = text.substring(lastIndex, matchIndex);
    const stats = replacementStats(match, pattern);
    totals.added += stats.added;
    totals.removed += original.length - stats.kept;
    const html = `<mark class='red_hl'>${escapeHtml(original)}</mark> → ${buildReplacementHtml(match, pattern)}`;
    return { output: preceding + stats.plain, highlightedOutput: escapeHtml(preceding) + html, lastIndex: matchIndex + original.length };
}

export function executeRegexScriptForDebugging(
    script: { findRegex: string; replaceString: string },
    text: string,
): RegexDebugResult {
    let globalRegex: RegExp;
    try {
        globalRegex = compileDebugRegex(script.findRegex);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return emptyResult(text, `Compile error: ${message}`);
    }

    const matches = [...text.matchAll(globalRegex)];
    if (matches.length === 0) {
        return { output: text, highlightedOutput: escapeHtml(text), error: null, charsCaptured: 0, charsAdded: 0, charsRemoved: 0 };
    }

    let outputText = '';
    let highlightedOutput = '';
    let lastIndex = 0;
    const totals = { captured: 0, added: 0, removed: 0 };

    try {
        for (const match of matches) {
            const step = debugMatch(match, script.replaceString, text, lastIndex, totals);
            outputText += step.output;
            highlightedOutput += step.highlightedOutput;
            lastIndex = step.lastIndex;
        }
        const trailing = text.substring(lastIndex);
        outputText += trailing;
        highlightedOutput += escapeHtml(trailing);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
            output: text,
            highlightedOutput: escapeHtml(text),
            error: `Replace error: ${message}`,
            charsCaptured: totals.captured,
            charsAdded: totals.added,
            charsRemoved: totals.removed,
        };
    }

    return { output: outputText, highlightedOutput, error: null, charsCaptured: totals.captured, charsAdded: totals.added, charsRemoved: totals.removed };
}
