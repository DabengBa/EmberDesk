import { eventSource, event_types } from '../../events.ts';
import { requireMessageShellContext } from '../message-shell-context.ts';

import { uuidv4 } from '../../utils/index.ts';
import { addOneMessage } from './message-service.ts';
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
const escapeRegex = (...args: any[]) => shell().escapeRegex(...args);
const getGeneratingApi = (...args: any[]) => shell().getGeneratingApi(...args);
const getGeneratingModel = (...args: any[]) => shell().getGeneratingModel(...args);
const getMessageTimeStamp = (...args: any[]) => shell().getMessageTimeStamp(...args);
const getRegexedString = (...args: any[]) => shell().getRegexedString(...args);
const getStoppingStrings = (...args: any[]) => shell().getStoppingStrings(...args);
const isDataURL = (...args: any[]) => shell().isDataURL(...args);
const onlyUnique = (...args: any[]) => shell().onlyUnique(...args);
const saveBase64AsFile = (...args: any[]) => shell().saveBase64AsFile(...args);
const saveImageToMessage = (...args: any[]) => shell().saveImageToMessage(...args);

export interface CleanUpMessageOptions {
    getMessage?: string;
    displayIncompleteSentences?: boolean;
    stoppingStrings?: string[] | null;
    trimNames?: boolean;
    trimWrongNames?: boolean;
}

export function cleanUpMessage(
    options: CleanUpMessageOptions | string = {},
    ...legacyArgs: any[]
): string {
    let getMessage: string | undefined;
    let stoppingStrings: string[] | null = null;
    let trimNames = true;
    let trimWrongNames = true;
    if (typeof options === 'object' && options !== null) {
        ({
            getMessage,
            stoppingStrings = null,
            trimNames = true,
            trimWrongNames = true,
        } = options);
    } else {
        console.trace('cleanUpMessage called with positional arguments. Please use an object instead.');
        getMessage = options;
        [, stoppingStrings = null, trimNames = true, trimWrongNames = true] = legacyArgs;
    }
    if (!getMessage) {
        return '';
    }
    let messageText: string = getMessage;
    // Allow for caching of stopping strings. getStoppingStrings is an expensive function, especially with macros
    // enabled, so for streaming, we call it once and then pass it into each cleanUpMessage call.
    const resolvedStoppingStrings: string[] = stoppingStrings ?? getStoppingStrings(state.main_api) ?? [];
    for (const stoppingString of resolvedStoppingStrings) {
        if (stoppingString.length) {
            for (let j = stoppingString.length; j > 0; j--) {
                if (messageText.slice(-j) === stoppingString.slice(0, j)) {
                    messageText = messageText.slice(0, -j);
                    break;
                }
            }
        }
    }
    // Regex uses vars, so add before formatting
    messageText = getRegexedString(messageText, state.regex_placement.AI_OUTPUT);
    // trailing invisible whitespace before every newlines, on a multiline string
    // "trailing whitespace on newlines       \nevery line of the string    \n?sample text" ->
    // "trailing whitespace on newlines\nevery line of the string\nsample text"
    messageText = messageText.replace(/[^\S\r\n]+$/gm, '');
    if (trimWrongNames) {
        // Delete the entire response if it starts with "{{user}}:"
        // Also delete any trailing text that starts with the wrong name.
        // This only occurs if the corresponding "power_user.allow_nameX_display" is false.
        const wrongName = state.name1;
        if (wrongName) {
            // If the message starts with the wrong name, delete the entire response
            let startIndex = messageText.indexOf(`${wrongName}:`);
            if (startIndex === 0) {
                messageText = '';
                console.debug(`Message started with the wrong name: "${wrongName}" - response was deleted.`);
            }
            // If there is trailing text starting with the wrong name, trim it off.
            startIndex = messageText.indexOf(`\n${wrongName}:`);
            if (startIndex >= 0) {
                messageText = messageText.substring(0, startIndex);
            }
        }
    }
    if (messageText.indexOf('<|endoftext|>') != -1) {
        messageText = messageText.substring(0, messageText.indexOf('<|endoftext|>'));
    }
    if (state.name2) {
        const name2Escaped = escapeRegex(state.name2);
        messageText = messageText.replace(new RegExp(`(^|\n)${name2Escaped}:\\s*`, 'g'), '$1');
    }
    if (trimNames) {
        // Trim "{{char}}:" from the beginning.
        // Only applied when the corresponding "power_user.allow_nameX_display" is false.
        const nameToTrim2 = state.name2;
        if (nameToTrim2 && messageText.startsWith(nameToTrim2 + ':')) {
            messageText = messageText.replace(nameToTrim2 + ':', '');
            messageText = messageText.trimStart();
        }
    }
    if (!state.PromptReasoning.getLatestPrefix()) {
        messageText = messageText.trim();
    }
    return messageText;
}
/**
 * Adds an image to the message.
 * @param {object} message Message object
 * @param {object} sources Image sources
 * @param {string[]} [sources.imageUrls] Image URLs
 * @param {() => boolean} [sources.ownsRun] Live generation ownership, if applicable.
 *
 * @returns {Promise<void>}
 */
