import type { Matcher } from './character-text-replace-service-types.ts';
import { toSafeString } from '../object-utils.ts';

const MAX_SAMPLE_COUNT = 3;
const SAMPLE_CONTEXT_RADIUS = 40;
const SAMPLE_MARK_OPEN = '「';
const SAMPLE_MARK_CLOSE = '」';
const UNICODE_WORD_BOUNDARY_OPEN = String.raw`(?<![\p{L}\p{N}_])`;
const UNICODE_WORD_BOUNDARY_CLOSE = String.raw`(?![\p{L}\p{N}_])`;

function escapeRegExp(text: string) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Compiles the user's find/replace into a RegExp + replacement-string pair.
 * Literal mode escapes metacharacters in the query and '$' in the replacement;
 * regex mode keeps JS `$`/`$1` semantics in the replacement.
 * @param {string} query Find text (literal or regex source)
 * @param {string} replacement Replacement text
 * @param {{caseSensitive?: boolean, wholeWord?: boolean, regex?: boolean}} options
 * @returns {{ ok: true, pattern: RegExp, replacer: string } | { ok: false, reason: string }}
 */
export function buildTextMatcher(query: string, replacement: string, options: { caseSensitive?: boolean; wholeWord?: boolean; regex?: boolean } = {}): ({ ok: true } & Matcher) | { ok: false; reason: string } {
    const rawQuery = String(query ?? '');
    if (!rawQuery.length) {
        return { ok: false, reason: 'empty_query' };
    }

    const { caseSensitive = false, wholeWord = false, regex = false } = options;
    let source = regex ? rawQuery : escapeRegExp(rawQuery);
    if (wholeWord) {
        source = `${UNICODE_WORD_BOUNDARY_OPEN}(?:${source})${UNICODE_WORD_BOUNDARY_CLOSE}`;
    }

    let pattern;
    try {
        pattern = new RegExp(source, `gu${caseSensitive ? '' : 'i'}`);
    } catch (error) {
        return { ok: false, reason: `invalid_regex: ${toSafeString((error as { message?: unknown } | null)?.message ?? error ?? '')}` };
    }

    const replacer = regex ? String(replacement ?? '') : String(replacement ?? '').replaceAll('$', '$$$$');
    return { ok: true, pattern, replacer };
}

function buildSampleContext(text: string, matchIndex: number, matchLength: number) {
    const start = Math.max(0, matchIndex - SAMPLE_CONTEXT_RADIUS);
    const end = Math.min(text.length, matchIndex + matchLength + SAMPLE_CONTEXT_RADIUS);
    return {
        prefix: text.slice(start, matchIndex),
        suffix: text.slice(matchIndex + matchLength, end),
        leadingEllipsis: start > 0 ? '…' : '',
        trailingEllipsis: end < text.length ? '…' : '',
    };
}

/**
 * Replaces all matches in a single string, returning the new string plus
 * occurrence count and a few before/after context samples.
 * @param {string} value
 * @param {{ pattern: RegExp, replacer: string }} matcher
 * @param {number} [maxSamples]
 */
export function replaceInString(value: unknown, matcher: Matcher, maxSamples = MAX_SAMPLE_COUNT) {
    const text = toSafeString(value ?? '');
    const matches = [...text.matchAll(matcher.pattern)];
    if (!matches.length) {
        return { value: text, occurrences: 0, samples: [] };
    }

    // Keep the original input for lookarounds, anchors and JS replacement
    // tokens such as $`/$'. Sticky matching limits this to the sampled hit.
    const singlePattern = new RegExp(matcher.pattern.source, matcher.pattern.flags.replace(/[gy]/g, '') + 'y');
    const samples = matches.slice(0, maxSamples).map((match) => {
        const index = match.index ?? 0;
        const context = buildSampleContext(text, index, match[0].length);
        singlePattern.lastIndex = index;
        const replaced = text.replace(singlePattern, matcher.replacer);
        const replacedSpan = replaced.slice(index, replaced.length - (text.length - index - match[0].length));
        const prefix = context.leadingEllipsis + context.prefix;
        const suffix = context.suffix + context.trailingEllipsis;
        return {
            before: `${prefix}${SAMPLE_MARK_OPEN}${match[0]}${SAMPLE_MARK_CLOSE}${suffix}`,
            after: `${prefix}${SAMPLE_MARK_OPEN}${replacedSpan}${SAMPLE_MARK_CLOSE}${suffix}`,
            diff: { prefix, removed: match[0], inserted: replacedSpan, suffix },
        };
    });

    return {
        value: text.replace(matcher.pattern, matcher.replacer),
        occurrences: matches.length,
        samples,
    };
}
