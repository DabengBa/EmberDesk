/**
 * Linear O(n) single-pass scanner that extracts Handlebars-style `{{bias "..."}}`
 * and `{{bias '...'}}` macro values without ReDoS risk. Skips escaped mustaches
 * (`\{{...}}`) and Handlebars comments (`{{!-- ... --}}` / `{{! ... }}`).
 *
 * @param message Message text
 * @returns Message bias extracted from the message (or an empty string if not found)
 */
export function extractMessageBias(message: unknown): string {
    if (!message || typeof message !== 'string') {
        return '';
    }

    const biasMatches: string[] = [];
    const len = message.length;
    let i = 0;

    while (i < len) {
        const openIdx = message.indexOf('{{', i);
        if (openIdx === -1) break;

        // Escaped mustache: odd number of preceding backslashes (e.g., \{{...}})
        let backslashCount = 0;
        for (let b = openIdx - 1; b >= 0 && message[b] === '\\'; b--) {
            backslashCount++;
        }
        if (backslashCount % 2 === 1) {
            i = openIdx + 2;
            continue;
        }

        // Handlebars block comment: {{!-- ... --}}
        if (message.startsWith('{{!--', openIdx)) {
            const endComment = message.indexOf('--}}', openIdx + 5);
            if (endComment === -1) break;
            i = endComment + 4;
            continue;
        }

        // Handlebars inline comment: {{! ... }}
        if (message[openIdx + 2] === '!') {
            const endComment = message.indexOf('}}', openIdx + 3);
            if (endComment === -1) break;
            i = endComment + 2;
            continue;
        }

        const isTriple = message[openIdx + 2] === '{';
        let pos = openIdx + (isTriple ? 3 : 2);
        if (message[pos] === '~') pos++;

        // Skip whitespace before helper name
        while (pos < len && /\s/.test(message[pos])) pos++;

        // Match `bias` followed by at least one whitespace character
        if (!message.startsWith('bias', pos)) {
            i = openIdx + 2;
            continue;
        }
        pos += 4;
        if (pos >= len || !/\s/.test(message[pos])) {
            i = openIdx + 2;
            continue;
        }
        while (pos < len && /\s/.test(message[pos])) pos++;

        // Expect a quoted string literal
        const quote = message[pos];
        if (quote !== '"' && quote !== "'") {
            i = openIdx + 2;
            continue;
        }
        pos++;

        let value = '';
        let closed = false;
        while (pos < len) {
            const ch = message[pos];
            if (ch === '\\' && pos + 1 < len) {
                const next = message[pos + 1];
                if (next === quote || next === '\\') {
                    value += next;
                } else {
                    value += ch + next;
                }
                pos += 2;
                continue;
            }
            if (ch === quote) {
                closed = true;
                pos++;
                break;
            }
            value += ch;
            pos++;
        }

        if (!closed) {
            // Unclosed quote cannot form a valid bias macro; advance past this `{{`
            // without re-scanning the tail repeatedly.
            break;
        }

        while (pos < len && /\s/.test(message[pos])) pos++;
        if (message[pos] === '~') pos++;

        const closingDelim = isTriple ? '}}}' : '}}';
        if (message.startsWith(closingDelim, pos)) {
            biasMatches.push(value);
            i = pos + closingDelim.length;
        } else {
            i = pos;
        }
    }

    return biasMatches.length > 0 ? ` ${biasMatches.join(' ')}` : '';
}
