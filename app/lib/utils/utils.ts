import { t, translate } from '../i18n/runtime.ts';
import { delay, escapeHtml, isValidUrl, equalsIgnoreCaseAndAccents, debounce } from './index.ts';
import { getRequestHeaders } from '../request-context.ts';
import toastr from '../notifications.js';
import { applyFontIconPickerPresentation } from '../dom/font-icon-picker-presentation.ts';
import { this_chid, characters, getTagsList, importWorldInfo } from '../characters/workspace-characters.ts';
import { POPUP_RESULT, POPUP_TYPE, Popup } from '../dialogs/popup.ts';
import { requestExternalCharacterImport } from '../characters/external-import.ts';

export { extractDataFromPng } from './utils-png.ts';
export {
    // primitives
    getStringHash,
    setValueByPath,
    deleteValueByPath,
    getOptionId,
    escapeRegex,
    ensurePlainObject,
    clamp,
    isOdd,
    // string
    canUseNegativeLookbehind,
    escapeHtml,
    isValidUrl,
    stringFormat,
    trimSpaces,
    trimToEndSentence,
    countOccurrences,
    isTrueBoolean,
    isFalseBoolean,
    convertValueType,
    regexFromString,
    includesIgnoreCaseAndAccents,
    equalsIgnoreCaseAndAccents,
    uuidv4,
    getUniqueName,
    getFreeName,
    humanFileSize,
    // collections
    shiftUpByOne,
    shiftDownByOne,
    onlyUnique,
    removeFromArray,
    normalizeArray,
    shuffle,
    // async
    debounceMap,
    debounce,
    cancelDebounce,
    throttle,
    delay,
    createTimeout,
    waitUntilCondition,
    Stopwatch,
    // time
    formatTime,
    sortMoments,
    timestampToMoment,
    // files
    getCharaFilename,
    parseJsonFile,
    download,
    isSameFile,
    getFileText,
    getFileBuffer,
    getBase64Async,
    getFileExtension,
    convertTextToBase64,
    isDataURL,
    getImageSizeFromDataURL,
    getVideoDurationFromDataURL,
    getAudioDurationFromDataURL,
    createThumbnail,
    ensureImageFormatSupported,
    saveBase64AsFile,
    getSanitizedFilename,
    // dom
    copyText,
    isElementInViewport,
    flashHighlight,
    shakeElement,
    runAfterAnimation,
    addLongPressEvent,
    loadFileToDocument,
} from './index.ts';

export const localizePagination = function (container: ParentNode) {
    for (const [title, translated] of [['Next page', t`Next page`], ['Previous page', t`Previous page`], ['First page', t`First page`], ['Last page', t`Last page`]]) {
        container.querySelectorAll<HTMLElement>(`[title="${title}"]`).forEach(element => { element.title = translated; });
    }
};

/**
 * Updates selected attribute on pagination size dropdown.
 */
export const paginationDropdownChangeHandler = function (event: { currentTarget: ParentNode }, size: number | string) {
    const dropdown = event.currentTarget.querySelector('select');
    dropdown?.querySelectorAll('[selected]').forEach(option => option.removeAttribute('selected'));
    Array.from(dropdown?.options ?? []).filter(option => option.value === String(size)).forEach(option => option.setAttribute('selected', ''));
};

/**
 * Resets an element's height to its scroll height.
 */
export async function resetScrollHeight(element: HTMLElement) {
    element.style.height = '0px';
    element.style.height = element.scrollHeight + 3 + 'px';
}

/**
 * Sets the height of an element to its scroll height.
 */
export async function initScrollHeight(element: HTMLElement): Promise<void> {
    await delay(1);

    const curHeight = Number(getComputedStyle(element).height.replace('px', ''));
    const curScrollHeight = Number(element.scrollHeight);
    const diff = curScrollHeight - curHeight;

    if (diff < 3) { return; }

    const newHeight = curHeight + diff + 3;
    element.style.height = '';
    element.style.height = `${newHeight}px`;
}

/**
 * Compares elements by their CSS order property. Used for sorting.
 */
export function sortByCssOrder(a: Element, b: Element): number {
    const _a = Number(getComputedStyle(a).order);
    const _b = Number(getComputedStyle(b).order);
    return _a - _b;
}

export type CheckOverwriteOptions = {
    interactive?: boolean;
    actionName?: string;
    deleteAction?: ((existing: string) => unknown) | null;
    contextHtml?: string | null;
    confirmOptions?: Record<string, unknown>;
    confirm?: ((info: { title: string; typeLabel: string; existing: string }) => Promise<unknown> | unknown) | null;
};

