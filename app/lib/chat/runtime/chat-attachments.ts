import { getChatMessageUiPorts } from '../messages/ui-ports.js';
import toastr from '../../notifications.ts';
import { t } from '../../i18n/runtime.ts';
import { chat } from '../../../stores/chat-store.ts';
import { getCurrentChatId, name2 } from '../../characters/workspace-characters.ts';
import { addCopyToCodeBlocks, appendMediaToMessage } from '../messages/message-service.js';
import { saveChatConditional } from '../chat-ops-service.js';
import { eventSource, event_types } from '../../events.ts';
import {
    getBase64Async, getStringHash, getFileExtension, convertTextToBase64, humanFileSize, saveBase64AsFile,
} from '../../utils/index.ts';
import { MEDIA_SOURCE, MEDIA_TYPE, SCROLL_BEHAVIOR } from '../../constants.ts';
import { getRequestHeaders } from '../../request-context.ts';
import {
    deleteFileFromServer, getConverter, getFileAttachment, isConvertible, validateFile,
} from './chat-converters.ts';

export interface FileAttachment {
    url: string;
    size: number;
    name: string;
    created: number;
    text?: string;
}

export interface StagedFilePayload {
    base64: string;
    name: string;
    type?: string;
    extension?: string;
}

export interface PopulateFileAttachmentOptions {
    isCurrent?: () => boolean;
    reset?: boolean;
    stageFile?: (payload: StagedFilePayload) => string;
}

/**
 * Adds a file attachment to the message.
 */
export async function populateFileAttachment(
    message: Record<string, any> | null | undefined,
    inputId = 'file_form_input',
    { isCurrent = () => true, reset = true, stageFile = undefined }: PopulateFileAttachmentOptions = {},
): Promise<void> {
    const characterName = name2 ?? '';
    const fileInput = document.getElementById(inputId) as HTMLInputElement | null;
    const files = (typeof HTMLInputElement !== 'undefined' ? fileInput instanceof HTMLInputElement : Boolean(fileInput && 'files' in fileInput))
        ? Array.from(fileInput?.files ?? [])
        : [];
    try {
        if (!message) return;
        if (!message.extra || typeof message.extra !== 'object') message.extra = {};

        for (const file of files) {
            if (!isCurrent()) return;
            const slug = getStringHash(file.name);
            const fileNamePrefix = `${Date.now()}_${slug}`;
            const fileBase64 = await getBase64Async(file);
            if (!isCurrent()) return;
            let base64Data = fileBase64.split(',')[1];
            const extension = getFileExtension(file);

            const mediaType = MEDIA_TYPE.getFromMime(file.type);
            if (mediaType) {
                const imageUrl = stageFile
                    ? stageFile({ base64: base64Data, name: file.name, type: mediaType, extension })
                    : await saveBase64AsFile(base64Data, characterName, fileNamePrefix, extension);
                if (!isCurrent()) return;
                if (!Array.isArray(message.extra.media)) {
                    message.extra.media = [];
                }
                const mediaAttachment = {
                    url: imageUrl,
                    type: mediaType,
                    title: file.name,
                    source: MEDIA_SOURCE.UPLOAD,
                };
                message.extra.media.push(mediaAttachment);
                message.extra.media_index = message.extra.media.length - 1;
                message.extra.inline_image = true;
                continue;
            }
            const uniqueFileName = `${fileNamePrefix}.txt`;

            if (isConvertible(file.type)) {
                try {
                    const converter = getConverter(file.type);
                    if (converter) {
                        const fileText = await converter(file);
                        base64Data = convertTextToBase64(fileText);
                    }
                } catch (error) {
                    toastr.error(String(error), t`Could not convert file`);
                    console.error('Could not convert file', error);
                }
            }

            if (!isCurrent()) return;
            const fileUrl = stageFile
                ? stageFile({ base64: base64Data, name: file.name })
                : await uploadFileAttachment(uniqueFileName, base64Data);
            if (!isCurrent()) return;

            if (!fileUrl) {
                continue;
            }

            if (!Array.isArray(message.extra.files)) {
                message.extra.files = [];
            }

            message.extra.files.push({
                url: fileUrl,
                size: file.size,
                name: file.name,
                created: Date.now(),
            });
        }
    } catch (error) {
        console.error('Could not upload file', error);
        toastr.error(t`Either the file is corrupted or its format is not supported.`, t`Could not upload the file`);
    } finally {
        const selected = Array.from(fileInput?.files ?? []);
        if (reset && files.length && isCurrent() && selected.length === files.length && selected.every((file, index) => file === files[index])) {
            (document.getElementById('file_form') as HTMLFormElement | null)?.reset?.();
        }
    }
}

/**
 * Uploads file to the server.
 */
export async function uploadFileAttachment(fileName: string, base64Data: string): Promise<string | undefined> {
    try {
        const result = await fetch('/api/files/upload', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                name: fileName,
                data: base64Data,
            }),
        });

        if (!result.ok) {
            const error = await result.text();
            throw new Error(error);
        }

        const responseData = await result.json();
        return responseData.path;
    } catch (error) {
        toastr.error(String(error), t`Could not upload file`);
        console.error('Could not upload file', error);
        return undefined;
    }
}

