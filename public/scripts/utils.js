import {
    t,
    translate,
    delay,
    escapeHtml,
    isValidUrl,
    equalsIgnoreCaseAndAccents,
    getRequestHeaders,
    getBase64Async,
    debounce,
} from '/react/login/workspace/foundation.js';
import toastr from '/react/login/workspace/notifications.js';
import { applyFontIconPickerPresentation } from '/react/login/workspace/font-icon-picker-presentation.js';
import { this_chid, characters } from '/react/login/workspace/characters.js';
import { Readability, isProbablyReaderable, DOMPurify } from '/react/login/workspace/foundation.js';
import { POPUP_RESULT, POPUP_TYPE, Popup } from './popup.js';
import { collapseNewlines } from './power-user.js';
import { isMobile } from './RossAscends-mods.js';
import { getTagsList } from './tags.js';
import { importWorldInfo } from './world-info.js';
import { requestExternalCharacterImport } from './external-character-import.js';

export { extractDataFromPng } from './util/utils-png.js';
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
} from '/react/login/workspace/foundation.js';

export const localizePagination = function (container) {
    for (const [title, translated] of [['Next page', t`Next page`], ['Previous page', t`Previous page`], ['First page', t`First page`], ['Last page', t`Last page`]]) {
        container.querySelectorAll(`[title="${title}"]`).forEach(element => { element.title = translated; });
    }
};

/**
 * Updates selected attribute on pagination size dropdown.
 */
export const paginationDropdownChangeHandler = function (event, size) {
    const dropdown = event.currentTarget.querySelector('select');
    dropdown?.querySelectorAll('[selected]').forEach(option => option.removeAttribute('selected'));
    Array.from(dropdown?.options ?? []).filter(option => option.value === String(size)).forEach(option => option.setAttribute('selected', ''));
};

/**
 * Resets an element's height to its scroll height.
 */
export async function resetScrollHeight(element) {
    element.style.height = '0px';
    element.style.height = element.scrollHeight + 3 + 'px';
}

/**
 * Sets the height of an element to its scroll height.
 * @param {HTMLElement} element The element to initialize the scroll height of.
 * @returns {Promise<void>} A promise that resolves when the scroll height has been initialized.
 */
export async function initScrollHeight(element) {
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
 * @param {any} a The first element.
 * @param {any} b The second element.
 * @returns {number}
 */
export function sortByCssOrder(a, b) {
    const _a = Number(getComputedStyle(a).order);
    const _b = Number(getComputedStyle(b).order);
    return _a - _b;
}

/**
 * Returns sortable drag delay based on mobile detection.
 */
export function getSortableDelay() {
    return isMobile() ? 750 : 50;
}

/**
 * Confirms if the user wants to overwrite an existing data object if one exists.
 */
export async function checkOverwriteExistingData(type, existingNames, name, { interactive = false, actionName = 'Overwrite', deleteAction = null, contextHtml = null, confirmOptions = {}, confirm = null } = {}) {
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
export async function importFromExternalUrl(url, { preserveFileName = null, showDownloadErrors = true } = {}) {
    let request;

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

    const extraData = new Map();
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

function postProcessText(text, collapse = true) {
    text = text.replace(/\r/g, '');
    text = text.replace(/\t/g, ' ');
    text = text.replace(/\u00A0/g, ' ');
    if (collapse) {
        text = collapseNewlines(text);
        text = text.split('\n').map(l => l.trim()).filter(Boolean).join('\n');
    } else {
        text = text.replace(/\n{4,}/g, '\n\n\n\n');
        text = text.split('\n').map(l => /^\s+$/.test(l) ? '' : l).join('\n');
    }
    text = text.replace(/ {2,}/g, ' ');
    text = text.trim();
    return text;
}

async function getReadableText(doc, textSelector = 'body') {
    if (isProbablyReaderable(doc)) {
        const parser = new Readability(doc);
        const article = parser.parse();
        return postProcessText(article.textContent, false);
    }

    const elements = doc.querySelectorAll(textSelector);
    const rawText = Array.from(elements).map(e => e.textContent).join('\n');
    return postProcessText(rawText);
}

export async function extractTextFromHTML(blob, textSelector = 'body') {
    const html = await blob.text();
    const domParser = new DOMParser();
    const doc = domParser.parseFromString(DOMPurify.sanitize(html), 'text/html');
    return await getReadableText(doc, textSelector);
}

export async function extractTextFromMarkdown(blob) {
    const markdown = await blob.text();
    return postProcessText(markdown, false);
}

export async function extractTextFromOffice(blob) {
    async function checkPluginAvailability() {
        try {
            const result = await fetch('/api/plugins/office/probe', {
                method: 'POST',
                headers: getRequestHeaders({ omitContentType: true }),
            });
            return result.ok;
        } catch {
            return false;
        }
    }

    const isPluginAvailable = await checkPluginAvailability();
    if (!isPluginAvailable) {
        throw new Error('Importing Office documents requires a server plugin. Please refer to the documentation for more information.');
    }

    const base64 = await getBase64Async(blob);
    const response = await fetch('/api/plugins/office/parse', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({ data: base64 }),
    });

    if (!response.ok) {
        throw new Error('Failed to parse the Office document');
    }

    const data = await response.text();
    return postProcessText(data, false);
}

export async function fetchFaFile(name) {
    const style = document.createElement('style');
    style.textContent = await (await fetch(`/css/${name}`)).text();
    document.head.append(style);
    const sheet = style.sheet;
    style.remove();
    const icons = [];
    const glyphs = new Map();
    for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSStyleRule)) continue;
        const names = rule.selectorText.split(/,\s*/)
            .map(selector => /^\.(fa-[\w-]+)(?:::?before)?$/.exec(selector)?.[1])
            .filter(Boolean);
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

export async function fetchFa() {
    return [...new Set(await fetchFaFile('fontawesome.min.css'))];
}

export async function showFontAwesomePicker(customList = null) {
    const faList = customList ?? await fetchFa();
    const fas = {};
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
                        if (!result.includes(fa)) {
                            fas[fa].classList.add('hidden');
                        } else {
                            fas[fa].classList.remove('hidden');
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
                    fas[fa] = opt;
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
    const picker = new Popup(dom, POPUP_TYPE.TEXT, null, { allowVerticalScrolling: true, okButton: 'No Icon', cancelButton: 'Cancel' });
    applyFontIconPickerPresentation(dom, picker.dlg, picker.content);
    await picker.show();
    if (picker.result == POPUP_RESULT.AFFIRMATIVE) {
        return value;
    }
    return null;
}

export function findChar({ name = null, allowAvatar = true, insensitive = true, filteredByTags = null, preferCurrentChar = true, quiet = false } = {}) {
    const matches = (char) => !name || (allowAvatar && char.avatar === name) || (insensitive ? equalsIgnoreCaseAndAccents(char.name, name) : char.name === name);

    const allCharacters = characters;
    let filteredCharacters = allCharacters;
    if (filteredByTags) {
        filteredCharacters = allCharacters.filter(char => {
            const charTags = getTagsList(char.avatar, false);
            return filteredByTags.every(tagName => charTags.some(x => x.name == tagName));
        });
    }

    const currentChar = allCharacters[this_chid];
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