/**
 * Confirms if the user wants to overwrite an existing data object if one exists.
 */
export async function checkOverwriteExistingData(
    type: string,
    existingNames: string[],
    name: string,
    { interactive = false, actionName = 'Overwrite', deleteAction = null, contextHtml = null, confirmOptions = {}, confirm = null }: CheckOverwriteOptions = {},
): Promise<boolean> {
    const existing = existingNames.find(x => equalsIgnoreCaseAndAccents(x, name));
    if (!existing) {
        return true;
    }

    const typeLabel = translate(type);
    const actionLabel = translate(actionName);
    const actionLabelLower = actionLabel.toLocaleLowerCase();
    const actionTitle = `${type} ${actionName}`;
    const translatedActionTitle = translate(actionTitle);
    const title = translatedActionTitle === actionTitle ? `${typeLabel} ${actionLabel}` : translatedActionTitle;
    const overwrite = interactive && await (confirm ? confirm({ title, typeLabel, existing }) : Popup.show.confirm(title, `<p>${t`A ${typeLabel} with the same name already exists:`}<br />${escapeHtml(existing)}</p>${contextHtml ?? ''}<p>${t`Do you want to overwrite it?`}</p>`, confirmOptions));
    if (!overwrite) {
        toastr.warning(`${t`${typeLabel} ${actionLabelLower} cancelled. A ${typeLabel} with the same name already exists:`}<br />${escapeHtml(existing)}`, title, { escapeHtml: false });
        return false;
    }

    toastr.info(`${t`Overwriting Existing ${typeLabel}:`}<br />${escapeHtml(existing)}`, title, { escapeHtml: false });

    if (deleteAction) {
        deleteAction(existing);
    }

    return true;
}

/**
 * Imports content from an external URL.
 */
export async function importFromExternalUrl(
    url: string,
    { preserveFileName = null, showDownloadErrors = true }: { preserveFileName?: string | null; showDownloadErrors?: boolean } = {},
) {
    let request: Response;

    if (isValidUrl(url)) {
        console.debug('Custom content import started for URL: ', url);
        request = await fetch('/api/content/importURL', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ url }),
        });
    } else {
        console.debug('Custom content import started for Char UUID: ', url);
        request = await fetch('/api/content/importUUID', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ url }),
        });
    }

    if (!request.ok) {
        if (showDownloadErrors) toastr.error(request.statusText || `HTTP ${request.status}`, 'Custom content import failed');
        console.error('Custom content import failed', request.status, request.statusText);
        return 'failed';
    }

    const data = await request.blob();
    const customContentType = request.headers.get('X-Custom-Content-Type');
    const fileName = request.headers.get('Content-Disposition')?.split('filename=')[1]?.replace(/"/g, '');
    if (!fileName) return 'failed';
    const file = new File([data], fileName, { type: data.type });

    const extraData = new Map<File, string>();
    if (preserveFileName) {
        extraData.set(file, preserveFileName);
    }

    switch (customContentType) {
        case 'character':
            return await requestExternalCharacterImport(file, extraData);
        case 'lorebook': {
            const { status } = await importWorldInfo(file);
            if (status === 'success') return 'lorebook';
            return status === 'cancelled' || status === 'skipped' ? 'skipped' : 'failed';
        }
        default:
            if (showDownloadErrors) toastr.warning('Unknown content type');
            console.error('Unknown content type', customContentType);
            return 'failed';
    }
}

export async function fetchFaFile(name: string): Promise<string[][]> {
    const style = document.createElement('style');
    style.textContent = await (await fetch(`/css/${name}`)).text();
    document.head.append(style);
    const sheet = style.sheet;
    style.remove();
    const icons: string[][] = [];
    const glyphs = new Map<string, string[]>();
    if (!sheet) return icons;
    for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSStyleRule)) continue;
        const names = rule.selectorText.split(/,\s*/)
            .map(selector => /^\.(fa-[\w-]+)(?:::?before)?$/.exec(selector)?.[1])
            .filter((item): item is string => Boolean(item));
        if (!names.length) continue;

        const glyph = rule.style.getPropertyValue('--fa');
        if (glyph) {
            const aliases = glyphs.get(glyph);
            if (aliases) aliases.push(...names);
            else {
                glyphs.set(glyph, names);
                icons.push(names);
            }
        } else if (rule.style.content) {
            icons.push(names);
        }
    }
    return icons;
}

