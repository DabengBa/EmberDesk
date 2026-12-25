import toastr from '../../notifications.ts';
import { inlineSvgIcon } from '../../icons/inline-svg';
import { buildChatMessageRichBodyRender } from './chat-message-render-service.ts';
import { getChatMessageUiPorts } from './ui-ports.ts';
import { highlightCodeBlock } from './highlight-code-block.ts';
import { requireMessageShellContext } from '../message-shell-context.ts';
function shell() {
    return requireMessageShellContext();
}
const state: Record<string, any> = new Proxy({} as Record<string, any>, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});
const copyText = (...args: any[]) => shell().copyText(...args);
const mountReactMainChatMessageListPanel = (...args: any[]) => shell().mountReactMainChatMessageListPanel(...args);
const scheduleMainChatMessageListPanelRefresh = (...args: any[]) => shell().scheduleMainChatMessageListPanelRefresh(...args);
const t = (...args: any[]) => shell().t(...args);
import { ensureMessageMediaIsArray, getMediaDisplay, getMediaIndex, appendMediaToMessage } from './message-service-media.ts';
import { messageFormatting } from './message-service-formatting.ts';
import { cleanUpMessage, processImageAttachment, replaceGenerationRecoveryMessage, saveReply } from './message-service-reply.ts';
import { formatGenerationTimer, scrollChatToBottom, scrollOnMediaLoad, getCharacterAvatar, formatCharacterAvatar } from './message-service-scroll.ts';
export { ensureMessageMediaIsArray, getMediaDisplay, getMediaIndex, appendMediaToMessage, messageFormatting, cleanUpMessage, processImageAttachment, replaceGenerationRecoveryMessage, saveReply, formatGenerationTimer, scrollChatToBottom, scrollOnMediaLoad, getCharacterAvatar, formatCharacterAvatar };
/**
 * Re-renders a message block with updated content.
 * @param {number} messageId Message ID
 * @param {object} message Message object
 * @param {object} [options={}] Optional arguments
 * @param {boolean} [options.rerenderMessage=true] Retained for compatibility; React renders from the model.
 */
export function updateMessageBlock(
    messageId: number,
    message?: Record<string, any> | null,
    _options: { rerenderMessage?: boolean } = {},
): void {
    if (message && state.chat[messageId] !== message) {
        state.chat[messageId] = message;
    }
    void mountReactMainChatMessageListPanel();
}
export function addCopyToCodeBlocks(messageElement: ParentNode | null | undefined): void {
    const skipFrontend = state.power_user?.frontend_frames?.skip_highlight !== false;
    const codeBlocks = messageElement?.querySelectorAll<HTMLElement>('pre code') ?? [];
    for (const codeElement of codeBlocks) {
        if (skipFrontend && getChatMessageUiPorts().isFrontendContent(codeElement.closest('pre')?.textContent)) {
            continue;
        }
        if (codeElement.querySelector?.('.code-copy')) continue;
        const copyButton = document.createElement('button');
        copyButton.type = 'button';
        copyButton.classList.add('code-copy', 'interactable');
        copyButton.innerHTML = inlineSvgIcon('copy');
        copyButton.title = 'Copy code';
        copyButton.setAttribute('aria-label', 'Copy code');
        highlightCodeBlock(state.hljs, codeElement, copyButton);
        codeElement.appendChild(copyButton);
        copyButton.addEventListener('click', function (e) {
            e.stopPropagation();
        });
        copyButton.addEventListener('pointerup', async function () {
            const text = codeElement.textContent;
            await copyText(text);
            toastr.info(t`Copied!`, '', { timeOut: 2000 });
        });
    }
}
/**
 * Gets messageFormatting for a ChatMessage object.
 * @param {ChatMessage} message
 * @param {object} options Options
 * @param {number} [options.messageId] Message ID
 * @returns {string} Formatted message HTML
 */
export function getMessageTextHTML(
    message: Record<string, any>,
    { messageId = state.chat.indexOf(message) }: { messageId?: number } = {},
): string {
    return buildChatMessageRichBody(message, { messageId }).messageHtml;
}
/**
 * Builds pure rich-body HTML via the framework-neutral render service.
 * The service does not insert DOM; callers apply the returned HTML strings.
 * @param {ChatMessage} message
 * @param {object} options
 * @param {number} [options.messageId]
 * @returns {ReturnType<typeof buildChatMessageRichBodyRender>}
 */
function buildChatMessageRichBody(
    message: Record<string, any>,
    { messageId = state.chat.indexOf(message) }: { messageId?: number } = {},
) {
    return buildChatMessageRichBodyRender(message, {
        messageId,
        formatMessage: messageFormatting,
        mediaDisplay: getMediaDisplay(message),
        mediaIndex: getMediaIndex(message),
    });
}
/**
 * Adds a single message to the chat.
 * @param {ChatMessage} mes Message object
 * @param {object} [options] Options
 * @param {number} [options.insertAfter=null] Message ID to insert the new message after
 * @param {boolean} [options.scroll=true] Whether to scroll to the new message
 * @param {number} [options.insertBefore=null] Message ID to insert the new message before
 * @param {number} [options.forceId=null] Force the message ID
 * @returns {HTMLElement|undefined} The message element, or undefined when React owns rendering
 */
export interface AddOneMessageOptions {
    insertAfter?: number | null;
    scroll?: boolean;
    insertBefore?: number | null;
    forceId?: number | null;
}

export function addOneMessage(
    _mes?: Record<string, any>,
    { insertAfter = null, scroll = true, insertBefore = null, forceId: _forceId = null }: AddOneMessageOptions = {},
): void {
    void mountReactMainChatMessageListPanel();
    if (!insertAfter && !insertBefore && scroll) {
        scrollChatToBottom({ waitForFrame: true });
    }
}
/** Compatibility adapter: React owns the message row. */
export function updateMessageElement(
    _mes?: Record<string, any>,
    { messageElement }: { messageElement?: HTMLElement | null } = {},
): HTMLElement | null | undefined {
    scheduleMainChatMessageListPanelRefresh();
    return messageElement;
}
