import { transitionOpacity } from '../../lib/chat/ui-motion.ts';
import { animation_duration } from '../../lib/workspace-motion.ts';
import { chat, chat_metadata } from '../../stores/chat-store.ts';
import { MEDIA_SOURCE, MEDIA_TYPE } from '../../lib/constants.ts';

export interface ParsedImage {
    image?: string;
    title?: string;
    inline?: boolean;
}

export interface MainChatMessageUiDeps {
    getChatElement: () => HTMLElement | null;
    setMainChatMessageUiFlag: (flag: string, value: boolean) => void;
    setMainChatMessageUiState: (messageId: number, patch: Record<string, unknown>) => void;
}

export function createMainChatRuntimeMessageUi(deps: MainChatMessageUiDeps) {
    const { getChatElement, setMainChatMessageUiFlag, setMainChatMessageUiState } = deps;

    function flashComposerSendBlocked() {
        const sendForm = document.getElementById('send_form');
        if (!sendForm) {
            return;
        }
        sendForm.classList.remove('composer-send-blocked');
        sendForm.getBoundingClientRect();
        sendForm.classList.add('composer-send-blocked');
    }

    function removeLastMessage() {
        return new Promise<void>((resolve) => {
            const lastMes = (Array.from(getChatElement()?.children ?? []) as HTMLElement[])
                .filter(element => element.matches('.mes'))
                .at(-1);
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

    function setInContextMessages(msgInContextCount: number, _type?: unknown) {
        const lastMessageId = Math.max(0, chat.length - msgInContextCount);
        chat_metadata.lastInContextMessageId = lastMessageId;
        setMainChatMessageUiFlag('lastInContext', false);
        setMainChatMessageUiState(lastMessageId, { lastInContext: true });
    }

    /**
     * Saves the image to the message object.
     */
    function saveImageToMessage(img: ParsedImage, mes: Record<string, unknown> | null | undefined) {
        if (mes && img.image) {
            if (!mes.extra || typeof mes.extra !== 'object') {
                mes.extra = {};
            }
            const extra = mes.extra as Record<string, unknown>;
            if (!Array.isArray(extra.media)) {
                extra.media = [];
            }
            (extra.media as unknown[]).push({ url: img.image, type: MEDIA_TYPE.IMAGE, title: img.title, source: MEDIA_SOURCE.API });
            extra.inline_image = img.inline;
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
