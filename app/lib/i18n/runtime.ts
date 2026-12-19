import { applyI18nTranslations, parseI18nAttributeSpecs } from './data.ts';
import {
    DEFAULT_UI_LOCALE,
    UI_LOCALE_STORAGE_KEY,
    readStoredUiLocale,
    resolveUiLocale,
} from './ui-locale.ts';

const storageKey = UI_LOCALE_STORAGE_KEY;
const langs = [
    { lang: 'zh-cn', display: '简体中文' },
    { lang: 'en', display: 'English' },
] as const;

// English ships no resource (source text is the English copy), so only the
// non-English locales are reachable here.
const localeResources: Record<string, () => Promise<{ default?: Record<string, string> } | Record<string, string>>> = {
    'zh-cn': () => import('../../../public/locales/zh-cn.json'),
};

let localeFile: string = readStoredUiLocale();
let localeData: Record<string, string> | undefined;
let trackMissingDynamicTranslate: Set<string> | null = null;
let observer: MutationObserver | null = null;

export const getCurrentLocale = (): string => localeFile;

/**
 * Persists the UI language and reloads so the whole surface re-initializes
 * against the same locale data.
 */
export function chooseLocale(language: string): void {
    localStorage.setItem(storageKey, resolveUiLocale(language));
    location.reload();
}

/**
 * Adds additional localization data to the current locale file.
 */
export function addLocaleData(localeId: string, data: Record<string, string>): void {
    if (!localeData) {
        console.warn('Localization data not loaded yet. Additional data will not be added.');
        return;
    }

    if (localeId !== localeFile) {
        console.debug('Ignoring addLocaleData call for different locale', localeId);
        return;
    }

    for (const [key, value] of Object.entries(data)) {
        if (!Object.hasOwn(localeData, key)) {
            localeData[key] = value;
        }
    }
}

function translateElement(element: Element): void {
    applyI18nTranslations(element, element.getAttribute('data-i18n'), localeData);
}

function ensureObserver(): MutationObserver | null {
    if (observer || typeof MutationObserver === 'undefined') {
        return observer;
    }
    observer = new MutationObserver(mutations => {
        mutations.forEach(mutation => {
            mutation.addedNodes.forEach(node => {
                if (node.nodeType === Node.ELEMENT_NODE && node instanceof Element) {
                    if (node.hasAttribute('data-i18n')) {
                        translateElement(node);
                    }
                    node.querySelectorAll('[data-i18n]').forEach(element => {
                        translateElement(element);
                    });
                }
            });
            if (mutation.attributeName === 'data-i18n' && mutation.target instanceof Element) {
                translateElement(mutation.target);
            }
        });
    });
    return observer;
}

/**
 * Translates a template string with indexed placeholders.
 */
export function t(strings: TemplateStringsArray, ...values: unknown[]): string {
    const str = strings.reduce(
        (result, string, i) => result + string + (values[i] !== undefined ? `\${${i}}` : ''),
        '',
    );
    const translatedStr = translate(str);

    return translatedStr.replace(/\$\{(\d+)\}/g, (match, index) => (
        values[Number(index)] !== undefined ? String(values[Number(index)]) : match
    ));
}

/**
 * Translates a given key or text. Falls back to source text when unavailable.
 */
export function translate(text: string, key: string | null = null): string {
    const translationKey = key || text;
    if (translationKey === null || translationKey === undefined) {
        console.trace('WARN: No translation key provided');
        return '';
    }
    if (trackMissingDynamicTranslate && localeData && !Object.hasOwn(localeData, translationKey)) {
        trackMissingDynamicTranslate.add(translationKey);
    }
    return localeData?.[translationKey] ?? text;
}

function findLang(language: string) {
    const supportedLang = langs.find(x => x.lang === language);
    if (!supportedLang) {
        console.warn(`Unsupported language: ${language}`);
    }
    return supportedLang;
}

async function getLocaleData(language: string): Promise<Record<string, string>> {
    const supportedLang = findLang(language);
    if (!supportedLang) {
        return {};
    }

    const data = await fetch(`/locales/${language}.json`).then(response => {
        if (!response.ok) {
            console.warn(`Locale data not found at /locales/${language}.json; falling back to source text.`);
            return {};
        }
        return response.json() as Promise<Record<string, string>>;
    });

    return data;
}

function isSupportedLocale(locale: string | null = null): boolean {
    return !!findLang(locale || localeFile);
}

