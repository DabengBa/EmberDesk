import toastr from './notifications.js';
import { t } from './i18n.js';
import { getRequestHeaders } from './request-context.js';
import { eventSource, event_types } from './events.js';
import {
    extractTextFromHTML,
    extractTextFromMarkdown,
    extractTextFromOffice,
    humanFileSize,
} from './utils.js';

const fileSizeLimit = 1024 * 1024 * 350; // 350 MB

/** @typedef {function} ConverterFunction */
/** @type {Record<string, ConverterFunction>} */
const converters = {
    'text/html': extractTextFromHTML,
    'text/markdown': extractTextFromMarkdown,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.text': extractTextFromOffice,
    'application/vnd.oasis.opendocument.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.spreadsheet': extractTextFromOffice,
};

function findConverterKey(type) {
    return Object.keys(converters).find(key => {
        if (type === key) return true;
        if (key.endsWith('*')) return type.startsWith(key.substring(0, key.length - 1));
        return false;
    });
}

export function isConvertible(type) {
    return Boolean(findConverterKey(type));
}

export function getConverter(type) {
    const key = findConverterKey(type);
    return key && converters[key];
}

export function registerFileConverter(mimeType, converter) {
    if (typeof mimeType !== 'string' || typeof converter !== 'function') {
        console.error('Invalid converter registration');
        return;
    }
    if (Object.keys(converters).includes(mimeType)) {
        console.error('Converter already registered');
        return;
    }
    converters[mimeType] = converter;
}

export async function getFileAttachment(url) {
    try {
        const result = await fetch(url, {
            method: 'GET',
            cache: 'force-cache',
            headers: getRequestHeaders(),
        });
        if (!result.ok) throw new Error(await result.text());
        return await result.text();
    } catch (error) {
        toastr.error(error, t`Could not download file`);
        console.error('Could not download file', error);
    }
}

export async function validateFile(file) {
    const fileText = await file.text();
    const isMedia = file.type.startsWith('image/') || file.type.startsWith('video/') || file.type.startsWith('audio/');
    const isBinary = /^[\x00-\x08\x0E-\x1F\x7F-\xFF]*$/.test(fileText);
    if (!isMedia && file.size > fileSizeLimit) {
        toastr.error(t`File is too big. Maximum size is ${humanFileSize(fileSizeLimit)}.`);
        return false;
    }
    if (isBinary && !isMedia && !isConvertible(file.type)) {
        toastr.error(t`Binary files are not supported. Select a text file or image.`);
        return false;
    }
    return true;
}

export function hasPendingFileAttachment() {
    const fileInput = document.getElementById('file_form_input');
    if (!(fileInput instanceof HTMLInputElement)) return false;
    return fileInput.files.length > 0;
}

async function deleteServerFile(endpoint, url, silent, eventType, label) {
    try {
        const result = await fetch(endpoint, {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ path: url }),
        });
        if (!result.ok) {
            if (!silent) throw new Error(await result.text());
            return false;
        }
        await eventSource.emit(eventType, url);
        return true;
    } catch (error) {
        toastr.error(String(error), t`Could not delete ${label}`);
        console.error(`Could not delete ${label}`, error);
        return false;
    }
}

export function deleteMediaFromServer(url, silent = false) {
    return deleteServerFile('/api/images/delete', url, silent, event_types.MEDIA_ATTACHMENT_DELETED, 'image');
}

export function deleteFileFromServer(url, silent = false) {
    return deleteServerFile('/api/files/delete', url, silent, event_types.FILE_ATTACHMENT_DELETED, 'file');
}
