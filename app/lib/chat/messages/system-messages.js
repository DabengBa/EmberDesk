import { chat } from '../../../stores/chat-store.ts';
import { system_avatar, systemUserName } from '../../constants.ts';
import { setSending } from '../../generation/shared-state-runtime.ts';
import { t } from '../../i18n/runtime.ts';
import { addOneMessage } from './message-service.js';
import { getChatMessageUiPorts } from './ui-ports.js';


import { renderTemplateAsync } from '../../templates.ts';
import { uuidv4 } from '../../utils/index.ts';

/** @type {Record<string, ChatMessage>} */
export const system_messages = {};
/** @type {ChatMessage[]} */
export const SAFETY_CHAT = [];

/**
 * @enum {string} System message types
 */
export const system_message_types = {
    HELP: 'help',
    EMPTY: 'empty',
    GENERIC: 'generic',
    NARRATOR: 'narrator',
    COMMENT: 'comment',

    FORMATTING: 'formatting',
    HOTKEYS: 'hotkeys',
    MACROS: 'macros',
    ASSISTANT_NOTE: 'assistant_note',
};

export async function initSystemMessages() {
    /** @type {ChatMessage} */
    const defaultMessage = {
        name: systemUserName,
        force_avatar: system_avatar,
        is_user: false,
        is_system: true,
        extra: {},
    };
    /** @type {Record<string, ChatMessage>} */
    const result = {
        /** @type {ChatMessage} */
        help: {
            ...defaultMessage,
            extra: {},
            mes: await renderTemplateAsync('help'),
        },

        /** @type {ChatMessage} */
        hotkeys: {
            ...defaultMessage,
            extra: {},
            mes: await renderTemplateAsync('hotkeys'),
        },
        /** @type {ChatMessage} */
        formatting: {
            ...defaultMessage,
            extra: {},
            mes: await renderTemplateAsync('formatting'),
        },
        /** @type {ChatMessage} */
        macros: {
            ...defaultMessage,
            extra: {},
            mes: '',
        },
        /** @type {ChatMessage} */
        empty: {
            ...defaultMessage,
            extra: {},
            mes: 'No one hears you. <b>Hint&#58;</b> choose a character to start chatting.',
        },
        /** @type {ChatMessage} */
        generic: {
            ...defaultMessage,
            extra: {},
            mes: 'Generic system message. User `text` parameter to override the contents',
        },
        /** @type {ChatMessage} */
        assistant_note: {
            ...defaultMessage,
            mes: await renderTemplateAsync('assistantNote'),
            extra: {
                uses_system_ui: true,
                isSmallSys: true,
            },
        },
    };

    Object.assign(system_messages, result);

    /** @type {ChatMessage} */
    const safetyMessage = {
        name: systemUserName,
        force_avatar: system_avatar,
        is_system: true,
        is_user: false,
        send_date: getChatMessageUiPorts().getMessageTimeStamp(),
        mes: t`You deleted a character/chat and arrived back here for safety reasons! Pick another character!`,
    };
    SAFETY_CHAT.splice(0, SAFETY_CHAT.length, safetyMessage);
}


/**
 * Gets a system message by type.
 * @param {string} type Type of system message
 * @param {string} [text] Text to be sent
 * @param {ChatMessageExtra} [extra] Additional data to be added to the message
 * @returns {ChatMessage} System message object
 */
export function getSystemMessageByType(type, text, extra = {}) {
    const systemMessage = system_messages[type];

    if (!systemMessage) {
        return;
    }

    const baseExtra = systemMessage.extra && typeof systemMessage.extra === 'object'
        ? structuredClone(systemMessage.extra)
        : {};
    const newMessage = {
        ...systemMessage,
        send_date: getChatMessageUiPorts().getMessageTimeStamp(),
        extra: { ...baseExtra, ...extra },
    };

    if (text) {
        newMessage.mes = text;
    }

    newMessage.extra.type = type;
    if (typeof newMessage.extra.id !== 'string' || !newMessage.extra.id) {
        newMessage.extra.id = uuidv4();
    }
    return newMessage;
}

/**
 * Sends a system message to the chat.
 * @param {string} type Type of system message
 * @param {string} [text] Text to be sent
 * @param {ChatMessageExtra} [extra] Additional data to be added to the message
 */
export function sendSystemMessage(type, text, extra = {}) {
    const newMessage = getSystemMessageByType(type, text, extra);
    chat.push(newMessage);
    addOneMessage(newMessage);
    setSending(false);
}

document.addEventListener('click', function (e) {
    const target = e.target?.nodeType === 3 ? e.target.parentElement : e.target;
    const link = target?.closest?.('[data-displayHelp]');
    if (!link) return;
    e.preventDefault();
    const page = String(link.getAttribute('data-displayHelp')).trim().toLowerCase();

    switch (page) {
        case 'format':
        case 'formatting':
        case 'formats':
        case 'chat formatting':
        case '2':
            sendSystemMessage(system_message_types.FORMATTING);
            break;
        case 'hotkeys':
        case 'hotkey':
        case '3':
            sendSystemMessage(system_message_types.HOTKEYS);
            if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
                window.dispatchEvent(new CustomEvent('emberdesk:open-hotkeys-cheatsheet'));
            }
            break;
        case 'macros':
        case 'macro':
        case '4':
            sendSystemMessage(system_message_types.MACROS);
            break;
        default:
            sendSystemMessage(system_message_types.HELP);
            break;
    }
});
