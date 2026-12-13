import { t, translate } from './i18n.js';
import { delay, escapeHtml, isValidUrl } from './util/utils-legacy-part1.js';
import toastr from './notifications.js';
import { Popup } from './popup.js';
import { equalsIgnoreCaseAndAccents } from './util/utils-legacy-part4.js';
import { importWorldInfo } from './world-info.js';
import { requestExternalCharacterImport } from './external-character-import.js';
import { getRequestHeaders } from './request-context.js';
export { getStringHash, setValueByPath, escapeRegex } from './util/primitives.js';
export { extractDataFromPng } from './util/utils-png.js';
export * from './util/utils-legacy-part1.js';
export * from './util/utils-legacy-part2.js';
export * from './util/utils-legacy-part3.js';
export * from './util/utils-legacy-part4.js';
export * from './util/utils-legacy-part5.js';

/**
 * Pagination status string template.
 * @type {string}
 */
export const PAGINATION_TEMPLATE = '<%= rangeStart %>-<%= rangeEnd %> .. <%= totalNumber %>';

export const localizePagination = function (container) {
    for (const [title, translated] of [['Next page', t`Next page`], ['Previous page', t`Previous page`], ['First page', t`First page`], ['Last page', t`Last page`]]) {
        container.querySelectorAll(`[title="${title}"]`).forEach(element => { element.title = translated; });
    }
};

/**
 * Renders a dropdown for selecting page size in pagination.
 * @param {number} pageSize Page size
 * @param {number[]} sizeChangerOptions Array of page size options
 * @returns {string} The rendered dropdown element as a string
 */
export const renderPaginationDropdown = function (pageSize, sizeChangerOptions) {
    const sizeSelect = document.createElement('select');
    sizeSelect.classList.add('J-paginationjs-size-select');

    if (sizeChangerOptions.indexOf(pageSize) === -1) {
        sizeChangerOptions.unshift(pageSize);
        sizeChangerOptions.sort((a, b) => a - b);
    }

    for (let i = 0; i < sizeChangerOptions.length; i++) {
        const option = document.createElement('option');
        option.value = `${sizeChangerOptions[i]}`;
        option.textContent = `${sizeChangerOptions[i]} ${t`/ page`}`;
        if (sizeChangerOptions[i] === pageSize) {
            option.setAttribute('selected', 'selected');
        }
        sizeSelect.appendChild(option);
    }

    return sizeSelect.outerHTML;
};

export const paginationDropdownChangeHandler = function (event, size) {
    const dropdown = event.currentTarget.querySelector('select');
    dropdown?.querySelectorAll('[selected]').forEach(option => option.removeAttribute('selected'));
    Array.from(dropdown?.options ?? []).filter(option => option.value === String(size)).forEach(option => option.setAttribute('selected', ''));
};

/**
 * Parses a file blob as a JSON object.
 * @param {Blob} file The file to read.
 * @returns {Promise<any>} A promise that resolves to the parsed JSON object.
 */
export async function parseJsonFile(file) {
    return new Promise((resolve, reject) => {
        const fileReader = new FileReader();
        fileReader.readAsText(file);
        fileReader.onload = event => {
            try {
                resolve(JSON.parse(String(event.target.result)));
            } catch (error) {
                reject(error);
            }
        };
        fileReader.onerror = error => reject(error);
    });
}

/**
 * Copy text to clipboard. Use navigator.clipboard.writeText if available, otherwise use document.execCommand.
 * @param {string} text - The text to copy to the clipboard.
 * @returns {Promise<void>} A promise that resolves when the text has been copied to the clipboard.
 */
export function copyText(text) {
    if (navigator.clipboard) {
        return navigator.clipboard.writeText(text);
    }

    const parent = document.querySelector('dialog[open]:last-of-type') ?? document.body;
    const textArea = document.createElement('textarea');
    textArea.value = text;
    parent.appendChild(textArea);
    textArea.focus();
    textArea.select();
    document.execCommand('copy');
    parent.removeChild(textArea);
}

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

    if (diff < 3) { return; } //happens when the div isn't loaded yet

    const newHeight = curHeight + diff + 3; //the +3 here is to account for padding/line-height on text inputs
    //console.log(`init height to ${newHeight}`);
    element.style.height = '';
    element.style.height = `${newHeight}px`;
    //resetScrollHeight(element);
}

/**
 * Compares elements by their CSS order property. Used for sorting.
 * @param {any} a The first element.
 * @param {any} b The second element.
 * @returns {number} A negative number if a is before b, a positive number if a is after b, or 0 if they are equal.
 */
export function sortByCssOrder(a, b) {
    const _a = Number(getComputedStyle(a).order);
    const _b = Number(getComputedStyle(b).order);
    return _a - _b;
}

/**
 * Deletes a value from a nested object at the given dot-separated path.
 * @param {object} obj Object to delete from
 * @param {string} path Dot-separated key path (e.g. "data.extensions.myKey")
 */
export function deleteValueByPath(obj, path) {
    const keyParts = path.split('.');
    let current = obj;
    for (let i = 0; i < keyParts.length - 1; i++) {
        if (!current || typeof current !== 'object') return;
        current = current[keyParts[i]];
    }
    if (current && typeof current === 'object') {
        delete current[keyParts[keyParts.length - 1]];
    }
}

