import { getChatMessageUiPorts } from '../messages/ui-ports.js';
import { chat, chat_metadata, updateChatMetadata } from '../../../stores/chat-store.ts';
import { clearChat, printMessages, saveChatConditional } from '../chat-ops-service.js';
import { getSystemMessageByType, system_message_types } from '../messages/system-messages.js';
import { requireGenerationShellContext } from '../../generation/service-shell.ts';
import { eventSource, event_types } from '../../events.ts';
import { download, getFileText, isSameFile } from '../../utils/index.ts';
import toastr from '../../notifications.ts';
import { t } from '../../i18n/runtime.ts';
import { MEDIA_DISPLAY, SWIPE_DIRECTION } from '../../constants.ts';
import { appendMediaToMessage, getMediaDisplay, getMediaIndex } from '../messages/message-service.js';
import { deleteMessageFile, embedMessageFile, onFileAttach, viewMessageFile } from './chat-attachments.ts';
import { deleteMessageMedia, expandMessageMedia, switchMessageMediaDisplay } from './chat-media-viewer.ts';
import { checkForCreatorNotesStyles, openGlobalStylesPreferenceDialog } from '../messages/chat-creator-styles.js';

export type MergeAttachmentFilesFn = (
    existing: Iterable<File>,
    incoming: Iterable<File>,
    isSame: (a: File, b: File) => boolean,
) => File[];

export function openFileAttachmentPicker(): void {
    openAttachmentPicker();
}

function delegateClick(
    root: Document | HTMLElement | null,
    selector: string,
    handler: (this: HTMLElement, event: MouseEvent) => void | Promise<void>,
): void {
    root?.addEventListener('click', (event: Event) => {
        const rawTarget = event.target as Node | null;
        const target = (rawTarget?.nodeType === 3 ? rawTarget.parentElement : rawTarget) as Element | null;
        const match = target?.closest?.(selector) as HTMLElement | null;
        if (match && (root === document || root.contains(match))) {
            void handler.call(match, event as MouseEvent);
        }
    });
}

export function initChatUtilities(mergeAttachmentFiles: MergeAttachmentFilesFn): void {
    const chatElement = document.getElementById('chat');
    registerDocumentDelegates();
    registerAttachmentPicker(mergeAttachmentFiles);
    registerEditorMaximize();
    registerCreatorStylesButton();
    registerChatMediaDelegates(chatElement);
    registerFileDropZone(mergeAttachmentFiles);
    eventSource.on(event_types.CHAT_CHANGED, checkForCreatorNotesStyles);
}

function registerDocumentDelegates(): void {
    delegateClick(document, '.mes_pin', async function () {
        const messageBlock = this.closest('.mes') as HTMLElement | null;
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        const message = chat[messageId];
        if (!message || typeof message !== 'object') return;
        if (!message.extra || typeof message.extra !== 'object') message.extra = {};
        message.extra.pinned = message.extra.pinned !== true;
        await saveChatConditional();
        await eventSource.emit(event_types.MESSAGE_UPDATED, messageId);
        requireGenerationShellContext().scheduleMainChatMessageListPanelRefresh?.();
    });
    delegateClick(document, '.mes_file_delete', async function () {
        const messageBlock = this.closest('.mes') as HTMLElement | null;
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        const fileBlock = this.closest('.mes_file_container');
        const fileIndex = Number(fileBlock?.getAttribute('data-index') ?? undefined);
        await deleteMessageFile(messageBlock, messageId, fileIndex);
    });
    delegateClick(document, '.mes_file_open', async function () {
        const messageId = Number(this.closest('.mes')?.getAttribute('mesid') ?? undefined);
        const fileIndex = Number(this.closest('.mes_file_container')?.getAttribute('data-index') ?? undefined);
        await viewMessageFile(messageId, fileIndex);
    });
    delegateClick(document, '.mes_embed', function () {
        const messageBlock = this.closest('.mes') as HTMLElement | null;
        embedMessageFile(Number(messageBlock?.getAttribute('mesid') ?? undefined), messageBlock);
    });
    delegateClick(document, '.assistant_note_export', async function () {
        const chatHeader = { chat_metadata, user_name: 'unused', character_name: 'unused' };
        const chatToSave = [chatHeader, ...chat.filter(x => x?.extra?.type !== system_message_types.ASSISTANT_NOTE)];
        download(chatToSave.map(m => JSON.stringify(m)).join('\n'), `Assistant - ${getChatMessageUiPorts().humanizedDateTime()}.jsonl`, 'application/json');
    });
    delegateClick(document, '.assistant_note_import', async function () {
        const importFile = async () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            try {
                const text = await getFileText(file);
                const lines = text.split('\n').filter(line => line.trim() !== '');
                const messages = lines.map(line => JSON.parse(line));
                const metadata = messages.shift()?.chat_metadata || {};
                messages.unshift(getSystemMessageByType(system_message_types.ASSISTANT_NOTE));
                await clearChat();
                chat.splice(0, chat.length, ...messages);
                updateChatMetadata(metadata, true);
                await printMessages();
            } catch (error) {
                console.error('Error importing assistant chat:', error);
                toastr.error(t`It's either corrupted or not a valid JSONL file.`, t`Failed to import chat`);
            }
        };
        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = '.jsonl';
        fileInput.addEventListener('change', importFile);
        fileInput.click();
    });
}

