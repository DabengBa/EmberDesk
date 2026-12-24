// Pure info-block text for the regex editor's find-regex hint.
import { regexFromString, toSafeString } from '../utils/string.ts';
import { t } from '../i18n/index.ts';

export function editorInfoFor(draft: { findRegex?: unknown } | null | undefined): string {
    const findRegex = toSafeString(draft?.findRegex ?? '');
    if (!findRegex) return t`Find Regex is empty`;
    try {
        const regex = regexFromString(findRegex);
        if (!regex) return t`Invalid Find Regex`;
        const flags = [regex.flags.includes('g') ? t`Applies to all matches` : t`Applies to the first match`,
            regex.flags.includes('i') ? t`Case insensitive` : t`Case sensitive`];
        return flags.join('. ');
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}
