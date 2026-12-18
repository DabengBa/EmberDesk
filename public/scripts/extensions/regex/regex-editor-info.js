// Pure info-block text for the regex editor's find-regex hint.
import { regexFromString } from '../../utils.js';
import { t } from '/react/login/workspace/foundation.js';

/**
 * @param {object} draft The current editor draft
 * @returns {string} The hint text
 */
export function editorInfoFor(draft) {
    const findRegex = String(draft?.findRegex ?? '');
    if (!findRegex) return t`Find Regex is empty`;
    try {
        const regex = regexFromString(findRegex);
        if (!regex) return t`Invalid Find Regex`;
        const flags = [regex.flags.includes('g') ? t`Applies to all matches` : t`Applies to the first match`,
            regex.flags.includes('i') ? t`Case insensitive` : t`Case sensitive`];
        return flags.join('. ');
    } catch (error) {
        return error.message;
    }
}