/**
 * Flashes the given HTML element via CSS flash animation for a defined period
 * @param {HTMLElement} element - The element to flash
 * @param {number} timespan - A number in milliseconds how the flash should last (default is 2000ms.  Multiples of 1000ms work best, as they end with the flash animation being at 100% opacity)
 */
export function flashHighlight(element, timespan = 2000) {
    const flashDuration = 2000; // Duration of a single flash cycle in milliseconds

    element.classList.add('flash', 'animated');
    element.style.setProperty('--animation-duration', `${flashDuration}ms`);

    // Repeat the flash animation
    const intervalId = setInterval(() => {
        element.classList.remove('flash', 'animated');
        void element.offsetWidth; // Trigger reflow to restart animation
        element.classList.add('flash', 'animated');
    }, flashDuration);

    setTimeout(() => {
        clearInterval(intervalId);
        element.classList.remove('flash', 'animated');
        element.style.setProperty('--animation-duration', '');
    }, timespan);
}

/**
 * Confirms if the user wants to overwrite an existing data object (like character, world info, etc) if one exists.
 * If no data with the name exists, this simply returns true.
 *
 * @param {string} type - The type of the check ("World Info", "Character", etc)
 * @param {string[]} existingNames - The list of existing names to check against
 * @param {string} name - The new name
 * @param {object} options - Optional parameters
 * @param {boolean} [options.interactive=false] - Whether to show a confirmation dialog when needing to overwrite an existing data object
 * @param {string} [options.actionName='overwrite'] - The action name to display in the confirmation dialog
 * @param {(existingName:string)=>void} [options.deleteAction=null] - Optional action to execute wen deleting an existing data object on overwrite
 * @param {string?} [options.contextHtml=null] - Optional extra HTML to append to the confirmation body
 * @param {object} [options.confirmOptions={}] - Optional Popup.show.confirm options
 * @param {(details: {title: string, typeLabel: string, existing: string}) => Promise<boolean>} [options.confirm] - Optional caller-owned confirmation
 * @returns {Promise<boolean>} True if the user confirmed the overwrite or there is no overwrite needed, false otherwise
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

    // If there is an action to delete the existing data, do it, as the name might be slightly different so file name would not be the same
    if (deleteAction) {
        deleteAction(existing);
    }

    return true;
}

/**
 * Generates a free name by appending a counter to the given name if it already exists in the list
 *
 * @param {string} name - The original name to check for existence in the list
 * @param {string[]} list - The list of names to check for existence
 * @param {(n: number) => string} [numberFormatter=(n) => ` #${n}`] - The function used to format the counter
 * @returns {string} The generated free name
 */
export function getFreeName(name, list, numberFormatter = (n) => ` #${n}`) {
    if (!list.includes(name)) {
        return name;
    }
    let counter = 1;
    while (list.includes(`${name} #${counter}`)) {
        counter++;
    }
    return `${name}${numberFormatter(counter)}`;
}

/**
 * Toggles the visibility of a drawer by changing the display style of its content.
 * This function skips the usual drawer animation.
 *
 * @param {HTMLElement} drawer - The drawer element to toggle
 * @param {boolean} [expand=true] - Whether to expand or collapse the drawer
 */
export function toggleDrawer(drawer, expand = true) {
    /** @type {HTMLElement} */
    const icon = drawer.querySelector(':scope > .inline-drawer-header .inline-drawer-icon');
    /** @type {HTMLElement} */
    const content = drawer.querySelector(':scope > .inline-drawer-content');

    if (!icon || !content) {
        console.debug('toggleDrawer: No icon or content found in the drawer element.');
        return;
    }

    if (expand) {
        icon.classList.remove('down', 'fa-circle-chevron-down');
        icon.classList.add('up', 'fa-circle-chevron-up');
        content.style.display = 'block';
    } else {
        icon.classList.remove('up', 'fa-circle-chevron-up');
        icon.classList.add('down', 'fa-circle-chevron-down');
        content.style.display = 'none';
    }

    drawer.dispatchEvent(new CustomEvent('inline-drawer-toggle', { bubbles: true }));

    // Set the height of "autoSetHeight" textareas within the inline-drawer to their scroll height
    if (!CSS.supports('field-sizing', 'content')) {
        content.querySelectorAll('textarea.autoSetHeight').forEach(resetScrollHeight);
    }
}

/**
 * Imports content from an external URL.
 * @param {string} url URL or UUID of the content to import.
 * @param {Object} [options={}] Options object.
 * @param {string|null} [options.preserveFileName=null] Optional file name to use for the imported content.
 * @param {boolean} [options.showDownloadErrors=true] Show download errors when there is no per-item result UI.
 * @returns {Promise<'character' | 'lorebook' | 'skipped' | 'failed'>} The result of saving the downloaded content.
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

/**
 * Shakes the targetElement.
 * @param {HTMLElement} targetElement
 * @param {number} distance Distance in pixels.
 * @param {number} duration Duration in milliseconds.
 * @param {string} easing CSS easing function.
 */
export function shakeElement(targetElement, distance = 10, duration = 100, easing = 'ease-in-out') {
    // https://developer.mozilla.org/en-US/docs/Web/API/Element/animate
    return targetElement.animate([
        { transform: 'translateX(0)' },
        { transform: `translateX(${distance}px)` },
        { transform: 'translateX(0)' },
    ], { duration, easing });
}