export async function fetchFa(): Promise<string[][]> {
    return [...new Set(await fetchFaFile('fontawesome.min.css'))];
}

export async function showFontAwesomePicker(customList: string[][] | null = null): Promise<string | null> {
    const faList = customList ?? await fetchFa();
    const fas = new Map<string[], HTMLDivElement>();
    const dom = document.createElement('div'); {
        dom.classList.add('faPicker-container');
        const search = document.createElement('div'); {
            search.classList.add('faQuery-container');
            const qry = document.createElement('input'); {
                qry.classList.add('text_pole');
                qry.classList.add('faQuery');
                qry.type = 'search';
                qry.placeholder = 'Filter icons';
                qry.autofocus = true;
                const qryDebounced = debounce(() => {
                    const result = faList.filter(fa => fa.find(className => className.includes(qry.value.toLowerCase())));
                    for (const fa of faList) {
                        const element = fas.get(fa);
                        if (!element) continue;
                        if (!result.includes(fa)) {
                            element.classList.add('hidden');
                        } else {
                            element.classList.remove('hidden');
                        }
                    }
                });
                qry.addEventListener('input', () => qryDebounced());
                search.append(qry);
            }
            dom.append(search);
        }
        const grid = document.createElement('div'); {
            grid.classList.add('faPicker');
            for (const fa of faList) {
                const opt = document.createElement('div'); {
                    fas.set(fa, opt);
                    opt.classList.add('menu_button');
                    opt.classList.add('fa-solid');
                    opt.classList.add(fa[0]);
                    opt.title = fa.map(it => it.slice(3)).join(', ');
                    opt.dataset.result = POPUP_RESULT.AFFIRMATIVE.toString();
                    opt.addEventListener('click', () => value = fa[0]);
                    grid.append(opt);
                }
            }
            dom.append(grid);
        }
    }
    let value = '';
    const picker = new Popup(dom, POPUP_TYPE.TEXT, undefined, { allowVerticalScrolling: true, okButton: 'No Icon', cancelButton: 'Cancel' });
    applyFontIconPickerPresentation(dom, picker.dlg, picker.content);
    await picker.show();
    if (picker.result == POPUP_RESULT.AFFIRMATIVE) {
        return value;
    }
    return null;
}

export type FindCharOptions = {
    name?: string | null;
    allowAvatar?: boolean;
    insensitive?: boolean;
    filteredByTags?: string[] | null;
    preferCurrentChar?: boolean;
    quiet?: boolean;
};

type CharacterLike = {
    name?: string;
    avatar?: string;
    [key: string]: unknown;
};

export function findChar({ name = null, allowAvatar = true, insensitive = true, filteredByTags = null, preferCurrentChar = true, quiet = false }: FindCharOptions = {}) {
    const matches = (char: CharacterLike) => !name || (allowAvatar && char.avatar === name) || (insensitive ? equalsIgnoreCaseAndAccents(String(char.name ?? ''), name) : char.name === name);

    const allCharacters = characters as CharacterLike[];
    let filteredCharacters = allCharacters;
    if (filteredByTags) {
        filteredCharacters = allCharacters.filter(char => {
            const charTags = getTagsList(char.avatar ?? '', false) as Array<{ name?: string }>;
            return filteredByTags.every(tagName => charTags.some(x => x.name == tagName));
        });
    }

    const currentChar = allCharacters[Number(this_chid)];
    const currentChars = filteredCharacters.filter(char => currentChar?.avatar === char.avatar);

    if (preferCurrentChar) {
        const preferredCharSearch = currentChars.filter(matches);
        if (preferredCharSearch.length > 1) {
            if (!quiet) toastr.warning(t`Multiple characters found for given conditions.`);
            else console.warn(t`Multiple characters found for given conditions. Returning the first match.`);
        }
        if (preferredCharSearch.length) {
            return preferredCharSearch[0];
        }
    }

    if (allowAvatar && name) {
        const characterByAvatar = filteredCharacters.find(char => char.avatar === name || (!name.endsWith('.png') && char.avatar === `${name}.png`));
        if (characterByAvatar) {
            return characterByAvatar;
        }
    }

    const matchingCharacters = name ? filteredCharacters.filter(matches) : filteredCharacters;
    if (matchingCharacters.length > 1) {
        if (!quiet) toastr.warning('Multiple characters found for given conditions.');
        else console.warn('Multiple characters found for given conditions. Returning the first match.');
    }

    return matchingCharacters[0] || null;
}
