/**
 * Framework-neutral Main Chat rich-body render service.
 *
 * Produces message/reasoning/media/file/bias HTML strings from message data.
 * Does not insert into the document, touch jQuery, or own React row lifecycle.
 * Markdown/regex/sanitization remain delegated through the injected formatMessage
 * function so the existing formatting contract is not forked.
 */
import { inlineSvgIcon } from '../../icons/inline-svg';

import { MEDIA_DISPLAY, MEDIA_TYPE } from '../../constants.ts';
import {
    buildChatMessageRenderDescriptor,
} from './chat-message-render-descriptor.ts';
import { chatMediaPresentationClasses } from '../media-presentation.ts';
import { humanFileSize } from '../../utils/index.ts';
import { toSafeString } from '../../utils/string.ts';

export const RENDER_SERVICE_OWNER = 'render-service';

/**
 * Builds pure rich-body HTML for a chat message row.
 *
 * @param {object} message Chat message object
 * @param {object} options Render options
 * @param {number} options.messageId Message index used as identity for formatting depth
 * @param {Function} options.formatMessage Formatting function with messageFormatting signature
 * @param {string} [options.mediaDisplay] Preferred media display mode
 * @param {number} [options.mediaIndex] Preferred gallery media index
 * @returns {object} Rich-body render result (HTML strings only; insertsDom is always false)
 */
export type FormatMessageFn = (
    text: string,
    name?: string,
    isSystem?: boolean,
    isUser?: boolean,
    messageId?: number,
    sanitizerOverrides?: Record<string, unknown>,
    isReasoning?: boolean,
) => string;

export interface ChatMessageRichBodyOptions {
    messageId?: number;
    formatMessage?: FormatMessageFn;
    mediaDisplay?: string;
    mediaIndex?: number;
}

export function buildChatMessageRichBodyRender(
    message: Record<string, any> | null | undefined,
    {
        messageId,
        formatMessage,
        mediaDisplay,
        mediaIndex,
    }: ChatMessageRichBodyOptions = {},
) {
    if (typeof formatMessage !== 'function') {
        throw new TypeError('buildChatMessageRichBodyRender requires formatMessage');
    }

    const mes = message ?? {};
    const extra = mes.extra ?? {};
    const descriptor = buildChatMessageRenderDescriptor(mes, { messageId });
    const resolvedMediaDisplay = resolveMediaDisplay(mes, mediaDisplay);
    const resolvedMediaIndex = resolveMediaIndex(mes, mediaIndex);
    const mediaAttachments = getMediaAttachments(mes);
    const fileAttachments = getFileAttachments(mes);
    const hasMedia = mediaAttachments.length > 0;
    const hasFiles = fileAttachments.length > 0;
    const hideMessageText = hasMedia && extra.inline_image === false;

    const sanitizerOverrides = extra.uses_system_ui
        ? { MESSAGE_ALLOW_SYSTEM_UI: true }
        : {};

    const sourceText = typeof extra.display_text === 'string'
        ? extra.display_text
        : (mes.mes ?? '');

    const messageHtml = formatMessage(
        sourceText,
        mes.name,
        Boolean(mes.is_system),
        Boolean(mes.is_user),
        messageId,
        sanitizerOverrides,
        false,
    );

    const reasoningSource = typeof extra.reasoning_display_text === 'string'
        ? extra.reasoning_display_text
        : (extra.reasoning ?? '');
    const reasoningHtml = reasoningSource
        ? formatMessage(reasoningSource, '', false, false, messageId, {}, true)
        : '';

    const biasSource = extra.bias;
    const biasHtml = biasSource !== undefined && biasSource !== ''
        ? formatMessage(biasSource, '', false, false, -1, {}, false)
        : '';

    const mediaHtml = hasMedia
        ? buildMediaHtml(mediaAttachments, {
            mediaDisplay: resolvedMediaDisplay,
            mediaIndex: resolvedMediaIndex,
            fallbackTitle: extra.title ?? '',
        })
        : '';

    const fileHtml = hasFiles
        ? buildFileHtml(fileAttachments)
        : '';

    return {
        owner: RENDER_SERVICE_OWNER,
        insertsDom: false,
        messageId,
        role: descriptor.role,
        state: descriptor.state,
        messageHtml,
        reasoningHtml,
        mediaHtml,
        fileHtml,
        biasHtml,
        mediaDisplay: resolvedMediaDisplay,
        mediaIndex: resolvedMediaIndex,
        flags: {
            hasReasoning: Boolean(reasoningHtml),
            hasBias: Boolean(biasHtml),
            hasMedia,
            hasAttachment: hasFiles,
            hideMessageText,
            usesSystemUi: Boolean(extra.uses_system_ui),
        },
        descriptor,
    };
}

/**
 * Resolve media display mode with the same defaults as the legacy path.
 * @param {object} message
 * @param {string} [override]
 * @returns {string}
 */
