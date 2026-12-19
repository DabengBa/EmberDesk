import toastr from '../../../compat/workspace-notifications.js';
import { buildChatMessageRichBodyRender } from './chat-message-render-service.js';
import { getChatMessageUiPorts } from './ui-ports.js';
import { highlightCodeBlock } from './highlight-code-block.js';
import { requireMessageShellContext } from '../message-shell-context.ts';
function shell() {
    return requireMessageShellContext();
}
const state = new Proxy({}, {
    get: (_, key) => shell().state[key],
    set: (_, key, value) => {
        shell().state[key] = value;
        return true;
    },
    has: (_, key) => key in shell().state,
    ownKeys: () => Reflect.ownKeys(shell().state),
    getOwnPropertyDescriptor: (_, key) => Object.getOwnPropertyDescriptor(shell().state, key),
});
const copyText = (...args) => shell().copyText(...args);
const mountReactMainChatMessageListPanel = (...args) => shell().mountReactMainChatMessageListPanel(...args);
const scheduleMainChatMessageListPanelRefresh = (...args) => shell().scheduleMainChatMessageListPanelRefresh(...args);
const t = (...args) => shell().t(...args);
import { ensureMessageMediaIsArray, getMediaDisplay, getMediaIndex, appendMediaToMessage } from './message-service-media.js';
import { messageFormatting } from './message-service-formatting.js';
import { cleanUpMessage, processImageAttachment, replaceGenerationRecoveryMessage, saveReply } from './message-service-reply.js';
import { formatGenerationTimer, scrollChatToBottom, scrollOnMediaLoad, getCharacterAvatar, formatCharacterAvatar } from './message-service-scroll.js';
export { ensureMessageMediaIsArray, getMediaDisplay, getMediaIndex, appendMediaToMessage, messageFormatting, cleanUpMessage, processImageAttachment, replaceGenerationRecoveryMessage, saveReply, formatGenerationTimer, scrollChatToBottom, scrollOnMediaLoad, getCharacterAvatar, formatCharacterAvatar };
/**
 * Re-renders a message block with updated content.
 * @param {number} messageId Message ID
 * @param {object} message Message object
 * @param {object} [options={}] Optional arguments
 * @param {boolean} [options.rerenderMessage=true] Retained for compatibility; React renders from the model.
 */
export function updateMessageBlock(messageId, message, _options = {}) {
    if (message && state.chat[messageId] !== message) {
        state.chat[messageId] = message;
    }
    void mountReactMainChatMessageListPanel();
}
export function addCopyToCodeBlocks(messageElement) {
    const skipFrontend = state.power_user?.frontend_frames?.skip_highlight !== false;
    const codeBlocks = messageElement?.querySelectorAll('pre code') ?? [];
    for (const codeElement of codeBlocks) {
        if (skipFrontend && getChatMessageUiPorts().isFrontendContent(codeElement.closest('pre')?.textContent)) {
            continue;
        }
        if (codeElement.querySelector?.('.code-copy')) continue;
        const copyButton = document.createElement('i');
        copyButton.classList.add('fa-solid', 'fa-copy', 'code-copy', 'interactable');
        copyButton.title = 'Copy code';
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
export function getMessageTextHTML(message, { messageId = state.chat.indexOf(message) }) {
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
function buildChatMessageRichBody(message, { messageId = state.chat.indexOf(message) } = {}) {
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
export function addOneMessage(_mes, { insertAfter = null, scroll = true, insertBefore = null, forceId: _forceId = null } = {}) {
    void mountReactMainChatMessageListPanel();
    if (!insertAfter && !insertBefore && scroll) {
        scrollChatToBottom({ waitForFrame: true });
    }
}
/** Compatibility adapter: React owns the message row. */
export function updateMessageElement(_mes, { messageElement } = {}) {
    scheduleMainChatMessageListPanelRefresh();
    return messageElement;
}