function registerAttachmentPicker(mergeAttachmentFiles: MergeAttachmentFilesFn): void {
    const fileInput = document.getElementById('file_form_input');
    let attachmentChangeHandler: (() => Promise<void>) | undefined;
    openAttachmentPicker = function () {
        if (!(fileInput instanceof HTMLInputElement)) return;
        const existing = Array.from(fileInput.files ?? []);
        if (attachmentChangeHandler) fileInput.removeEventListener('change', attachmentChangeHandler);
        attachmentChangeHandler = async () => {
            const dataTransfer = new DataTransfer();
            for (const file of mergeAttachmentFiles(existing, fileInput.files ?? [], isSameFile)) dataTransfer.items.add(file);
            fileInput.files = dataTransfer.files;
            await onFileAttach(fileInput.files);
        };
        fileInput.addEventListener('change', attachmentChangeHandler);
        fileInput.click();
    };
}

function getMediaContainerInfo(this: HTMLElement, containerClass = '.mes_media_container') {
    const messageBlock = this.closest('.mes') as HTMLElement | null;
    const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
    const mediaBlock = this.closest(containerClass) as HTMLElement | null;
    const mediaIndex = Number(mediaBlock?.getAttribute('data-index') ?? undefined);
    return { messageBlock, messageId, mediaBlock, mediaIndex };
}

function registerChatMediaDelegates(chatElement: HTMLElement | null): void {
    delegateClick(chatElement, '.mes_img', async function () {
        const { messageId, mediaIndex } = getMediaContainerInfo.call(this);
        expandMessageMedia(messageId, mediaIndex);
    });
    delegateClick(chatElement, '.mes_media_enlarge', async function () {
        const { messageId, mediaIndex } = getMediaContainerInfo.call(this);
        expandMessageMedia(messageId, mediaIndex)?.click();
    });
    delegateClick(chatElement, '.mes_media_delete', async function () {
        const { messageId, mediaIndex, messageBlock } = getMediaContainerInfo.call(this);
        await deleteMessageMedia(messageId, mediaIndex, messageBlock);
    });
    delegateClick(chatElement, '.mes_media_list', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await switchMessageMediaDisplay(messageId, messageBlock, MEDIA_DISPLAY.GALLERY);
    });
    delegateClick(chatElement, '.mes_media_gallery', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await switchMessageMediaDisplay(messageId, messageBlock, MEDIA_DISPLAY.LIST);
    });
    delegateClick(chatElement, '.mes_img_swipe_left', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await onImageSwiped(messageId, messageBlock, SWIPE_DIRECTION.LEFT);
    });
    delegateClick(chatElement, '.mes_img_swipe_right', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await onImageSwiped(messageId, messageBlock, SWIPE_DIRECTION.RIGHT);
    });
}