export async function processImageAttachment(
    message: Record<string, any>,
    { imageUrls, ownsRun = () => true }: { imageUrls?: string[]; ownsRun?: () => boolean },
): Promise<void> {
    if (!Array.isArray(imageUrls) || imageUrls.length === 0) {
        return;
    }
    for (const [index, imageUrl] of imageUrls.filter(onlyUnique).entries()) {
        if (!ownsRun()) return;
        if (!imageUrl) {
            continue;
        }
        let url = imageUrl;
        if (isDataURL(url)) {
            const fileName = `inline_image_${Date.now().toString()}_${index}`;
            const match = /^data:(.*?);base64,(.*)$/.exec(imageUrl);
            if (!match) {
                continue;
            }
            const [, mime, base64] = match;
            url = await saveBase64AsFile(base64, message.name, fileName, mime.split('/')[1]);
        }
        if (!ownsRun()) return;
        saveImageToMessage({ image: url, inline: true }, message);
    }
}

export interface ReplaceGenerationRecoveryOptions {
    type: string;
    getMessage: string;
    title?: string;
    reasoning?: string;
    imageUrls?: string[];
    reasoningSignature?: string | null;
    ownsRun?: () => boolean;
    render: (message: Record<string, any>, messageId: number) => void;
}

export async function replaceGenerationRecoveryMessage(
    messageId: number,
    {
        type,
        getMessage,
        title = '',
        reasoning = '',
        imageUrls = [],
        reasoningSignature = null,
        ownsRun = () => true,
        render,
    }: ReplaceGenerationRecoveryOptions,
): Promise<SaveReplyResult | null> {
    const targetChat = state.chat;
    const message = targetChat[messageId];
    if (typeof messageId !== 'number' || messageId < 0 || !message || message.is_user || message.is_system) return null;
    const isCurrent = () => ownsRun() && state.chat === targetChat && targetChat[messageId] === message;
    if (!isCurrent()) return null;
    const staged = {
        ...message,
        title,
        mes: getMessage,
        gen_started: state.generation_started,
        gen_finished: new Date(),
        send_date: getMessageTimeStamp(),
        extra: {
            ...message.extra,
            ...(Array.isArray(message.extra?.media) ? { media: [...message.extra.media] } : {}),
            api: getGeneratingApi(),
            model: getGeneratingModel(),
            reasoning: String(reasoning ?? ''),
            reasoning_duration: null,
            reasoning_signature: reasoningSignature,
        },
    };
    await processImageAttachment(staged, { imageUrls, ownsRun: isCurrent });
    if (!isCurrent()) return null;
    Object.assign(message, staged);
    render(message, messageId);
    await eventSource.emit(event_types.MESSAGE_RECEIVED, messageId, type);
    if (!isCurrent()) return null;
    await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, messageId, type);
    return { type, getMessage };
}
/**
 * Saves a resulting message to the chat.
 * @param {SaveReplyParams} params
 * @returns {Promise<SaveReplyResult>} Promise when the message is saved
 *
 * @typedef {object} SaveReplyParams
 * @property {string} type Type of generation
 * @property {string} getMessage Generated message
 * @property {boolean} [fromStreaming] If the message is from streaming
 * @property {string} [title] Message tooltip
 * @property {string} [reasoning] Message reasoning
 * @property {string[]} [imageUrls] Links to images
 * @property {string?} [reasoningSignature] Encrypted signature of the reasoning text
 * @property {() => boolean} [ownsRun] Live generation ownership, if applicable
 * @property {(message: object) => void} [onMessageCreated] Receives the exact committed message, if any
 *
 * @typedef {object} SaveReplyResult
 * @property {string} type Type of generation
 * @property {string} getMessage Generated message
 */