function resolveMediaDisplay(message: Record<string, any> | null | undefined, override?: string): string {
    const value = override
        || message?.extra?.media_display
        || MEDIA_DISPLAY.LIST;
    return (Object.values(MEDIA_DISPLAY) as string[]).includes(value) ? value : MEDIA_DISPLAY.LIST;
}

/**
 * Resolve gallery media index with the same defaults as the legacy path.
 * @param {object} message
 * @param {number} [override]
 * @returns {number}
 */
function resolveMediaIndex(message: Record<string, any> | null | undefined, override?: number): number {
    if (typeof override === 'number' && Number.isInteger(override) && override >= 0) {
        return override;
    }
    const value = Number(message?.extra?.media_index ?? 0);
    return Number.isInteger(value) && value >= 0 ? value : 0;
}

/**
 * @param {object} message
 * @returns {Array<object>}
 */
function getMediaAttachments(message: Record<string, any> | null | undefined): Array<Record<string, any>> {
    const media = message?.extra?.media;
    if (Array.isArray(media) && media.length > 0) {
        return media;
    }

    const attachments: Array<Record<string, any>> = [];
    if (message?.extra?.image) {
        attachments.push({
            type: MEDIA_TYPE.IMAGE,
            url: message.extra.image,
            title: message.extra.title ?? '',
        });
    }
    if (message?.extra?.image_url || message?.extra?.imageUrl) {
        attachments.push({
            type: MEDIA_TYPE.IMAGE,
            url: message.extra.image_url || message.extra.imageUrl,
            title: message.extra.title ?? '',
        });
    }
    if (Array.isArray(message?.extra?.images)) {
        for (const url of message.extra.images) {
            attachments.push({ type: MEDIA_TYPE.IMAGE, url, title: message.extra.title ?? '' });
        }
    }
    if (Array.isArray(message?.extra?.image_urls)) {
        for (const url of message.extra.image_urls) {
            attachments.push({ type: MEDIA_TYPE.IMAGE, url, title: message.extra.title ?? '' });
        }
    }
    if (message?.extra?.video) {
        attachments.push({
            type: MEDIA_TYPE.VIDEO,
            url: message.extra.video,
            title: message.extra.title ?? '',
        });
    }
    return attachments;
}

/**
 * @param {object} message
 * @returns {Array<object>}
 */
function getFileAttachments(message: Record<string, any> | null | undefined): Array<Record<string, any>> {
    if (Array.isArray(message?.extra?.files) && message.extra.files.length > 0) {
        return message.extra.files;
    }
    if (message?.extra?.file && typeof message.extra.file === 'object') {
        return [message.extra.file];
    }
    return [];
}

/**
 * @param {Array<object>} attachments
 * @param {object} options
 * @returns {string}
 */
function buildMediaHtml(
    attachments: Array<Record<string, any>>,
    { mediaDisplay, mediaIndex, fallbackTitle }: { mediaDisplay: string; mediaIndex: number; fallbackTitle: string },
): string {
    const p = chatMediaPresentationClasses;
    if (mediaDisplay === MEDIA_DISPLAY.GALLERY) {
        const index = Math.min(Math.max(mediaIndex, 0), attachments.length - 1);
        const selected = attachments[index];
        const block = buildMediaAttachmentHtml(selected, index, fallbackTitle);
        const controls = `<div class="mes_img_swipes ${p.swipes}">`
            + `<div title="Swipe left" class="right_menu_button mes_img_swipe_left ${p.swipeButton}" role="button" aria-label="Swipe left" tabindex="0">${inlineSvgIcon('chevron-left', { size: '1.15em' })}</div>`
            + `<div class="mes_img_swipe_counter ${p.swipeCounter}">${index + 1}/${attachments.length}</div>`
            + `<div title="Swipe right" class="right_menu_button mes_img_swipe_right ${p.swipeButton}" role="button" aria-label="Swipe right" tabindex="0">${inlineSvgIcon('chevron-right', { size: '1.15em' })}</div>`
            + '</div>';
        return injectGalleryControls(block, controls, p);
    }

    return attachments
        .map((attachment, index) => buildMediaAttachmentHtml(attachment, index, fallbackTitle, p))
        .join('');
}

/**
 * @param {object} attachment
 * @param {number} index
 * @param {string} fallbackTitle
 * @returns {string}
 */
