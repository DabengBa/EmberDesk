import { getChatMessageUiPorts } from '../messages/ui-ports.js';
import { chat } from '../../../stores/chat-store.ts';
import { saveChatConditional } from '../chat-ops-service.js';
import { addCopyToCodeBlocks, appendMediaToMessage } from '../messages/message-service.js';
import { t } from '../../i18n/runtime.ts';
import { clamp } from '../../utils/index.ts';
import { MEDIA_TYPE, SCROLL_BEHAVIOR } from '../../constants.ts';
import { deleteMediaFromServer } from './chat-converters.js';

function createMediaElement(mediaAttachment, title) {
    if (mediaAttachment.type === MEDIA_TYPE.VIDEO) {
        const video = document.createElement('video');
        video.src = mediaAttachment.url;
        video.classList.add('img_enlarged');
        video.controls = true;
        video.autoplay = true;
        return video;
    }
    const img = document.createElement('img');
    img.src = mediaAttachment.url;
    img.alt = title || t`Media preview`;
    img.classList.add('img_enlarged');
    return img;
}

function createMediaPreview(mediaAttachment, title) {
    const mediaElement = createMediaElement(mediaAttachment, title);
    const mediaHolder = document.createElement('div');
    mediaHolder.classList.add('img_enlarged_holder');
    mediaHolder.append(mediaElement);
    const mediaContainer = document.createElement('div');
    mediaContainer.classList.add('img_enlarged_container');
    mediaContainer.append(mediaHolder);

    if (mediaElement instanceof HTMLImageElement) {
        const toolbar = document.createElement('div');
        toolbar.className = 'media-preview-toolbar';
        const zoomButton = document.createElement('button');
        zoomButton.type = 'button';
        zoomButton.className = 'menu_button';
        zoomButton.textContent = t`Zoom in`;
        zoomButton.setAttribute('aria-pressed', 'false');
        const toggleZoom = event => {
            event.stopPropagation();
            const zoomed = mediaElement.classList.toggle('zoomed');
            zoomButton.textContent = zoomed ? t`Zoom out` : t`Zoom in`;
            zoomButton.setAttribute('aria-pressed', String(zoomed));
        };
        zoomButton.addEventListener('click', toggleZoom);
        mediaElement.addEventListener('click', toggleZoom);
        toolbar.appendChild(zoomButton);
        mediaContainer.prepend(toolbar);
    } else {
        mediaElement.addEventListener('click', event => event.stopPropagation());
    }

    if (title.trim().length > 0) {
        const mediaTitlePre = document.createElement('pre');
        const mediaTitleCode = document.createElement('code');
        mediaTitleCode.classList.add('img_enlarged_title', 'txt');
        mediaTitleCode.textContent = title;
        mediaTitlePre.append(mediaTitleCode);
        mediaTitleCode.addEventListener('click', event => event.stopPropagation());
        mediaContainer.append(mediaTitlePre);
        addCopyToCodeBlocks(mediaContainer);
    }

    return { mediaElement, mediaContainer, mediaHolder };
}

export function expandMessageMedia(messageId, mediaIndex) {
    if (isNaN(messageId) || isNaN(mediaIndex)) {
        console.warn('Invalid message ID or media index');
        return;
    }
    /** @type {ChatMessage} */
    const message = chat[messageId];
    if (!Array.isArray(message?.extra?.media) || message.extra.media.length === 0) {
        console.warn('Message has no media to expand');
        return;
    }
    const mediaAttachment = message.extra.media[mediaIndex];
    const title = mediaAttachment.title || message.extra.title || '';
    if (!mediaAttachment) return;
    if (mediaAttachment.type === MEDIA_TYPE.AUDIO) {
        console.warn('Audio media cannot be expanded');
        return;
    }

    const { mediaElement, mediaContainer, mediaHolder } = createMediaPreview(mediaAttachment, title);
    const popup = new (getChatMessageUiPorts().Popup)(mediaContainer, getChatMessageUiPorts().POPUP_TYPE.DISPLAY, '', { large: true, transparent: true });
    popup.dlg.setAttribute('aria-label', t`Media preview`);
    popup.dlg.style.width = 'unset';
    popup.dlg.style.height = 'unset';
    popup.dlg.addEventListener('click', event => {
        if ([popup.dlg, popup.content, mediaContainer, mediaHolder].includes(event.target)) popup.completeCancelled();
    });
    popup.show();
    return mediaElement;
}

async function confirmMediaDeletion() {
    const deleteFromServerId = 'delete_media_files_checkbox';
    let deleteFromServer = true;
    const value = await Popup.show.confirm(t`Delete media from message?`, t`This action can't be undone.`, {
        okButton: t`Delete one`,
        cancelButton: false,
        customButtons: [
            { text: t`Delete all`, appendAtEnd: true, result: getChatMessageUiPorts().POPUP_RESULT.CUSTOM1 },
            { text: t`Cancel`, appendAtEnd: true, result: getChatMessageUiPorts().POPUP_RESULT.CANCELLED },
        ],
        customInputs: [{ type: 'checkbox', label: t`Also delete files from server`, id: deleteFromServerId, defaultState: true }],
        onClose: popup => {
            deleteFromServer = Boolean(popup.inputResults.get(deleteFromServerId) ?? false);
        },
    });
    return { value, deleteFromServer };
}

export async function deleteMessageMedia(messageId, mediaIndex, messageBlock) {
    if (isNaN(messageId) || isNaN(mediaIndex)) {
        console.warn('Invalid message ID or media index');
        return;
    }
    const { value, deleteFromServer } = await confirmMediaDeletion();
    if (!value) return;

    /** @type {ChatMessage} */
    const message = chat[messageId];
    if (!Array.isArray(message?.extra?.media)) {
        console.debug('Message has no media');
        return;
    }
    if (mediaIndex < 0 || mediaIndex >= message.extra.media.length) {
        console.warn('Invalid media index for message');
        return;
    }

    const deleteUrls = [message.extra.media[mediaIndex].url];
    message.extra.media.splice(mediaIndex, 1);
    if (message.extra.media_index === mediaIndex) {
        const newIndex = mediaIndex > 0 ? mediaIndex - 1 : 0;
        message.extra.media_index = clamp(newIndex, 0, message.extra.media.length - 1);
    }
    if (value === getChatMessageUiPorts().POPUP_RESULT.CUSTOM1) {
        for (const media of message.extra.media) deleteUrls.push(media.url);
        delete message.extra.media;
        delete message.extra.inline_image;
        delete message.extra.title;
        delete message.extra.append_title;
    }
    if (deleteFromServer) {
        for (const url of deleteUrls) {
            if (url) await deleteMediaFromServer(url, true);
        }
    }
    await saveChatConditional();
    appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}

export async function switchMessageMediaDisplay(messageId, messageBlock, targetDisplay) {
    if (isNaN(messageId)) {
        console.warn('Invalid message ID');
        return;
    }
    /** @type {ChatMessage} */
    const message = chat[messageId];
    if (!message) {
        console.warn('Message not found for ID', messageId);
        return;
    }
    if (!message.extra || typeof message.extra !== 'object') message.extra = {};
    message.extra.media_display = targetDisplay;
    await saveChatConditional();
    appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}