async function getMissingTranslations(): Promise<void> {
    const missingData: Array<{ key: string; language: string; value: string }> = [];

    if (trackMissingDynamicTranslate) {
        missingData.push(...Array.from(trackMissingDynamicTranslate).map(key => ({ key, language: localeFile, value: key })));
    }

    for (const language of langs) {
        const data = await getLocaleData(language.lang);
        document.querySelectorAll('[data-i18n]').forEach(element => {
            for (const entry of parseI18nAttributeSpecs(element.getAttribute('data-i18n'))) {
                const localizedValue = data?.[entry.key];
                if (localizedValue || localizedValue === '') {
                    continue;
                }

                if (entry.attributes.length > 0) {
                    const fallbackAttribute = entry.attributes.find(attribute => element.hasAttribute(attribute)) ?? entry.attributes[0];
                    missingData.push({ key: entry.raw, language: language.lang, value: String(element.getAttribute(fallbackAttribute) ?? '') });
                    continue;
                }

                missingData.push({ key: entry.raw, language: language.lang, value: (element.textContent ?? '').trim() });
            }
        });
    }

    const uniqueMissingData: Array<{ key: string; language: string; value: string }> = [];
    for (const { key, language, value } of missingData) {
        if (!uniqueMissingData.some(x => x.key === key && x.language === language && x.value === value)) {
            uniqueMissingData.push({ key, language, value });
        }
    }

    uniqueMissingData.sort((a, b) => a.language.localeCompare(b.language) || a.key.localeCompare(b.key));
    const missingDataMap = Object.fromEntries(uniqueMissingData.map(({ key, value }) => [key, value]));

    console.log(`Missing Translations (${uniqueMissingData.length}):`);
    console.table(uniqueMissingData);
    console.log(`Full map of missing data (${Object.keys(missingDataMap).length}):`);
    console.log(missingDataMap);

    if (trackMissingDynamicTranslate) {
        const trackMissingDynamicTranslateMap = Object.fromEntries(Array.from(trackMissingDynamicTranslate).map(key => [key, key]));
        console.log(`Dynamic translations missing (${Object.keys(trackMissingDynamicTranslateMap).length}):`);
        console.log(trackMissingDynamicTranslateMap);
    }

    const { default: toastr } = await import('../../compat/workspace-notifications.js');
    toastr.success(`Found ${uniqueMissingData.length} missing translations. See browser console for details.`);
}

/**
 * Applies localization to a given root element or HTML string.
 */
export function applyLocale(): void;
export function applyLocale(root: string): string;
export function applyLocale<T extends Document | DocumentFragment | Element>(root: T): T | string | void;
export function applyLocale<T extends Document | DocumentFragment | Element | string>(root: T = document as T): T | string | void {
    if (!localeData) {
        return root;
    }

    const parsedRoot: Document | DocumentFragment | Element = typeof root === 'string'
        ? new DOMParser().parseFromString(root, 'text/html')
        : root;

    parsedRoot.querySelectorAll('[data-i18n]').forEach(translateElement);

    if (root !== document) {
        return typeof root === 'string' || root instanceof Document
            ? (parsedRoot as Document).body.innerHTML
            : root;
    }

    // React surfaces subscribe to this event to re-render programmatic strings,
    // so it must fire even when the active locale has no translation data.
    document.dispatchEvent(new CustomEvent('i18n:applied'));
}

/**
 * Installs the locale contract for standalone bundles (/login, /setup, /settings)
 * that do not call `initLocales()`.
 */
export async function initializeUiLocale(): Promise<void> {
    localeFile = readStoredUiLocale();
    const load = localeResources[localeFile];
    if (!load) {
        localeData = undefined;
        return;
    }

    try {
        const module = await load();
        localeData = (module as { default?: Record<string, string> }).default ?? (module as Record<string, string>);
    } catch {
        console.warn(`Locale data for ${localeFile} could not be loaded; falling back to source text.`);
        localeData = undefined;
    }
}

export interface InitLocalesOptions {
    registerDebugFunction?: (id: string, name: string, description: string, callback: () => unknown) => void;
}

export async function initLocales(options?: InitLocalesOptions): Promise<void> {
    localeFile = readStoredUiLocale();
    localeData = await getLocaleData(localeFile);
    document.documentElement.lang = localeFile;
    applyLocale();

    ensureObserver()?.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-i18n'],
    });

    if (typeof localStorage !== 'undefined' && localStorage.getItem('trackDynamicTranslate') === 'true' && isSupportedLocale()) {
        trackMissingDynamicTranslate = new Set();
    }

    const registerDebug = options?.registerDebugFunction;
    if (registerDebug) {
        registerDebug(
            'getMissingTranslations',
            'Get missing translations',
            'Detects missing localization data in the current locale and dumps the data into the browser console.',
            getMissingTranslations,
        );
        registerDebug(
            'trackDynamicTranslate',
            'Track dynamic translation',
            'Toggles tracking of dynamic translations, which will be dumped into the missing translations translations too. '
            + 'This includes things translated via the t`...` function and translate(). It will only track strings translated <b>after</b> this is toggled on, '
            + 'and when they actually pop up, so refreshing the page and opening popups, etc, is needed.',
            async () => {
                const isTracking = localStorage.getItem('trackDynamicTranslate') !== 'true';
                localStorage.setItem('trackDynamicTranslate', isTracking ? 'true' : 'false');
                const { default: toastr } = await import('../../compat/workspace-notifications.js');
                if (isTracking) {
                    trackMissingDynamicTranslate = new Set();
                    toastr.success('Dynamic translation tracking enabled.');
                } else {
                    trackMissingDynamicTranslate = null;
                    toastr.info('Dynamic translation tracking disabled.');
                }
            },
        );
        registerDebug('applyLocale', 'Apply locale', 'Reapplies the currently selected locale to the page.', () => applyLocale());
    }
}

/** Test hook: restore the uninitialized locale state. */
export function resetI18nForTests(): void {
    observer?.disconnect();
    observer = null;
    localeData = undefined;
    localeFile = DEFAULT_UI_LOCALE;
    trackMissingDynamicTranslate = null;
}