function registerFileDropZone(mergeAttachmentFiles: MergeAttachmentFilesFn): void {
    const fileInput = document.getElementById('file_form_input');
    document.getElementById('file_form')?.addEventListener('reset', function () {
        this.classList.add('displayNone');
    });
    document.getElementById('send_textarea')?.addEventListener('paste', async function (event: ClipboardEvent) {
        if (!event.clipboardData || event.clipboardData.files.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        await handleFileAttach(Array.from(event.clipboardData.files));
    });
    const uiPorts: any = getChatMessageUiPorts();
    new uiPorts.DragAndDropHandler('#form_sheld', async (files: File[]) => handleFileAttach(files));

    async function handleFileAttach(files: File[]): Promise<void> {
        if (!(fileInput instanceof HTMLInputElement)) return;
        const dataTransfer = new DataTransfer();
        for (const file of mergeAttachmentFiles(fileInput.files ?? [], files, isSameFile)) dataTransfer.items.add(file);
        fileInput.files = dataTransfer.files;
        await onFileAttach(fileInput.files);
    }
}

function registerCreatorStylesButton(): void {
    document.getElementById('creators_note_styles_button')?.addEventListener('click', function (e: MouseEvent) {
        e.stopPropagation();
        openGlobalStylesPreferenceDialog();
    });
}

type EditableTarget = HTMLElement & {
    value?: string;
    labels?: NodeListOf<HTMLLabelElement> | null;
    selectionStart?: number | null;
    selectionEnd?: number | null;
};

function createExpandedEditor(bro: EditableTarget) {
    const contentEditable = bro.hasAttribute('contenteditable');
    const wrapper = document.createElement('div');
    wrapper.classList.add('height100p', 'wide100p', 'flex-container');
    wrapper.classList.add('flexFlowColumn', 'justifyCenter', 'alignitemscenter');
    let previous = bro.previousElementSibling;
    while (previous && !previous.matches('h4, .title_restorable')) previous = previous.previousElementSibling;
    const labelledBy = bro.getAttribute('aria-labelledby');
    const fieldName = bro.getAttribute('aria-label')
        || (labelledBy ? document.getElementById(labelledBy)?.textContent?.trim() : undefined)
        || bro.labels?.[0]?.textContent?.trim()
        || previous?.querySelector('span')?.textContent?.trim()
        || t`Expanded editor`;
    const heading = document.createElement('h3');
    heading.textContent = fieldName;
    heading.className = 'margin0';
    const hint = document.createElement('p');
    hint.id = `expanded-editor-hint-${bro.id}`;
    hint.textContent = t`Changes apply as you type.`;
    wrapper.append(heading, hint);

    const textarea = document.createElement('textarea');
    textarea.dataset.for = bro.id;
    textarea.setAttribute('aria-label', fieldName);
    textarea.setAttribute('aria-describedby', hint.id);
    textarea.autofocus = true;
    if (bro.dataset.macros !== undefined) {
        textarea.dataset.macros = bro.dataset.macros;
        textarea.dataset.macrosAutocomplete = 'always';
        textarea.dataset.macrosAutocompleteStyle = 'expanded';
    }
    textarea.value = String(contentEditable ? bro.innerText : (bro.value ?? ''));
    textarea.classList.add('height100p', 'wide100p', 'maximized_textarea');
    if (bro.classList.contains('monospace')) textarea.classList.add('monospace');
    textarea.addEventListener('input', function () {
        if (contentEditable) bro.innerText = textarea.value;
        else bro.value = textarea.value;
        bro.dispatchEvent(new Event('input', { bubbles: true }));
    });
    wrapper.appendChild(textarea);
    return { wrapper, textarea, contentEditable };
}

function installEditorTabHandling(textarea: HTMLTextAreaElement, withTab: string | null): void {
    if (!withTab) return;
    textarea.addEventListener('keydown', (evt: KeyboardEvent) => {
        if (evt.key !== 'Tab') return;
        evt.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const multiline = end - start > 0 && textarea.value.substring(start, end).includes('\n');
        if (evt.shiftKey && !evt.ctrlKey && !evt.altKey) {
            if (!multiline) return;
            const lineStart = textarea.value.lastIndexOf('\n', start);
            const count = textarea.value.substring(lineStart, end).split('\n\t').length - 1;
            textarea.value = `${textarea.value.substring(0, lineStart)}${textarea.value.substring(lineStart, end).replace(/\n\t/g, '\n')}${textarea.value.substring(end)}`;
            textarea.selectionStart = start - 1;
            textarea.selectionEnd = end - count;
            return;
        }
        if (evt.ctrlKey || evt.altKey) return;
        if (multiline) {
            const lineStart = textarea.value.lastIndexOf('\n', start);
            const count = textarea.value.substring(lineStart, end).split('\n').length - 1;
            textarea.value = `${textarea.value.substring(0, lineStart)}${textarea.value.substring(lineStart, end).replace(/\n/g, '\n\t')}${textarea.value.substring(end)}`;
            textarea.selectionStart = start + 1;
            textarea.selectionEnd = end + count;
        } else {
            textarea.value = `${textarea.value.substring(0, start)}\t${textarea.value.substring(end)}`;
            textarea.selectionStart = start + 1;
            textarea.selectionEnd = end + 1;
        }
    });
}

function registerEditorMaximize(): void {
    delegateClick(document, '.editor_maximize', async function (e) {
        e.preventDefault();
        e.stopPropagation();
        const broId = this.getAttribute('data-for');
        const bro = (broId ? document.getElementById(broId) : null) as EditableTarget | null;
        if (!bro) {
            console.error('Could not find editor with id', broId);
            return;
        }
        const { wrapper, textarea, contentEditable } = createExpandedEditor(bro);
        installEditorTabHandling(textarea, this.getAttribute('data-tab'));
        const uiPorts: any = getChatMessageUiPorts();
        await uiPorts.callGenericPopup(wrapper, uiPorts.POPUP_TYPE.TEXT, '', {
            wide: true,
            large: true,
            okButton: t`Done`,
            onOpen: () => {
                textarea.focus();
                if (!contentEditable && typeof bro.selectionStart === 'number' && typeof bro.selectionEnd === 'number') {
                    textarea.setSelectionRange(bro.selectionStart, bro.selectionEnd);
                }
            },
        });
    });
}

export async function onImageSwiped(messageId: number, element: HTMLElement | null, direction: string): Promise<void> {
    const animationClass = 'fa-fade';
    if (element?.querySelector(`.mes_img.${animationClass}, .mes_video.${animationClass}`)) return;
    const message = chat[messageId];
    const media = message?.extra?.media;
    if (!message || !Array.isArray(media) || media.length === 0) {
        console.warn('No media found in the message');
        return;
    }
    const currentIndex = getMediaIndex(message);
    const mediaDisplay = getMediaDisplay(message);
    if (mediaDisplay !== MEDIA_DISPLAY.GALLERY) {
        console.warn('Image swiping is only supported for gallery media display');
        return;
    }
    await eventSource.emit(event_types.IMAGE_SWIPED, { message, element, direction });
    if (media.length === 1) {
        console.warn('Only one media item in the message, swiping is not applicable');
        return;
    }
    if (direction === SWIPE_DIRECTION.LEFT) {
        message.extra.media_index = currentIndex === 0 ? media.length - 1 : currentIndex - 1;
    }
    if (direction === SWIPE_DIRECTION.RIGHT) {
        const newIndex = currentIndex === media.length - 1 ? 0 : currentIndex + 1;
        message.extra.media_index = newIndex >= media.length ? 0 : newIndex;
    }
    await saveChatConditional();
    appendMediaToMessage(message, element);
}

let openAttachmentPicker: () => void = () => undefined;
