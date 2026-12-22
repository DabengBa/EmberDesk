const MESSAGE_BIAS_PATTERN = /\{\{~?\s*bias\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*~?\}\}/g;

/**
 * Extracts the contents of bias macros from a message.
 * @param message Message text
 * @returns Message bias extracted from the message (or an empty string if not found)
 */
export function extractMessageBias(message: unknown): string {
    if (!message || typeof message !== 'string') {
        return '';
    }

    const biasMatches: string[] = [];
    for (const match of message.matchAll(MESSAGE_BIAS_PATTERN)) {
        const raw = match[1] ?? match[2] ?? '';
        biasMatches.push(raw.replace(/\\(["'\\])/g, '$1'));
    }

    if (biasMatches.length > 0) {
        return ` ${biasMatches.join(' ')}`;
    }

    return '';
}
