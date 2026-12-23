const illegalRe = /[/?<>\\:*|"]/g;
// eslint-disable-next-line no-control-regex
const controlRe = /[\x00-\x1f\x80-\x9f]/g;
const reservedRe = /^\.+$/;
const windowsReservedRe = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
const windowsTrailingRe = /[. ]+$/;

export type SanitizeReplacement = string | ((substring: string) => string);

export type SanitizeOptions = {
    replacement?: SanitizeReplacement;
};

/**
 * Truncates a string so its UTF-8 byte length does not exceed `byteLength` without splitting code points.
 */
function truncateUtf8Bytes(input: string, byteLength: number): string {
    if (Buffer.byteLength(input, 'utf8') <= byteLength) {
        return input;
    }
    let bytes = 0;
    let endIndex = 0;
    for (const char of input) {
        const charBytes = Buffer.byteLength(char, 'utf8');
        if (bytes + charBytes > byteLength) {
            break;
        }
        bytes += charBytes;
        endIndex += char.length;
    }
    return input.slice(0, endIndex);
}

function applyReplacement(value: string, pattern: RegExp, replacement: SanitizeReplacement): string {
    return typeof replacement === 'function'
        ? value.replace(pattern, replacement)
        : value.replace(pattern, () => replacement);
}

function sanitizeInternal(input: string, replacement: SanitizeReplacement): string {
    if (typeof input !== 'string') {
        throw new Error('Input must be string');
    }

    let sanitized = applyReplacement(input, illegalRe, replacement);
    sanitized = applyReplacement(sanitized, controlRe, replacement);
    sanitized = applyReplacement(sanitized, windowsTrailingRe, replacement);
    sanitized = applyReplacement(sanitized, reservedRe, replacement);
    sanitized = applyReplacement(sanitized, windowsReservedRe, replacement);
    sanitized = truncateUtf8Bytes(sanitized, 255);
    sanitized = applyReplacement(sanitized, windowsTrailingRe, replacement);
    sanitized = applyReplacement(sanitized, reservedRe, replacement);
    sanitized = applyReplacement(sanitized, windowsReservedRe, replacement);
    return sanitized;
}

/**
 * Sanitizes a string to be safe for use as a filename across POSIX and Windows filesystems.
 * Matches `sanitize-filename` semantics including UTF-8 255-byte truncation and string/function replacements.
 */
export function sanitizeFilename(input: string, options?: SanitizeOptions): string {
    const replacement: SanitizeReplacement = options?.replacement ?? '';
    const output = sanitizeInternal(input, replacement);
    if (replacement === '') {
        return output;
    }
    return sanitizeInternal(output, '');
}

export default sanitizeFilename;
