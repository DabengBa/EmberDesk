import DOMPurify from 'dompurify';
import { Readability, isProbablyReaderable } from '@mozilla/readability';
import toastr from '../../notifications.ts';
import { t } from '../../i18n/runtime.ts';
import { getRequestHeaders } from '../../request-context.ts';
import { eventSource, event_types } from '../../events.ts';
import { getBase64Async, humanFileSize } from '../../utils/index.ts';

export type ConverterFunction = (blob: Blob) => Promise<string>;

function postProcessText(text: string, collapse = true): string {
    text = text.replace(/\r/g, '');
    text = text.replace(/\t/g, ' ');
    text = text.replace(/\u00A0/g, ' ');
    if (collapse) {
        text = text.replaceAll(/\n+/g, '\n');
        text = text.split('\n').map(l => l.trim()).filter(Boolean).join('\n');
    } else {
        text = text.replace(/\n{4,}/g, '\n\n\n\n');
        text = text.split('\n').map(l => /^\s+$/.test(l) ? '' : l).join('\n');
    }
    text = text.replace(/ {2,}/g, ' ');
    text = text.trim();
    return text;
}

async function getReadableText(doc: Document, textSelector = 'body'): Promise<string> {
    if (isProbablyReaderable(doc)) {
        const parser = new Readability(doc);
        const article = parser.parse();
        return postProcessText(article?.textContent ?? '', false);
    }

    const elements = doc.querySelectorAll(textSelector);
    const rawText = Array.from(elements).map(e => e.textContent ?? '').join('\n');
    return postProcessText(rawText);
}

async function extractTextFromHTML(blob: Blob, textSelector = 'body'): Promise<string> {
    const html = await blob.text();
    const domParser = new DOMParser();
    const doc = domParser.parseFromString(DOMPurify.sanitize(html), 'text/html');
    return await getReadableText(doc, textSelector);
}

async function extractTextFromMarkdown(blob: Blob): Promise<string> {
    const markdown = await blob.text();
    return postProcessText(markdown, false);
}

async function extractTextFromOffice(blob: Blob): Promise<string> {
    async function checkPluginAvailability(): Promise<boolean> {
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

const fileSizeLimit = 1024 * 1024 * 350; // 350 MB

const converters: Record<string, ConverterFunction> = {
    'text/html': extractTextFromHTML,
    'text/markdown': extractTextFromMarkdown,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.text': extractTextFromOffice,
    'application/vnd.oasis.opendocument.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.spreadsheet': extractTextFromOffice,
};

function findConverterKey(type: string): string | undefined {
    return Object.keys(converters).find(key => {
        if (type === key) return true;
        if (key.endsWith('*')) return type.startsWith(key.substring(0, key.length - 1));
        return false;
    });
}

export function isConvertible(type: string): boolean {
    return Boolean(findConverterKey(type));
}

export function getConverter(type: string): ConverterFunction | undefined {
    const key = findConverterKey(type);
    return key ? converters[key] : undefined;
}

export async function getFileAttachment(url: string): Promise<string | undefined> {
    try {
        const result = await fetch(url, {
            method: 'GET',
            cache: 'force-cache',
            headers: getRequestHeaders(),
        });
        if (!result.ok) throw new Error(await result.text());
        return await result.text();
    } catch (error) {
        toastr.error(String(error), t`Could not download file`);
        console.error('Could not download file', error);
        return undefined;
    }
}

export async function validateFile(file: File): Promise<boolean> {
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

async function deleteServerFile(
    endpoint: string,
    url: string,
    silent: boolean,
    eventType: string,
    label: string,
): Promise<boolean> {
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

export function deleteMediaFromServer(url: string, silent = false): Promise<boolean> {
    return deleteServerFile('/api/images/delete', url, silent, event_types.MEDIA_ATTACHMENT_DELETED, 'image');
}

export function deleteFileFromServer(url: string, silent = false): Promise<boolean> {
    return deleteServerFile('/api/files/delete', url, silent, event_types.FILE_ATTACHMENT_DELETED, 'file');
}