function buildMediaAttachmentHtml(
    attachment: Record<string, any>,
    index: number,
    fallbackTitle: string,
    p = chatMediaPresentationClasses,
): string {
    const type = attachment?.type || MEDIA_TYPE.IMAGE;
    const url = escapeHtml(attachment?.url ?? '');
    const title = escapeHtml(attachment?.title || fallbackTitle || '');

    switch (type) {
        case MEDIA_TYPE.VIDEO:
            return [
                `<div class="mes_media_container mes_video_container ${p.videoContainer} ${p.videoActive}" data-index="${index}">`,
                `<div class="mes_video_controls ${p.videoControls}">`,
                `<div title="Expand and zoom" class="right_menu_button mes_media_enlarge ${p.swipeButton}">${inlineSvgIcon('magnifying-glass', { size: '1.15em' })}</div>`,
                `<div title="Caption" class="right_menu_button mes_img_caption ${p.caption}">${inlineSvgIcon('envelope-open-text', { size: '1.15em' })}</div>`,
                `<div title="Delete" class="right_menu_button mes_media_delete ${p.swipeButton}">${inlineSvgIcon('trash-can', { size: '1.15em' })}</div>`,
                '</div>',
                `<video class="mes_video ${p.video}" controls preload="metadata" src="${url}" title="${title}"></video>`,
                '</div>',
            ].join('');
        case MEDIA_TYPE.AUDIO:
            return [
                `<div class="mes_media_container mes_audio_container audio-player ${p.fileWrapper}" data-index="${index}">`,
                `<audio class="mes_audio" preload="auto" hidden src="${url}" title="${title}"></audio>`,
                '<div class="audio-player-header">',
                '<div class="audio-player-title">Audio</div>',
                `<div class="right_menu_button mes_media_delete" title="Delete">${inlineSvgIcon('trash-can')}</div>`,
                '</div>',
                '<div class="audio-player-controls">',
                `<button class="audio-player-play-pause right_menu_button" title="Play" type="button" aria-label="Play">${inlineSvgIcon('play')}</button>`,
                '<div class="audio-player-time">',
                '<span class="audio-player-current-time">0:00</span>',
                '<span class="audio-player-time-separator">/</span>',
                '<span class="audio-player-total-time">0:00</span>',
                '</div>',
                '<div class="audio-player-progress"><div class="audio-player-progress-bar"></div></div>',
                '<div class="audio-player-volume-control">',
                `<button class="audio-player-volume right_menu_button" title="Mute" type="button" aria-label="Mute">${inlineSvgIcon('volume-high')}</button>`,
                '</div>',
                '</div>',
                '</div>',
            ].join('');
        case MEDIA_TYPE.IMAGE:
        default:
            return [
                `<div class="mes_media_container mes_img_container ${p.imgContainer}" data-index="${index}">`,
                `<div class="mes_img_controls ${p.imgControls}">`,
                `<div title="Expand and zoom" class="right_menu_button mes_media_enlarge ${p.swipeButton}">${inlineSvgIcon('magnifying-glass', { size: '1.15em' })}</div>`,
                `<div title="Caption" class="right_menu_button mes_img_caption ${p.caption}">${inlineSvgIcon('envelope-open-text', { size: '1.15em' })}</div>`,
                `<div title="Delete" class="right_menu_button mes_media_delete ${p.swipeButton}">${inlineSvgIcon('trash-can', { size: '1.15em' })}</div>`,
                '</div>',
                `<img class="mes_img ${String(p.img)}" src="${url}" title="${title}" />`,
                '</div>',
            ].join('');
    }
}

/**
 * @param {string} blockHtml
 * @param {string} controlsHtml
 * @returns {string}
 */
function injectGalleryControls(
    blockHtml: string,
    controlsHtml: string,
    p = chatMediaPresentationClasses,
): string {
    // Insert gallery controls before the closing div of the media container and mark swipes.
    return blockHtml
        .replace('class="mes_media_container', `class="mes_media_container img_swipes ${p.imageContainer(true, true)}`)
        .replace(/<\/div>\s*$/, `${controlsHtml}</div>`);
}

/**
 * @param {Array<object>} files
 * @returns {string}
 */
function buildFileHtml(files: Array<Record<string, any>>): string {
    return files.map((file, index) => {
        const name = escapeHtml(file?.name ?? '');
        const nameAttr = escapeHtml(file?.name ?? '');
        const sizeText = humanFileSize(file?.size ?? 0);
        const sizeAttr = escapeHtml(String(file?.size ?? ''));
        return [
            `<div class="mes_media_container mes_file_container" data-index="${index}">`,
            `<div class="mes_file_icon">${inlineSvgIcon('file-alt', { size: '1.15em' })}</div>`,
            `<div class="mes_file_name" title="${nameAttr}">${name}</div>`,
            `<div class="mes_file_size" title="${sizeAttr}">${escapeHtml(sizeText)}</div>`,
            `<div class="right_menu_button mes_file_open" title="View contents">${inlineSvgIcon('magnifying-glass')}</div>`,
            `<div class="right_menu_button mes_file_delete" title="Remove the file">${inlineSvgIcon('trash-can')}</div>`,
            '</div>',
        ].join('');
    }).join('');
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function escapeHtml(value: unknown): string {
    return toSafeString(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
