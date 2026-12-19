/**
 * UI locale authority.
 *
 * One storage key, one supported-locale list, one fallback rule.
 */

export const UI_LOCALE_STORAGE_KEY = 'language';
export const DEFAULT_UI_LOCALE = 'zh-cn';

export interface UiLocaleOption {
    id: string;
    label: string;
}

export const uiLocaleOptions: UiLocaleOption[] = [
    { id: 'zh-cn', label: '简体中文' },
    { id: 'en', label: 'English' },
];

/**
 * Resolves a saved language value to a supported locale id. Missing, empty, and
 * unknown values (including languages retired before this contract) fall back
 * to Simplified Chinese.
 */
export function resolveUiLocale(language: string | null | undefined): string {
    const normalized = String(language ?? '').trim().toLowerCase();
    return uiLocaleOptions.some(option => option.id === normalized) ? normalized : DEFAULT_UI_LOCALE;
}

/**
 * Reads the saved UI locale.
 */
export function readStoredUiLocale(): string {
    try {
        return resolveUiLocale(globalThis.localStorage?.getItem(UI_LOCALE_STORAGE_KEY));
    } catch {
        return DEFAULT_UI_LOCALE;
    }
}

/**
 * Maps a resolved UI locale id to a BCP 47 tag suitable for `Intl` formatters.
 */
export function toBcp47Locale(language: string | null | undefined = readStoredUiLocale()): string {
    return resolveUiLocale(language) === 'en' ? 'en-US' : 'zh-CN';
}

/**
 * Formats a Date, epoch timestamp, or date string using the active UI locale.
 */
export function formatLocaleDateTime(
    value: Date | number | string | null | undefined,
    options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
): string {
    if (value === null || value === undefined || value === '') {
        return '';
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
        return typeof value === 'string' ? value : '';
    }
    try {
        return new Intl.DateTimeFormat(toBcp47Locale(), options).format(date);
    } catch {
        return date.toLocaleString(undefined, options);
    }
}

/**
 * Persists the UI language and reloads so every surface re-initializes against
 * the new locale data.
 */
export function setUiLocale(language: string): void {
    (globalThis as unknown as { localStorage: { setItem(k: string, v: string): void } }).localStorage.setItem(UI_LOCALE_STORAGE_KEY, resolveUiLocale(language));
    (globalThis as unknown as { location: { reload(): void } }).location.reload();
}