export interface SaveReplyParams {
    type: string;
    getMessage: string;
    fromStreaming?: boolean;
    title?: string;
    reasoning?: string;
    imageUrls?: string[];
    reasoningSignature?: string | null;
    ownsRun?: () => boolean;
    onMessageCreated?: (message: Record<string, any>) => void;
}

export interface SaveReplyResult {
    type: string;
    getMessage: string;
}

export async function saveReply(
    paramsOrType: SaveReplyParams | string,
    ...legacyArgs: any[]
): Promise<SaveReplyResult> {
    let type: string;
    let getMessage: string;
    let fromStreaming = false;
    let title = '';
    let reasoning = '';
    let imageUrls: string[] = [];
    let reasoningSignature: string | null = null;
    let ownsRun: () => boolean = () => true;
    let onMessageCreated: ((message: Record<string, any>) => void) | undefined;

    // Backward compatibility
    if (typeof paramsOrType === 'object' && paramsOrType !== null) {
        ({
            type,
            getMessage,
            fromStreaming = false,
            title = '',
            reasoning = '',
            imageUrls = [],
            reasoningSignature = null,
            ownsRun = () => true,
            onMessageCreated,
        } = paramsOrType);
    } else {
        console.trace('saveReply called with positional arguments. Please use an object instead.');
        type = paramsOrType;
        [getMessage, fromStreaming = false, title = '', reasoning = '', imageUrls = [], reasoningSignature = null] = legacyArgs;
    }
    if (!reasoning) {
        reasoning = '';
    }
    const generationFinished = new Date();
    console.debug('entering chat update routine');
    const targetChat = state.chat;
    const isCurrent = () => state.chat === targetChat && ownsRun();
    if (!isCurrent()) return { type, getMessage };
    const newMessage: Record<string, any> = {};
    newMessage.extra = { id: uuidv4() };
    newMessage.name = state.name2;
    newMessage.is_user = false;
    newMessage.send_date = getMessageTimeStamp();
    newMessage.extra.api = getGeneratingApi();
    newMessage.extra.model = getGeneratingModel();
    newMessage.extra.reasoning = reasoning;
    newMessage.extra.reasoning_duration = null;
    newMessage.extra.reasoning_signature = reasoningSignature;
    getMessage = String(getMessage ?? '').trim();
    newMessage.mes = getMessage;
    newMessage.title = title;
    newMessage.gen_started = state.generation_started;
    newMessage.gen_finished = generationFinished;
    await processImageAttachment(newMessage, { imageUrls, ownsRun: isCurrent });
    if (!isCurrent()) return { type, getMessage };
    targetChat.push(newMessage);
    const chat_id = targetChat.length - 1;
    onMessageCreated?.(newMessage);
    if (!fromStreaming) await eventSource.emit(event_types.MESSAGE_RECEIVED, chat_id, type);
    if (!isCurrent() || targetChat[chat_id] !== newMessage) return { type, getMessage };
    addOneMessage(newMessage);
    if (!fromStreaming) await eventSource.emit(event_types.CHARACTER_MESSAGE_RENDERED, chat_id, type);
    return { type, getMessage };
}