export async function onFileAttach(fileList: FileList | File[] | null | undefined): Promise<void> {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    for (const file of files) {
        if (!(await validateFile(file))) {
            toastr.warning(t`File ${file.name} is not supported.`);
            (document.getElementById('file_form') as HTMLFormElement | null)?.reset?.();
            return;
        }
    }
    const name = files.length === 1 ? files[0].name : t`${files.length} files selected`;
    const size = files.reduce((acc, file) => acc + file.size, 0);
    const title = files.map(x => x.name).join('\n');
    const form = document.getElementById('file_form');
    const nameElement = form?.querySelector('.file_name');
    const sizeElement = form?.querySelector('.file_size');
    if (nameElement) {
        nameElement.textContent = name;
        nameElement.setAttribute('title', title);
    }
    if (sizeElement) {
        sizeElement.textContent = humanFileSize(size);
        sizeElement.setAttribute('title', String(size));
    }
    form?.classList.remove('displayNone');
    if (getCurrentChatId()) {
        eventSource.once(event_types.CHAT_CHANGED, () => {
            (document.getElementById('file_form') as HTMLFormElement | null)?.reset?.();
        });
    }
}

export async function deleteMessageFile(messageBlock: HTMLElement | null, messageId: number, fileIndex: number): Promise<void> {
    if (isNaN(messageId) || isNaN(fileIndex)) {
        console.warn('Invalid message ID or file index');
        return;
    }
    const uiPorts: any = getChatMessageUiPorts();
    const confirm = await uiPorts.callGenericPopup('Are you sure you want to delete this file?', uiPorts.POPUP_TYPE.CONFIRM);
    if (confirm !== uiPorts.POPUP_RESULT.AFFIRMATIVE) {
        console.debug('Delete file cancelled');
        return;
    }
    const message = chat[messageId];
    if (!Array.isArray(message?.extra?.files)) {
        console.debug('Message has no files');
        return;
    }
    if (fileIndex < 0 || fileIndex >= message.extra.files.length) {
        console.warn('Invalid file index for message');
        return;
    }
    const url = message.extra.files[fileIndex]?.url;
    message.extra.files.splice(fileIndex, 1);
    await saveChatConditional();
    if (url) {
        await deleteFileFromServer(url);
    }
    (appendMediaToMessage as any)(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}

export async function viewMessageFile(messageId: number, fileIndex: number): Promise<void> {
    if (isNaN(messageId) || isNaN(fileIndex)) {
        console.warn('Invalid message ID or file index');
        return;
    }
    const message = chat[messageId];
    if (!Array.isArray(message?.extra?.files)) {
        console.debug('Message has no files');
        return;
    }
    if (fileIndex < 0 || fileIndex >= message.extra.files.length) {
        console.warn('Invalid file index for message');
        return;
    }
    const messageFile = message.extra.files[fileIndex];
    if (!messageFile) {
        console.debug('Message has no file or it is empty');
        return;
    }
    await openFilePopup(messageFile);
}

let embedChangeHandler: ((e: Event) => Promise<void>) | undefined;

export function embedMessageFile(messageId: number, messageBlock: HTMLElement | null): void {
    const message = chat[messageId];
    if (!message) {
        console.warn('Failed to find message with id', messageId);
        return;
    }
    const input = document.getElementById('embed_file_input');
    if (!input) return;
    if (embedChangeHandler) input.removeEventListener('change', embedChangeHandler);
    embedChangeHandler = parseAndUploadEmbed;
    input.addEventListener('change', embedChangeHandler);
    input.click();

    async function parseAndUploadEmbed(e: Event): Promise<void> {
        if (!(e.target instanceof HTMLInputElement)) return;
        if (!e.target.files?.length) return;
        for (const file of e.target.files) {
            if (!(await validateFile(file))) {
                toastr.warning(t`File ${file.name} is not supported.`);
                (document.getElementById('file_form') as HTMLFormElement | null)?.reset?.();
                return;
            }
        }
        await populateFileAttachment(message, 'embed_file_input');
        await eventSource.emit(event_types.MESSAGE_FILE_EMBEDDED, messageId);
        (appendMediaToMessage as any)(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
        await saveChatConditional();
    }
}

/**
 * Appends file content to the message text.
 */
export async function appendFileContent(message: Record<string, any> | null | undefined, messageText: string): Promise<string> {
    if (!message || !message.extra || typeof message.extra !== 'object') {
        return messageText;
    }
    if (message.extra.fileLength >= 0) {
        delete message.extra.fileLength;
    }
    if (Array.isArray(message.extra?.files) && message.extra.files.length > 0) {
        const fileTexts: string[] = [];
        for (const file of message.extra.files) {
            const fileText = file.text || (await getFileAttachment(file.url));
            if (fileText) {
                fileTexts.push(fileText);
            }
        }
        const mergedFileTexts = fileTexts.join('\n\n') + '\n\n';
        message.extra.fileLength = mergedFileTexts.length;
        return mergedFileTexts + messageText;
    }
    return messageText;
}

/**
 * Opens file attachment in a modal.
 */
export async function openFilePopup(attachment: FileAttachment): Promise<void> {
    const fileText = attachment.text || (await getFileAttachment(attachment.url));

    const modalTemplate = document.createElement('div');
    modalTemplate.className = 'file_modal textarea_compact fontsize90p';
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = 'txt';
    code.textContent = fileText ?? '';
    pre.append(code);
    modalTemplate.append(pre);
    addCopyToCodeBlocks(modalTemplate);

    const uiPorts: any = getChatMessageUiPorts();
    uiPorts.callGenericPopup(modalTemplate, uiPorts.POPUP_TYPE.TEXT, '', { wide: true, large: true });
}
