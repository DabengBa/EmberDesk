import { transitionOpacity } from '../../lib/chat/ui-motion.ts';
import { animation_duration } from '/react/login/workspace/motion.js';
import { chat, chat_metadata } from '/react/login/workspace/chat-state.js';
import { MEDIA_SOURCE, MEDIA_TYPE } from '../../lib/constants.ts';

export function createMainChatRuntimeMessageUi(deps) {
    const { getChatElement, setMainChatMessageUiFlag, setMainChatMessageUiState } = deps;

    function flashComposerSendBlocked() {
        const sendForm = document.getElementById('send_form');
        if (!sendForm) {
            return;
        }
        sendForm.classList.remove('composer-send-blocked');
        void sendForm.offsetWidth;
        sendForm.classList.add('composer-send-blocked');
    }

    function removeLastMessage() {
        return new Promise((resolve) => {
            const lastMes = Array.from(getChatElement()?.children ?? []).filter(element => element.matches('.mes')).at(-1);
            if (!lastMes) {
                return resolve();
            }
            transitionOpacity(lastMes, {
                opacity: 0,
                duration: animation_duration,
                complete: () => lastMes.remove(),
                settled: resolve,
            });
        });
    }

    function setInContextMessages(msgInContextCount, _type) {
        const lastMessageId = Math.max(0, chat.length - msgInContextCount);
        chat_metadata.lastInContextMessageId = lastMessageId;
        setMainChatMessageUiFlag('lastInContext', false);
        setMainChatMessageUiState(lastMessageId, { lastInContext: true });
    }

    /**
     * Saves the image to the message object.
     * @param {ParsedImage} img Image object
     * @param {ChatMessage} mes Chat message object
     * @typedef {{ image?: string, title?: string, inline?: boolean }} ParsedImage
     */
    function saveImageToMessage(img, mes) {
        if (mes && img.image) {
            if (!mes.extra || typeof mes.extra !== 'object') {
                mes.extra = {};
            }
            if (!Array.isArray(mes.extra.media)) {
                mes.extra.media = [];
            }
            mes.extra.media.push({ url: img.image, type: MEDIA_TYPE.IMAGE, title: img.title, source: MEDIA_SOURCE.API });
            mes.extra.inline_image = img.inline;
        }
    }

    function getSlideToggleOptions() {
        return {
            miliseconds: animation_duration * 1.5,
            transitionFunction: animation_duration > 0 ? 'ease-in-out' : 'step-start',
        };
    }

    return {
        flashComposerSendBlocked,
        removeLastMessage,
        setInContextMessages,
        saveImageToMessage,
        getSlideToggleOptions,
    };
}
