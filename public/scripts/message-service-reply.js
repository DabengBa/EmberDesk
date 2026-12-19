import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { requireMessageShellContext } from '/react/login/workspace/foundation.js';

import { uuidv4 } from './utils.js';
import { addOneMessage } from './message-service.js';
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
const escapeRegex = (...args) => shell().escapeRegex(...args);
const getGeneratingApi = (...args) => shell().getGeneratingApi(...args);
const getGeneratingModel = (...args) => shell().getGeneratingModel(...args);
const getMessageTimeStamp = (...args) => shell().getMessageTimeStamp(...args);
const getRegexedString = (...args) => shell().getRegexedString(...args);
const getStoppingStrings = (...args) => shell().getStoppingStrings(...args);
const isDataURL = (...args) => shell().isDataURL(...args);
const onlyUnique = (...args) => shell().onlyUnique(...args);
const saveBase64AsFile = (...args) => shell().saveBase64AsFile(...args);
const saveImageToMessage = (...args) => shell().saveImageToMessage(...args);
/**
 * Formats a message according to user settings
 * @param {object} [options] - Additional options.
 * @param {string} [options.getMessage] The message to clean up
 * @param {boolean} [options.displayIncompleteSentences] Whether to keep incomplete sentences at the end.
 * @param {array} [options.stoppingStrings] Array of stopping strings.
 * @param {boolean} [options.trimNames] Whether to allow trimming "{{char}}:" or "{{user}}:" from the beginning.
 * @param {boolean} [options.trimWrongNames] Whether to allow deleting responses prefixed by the incorrect name
 *
 * @returns {string} The formatted message
 */
export function cleanUpMessage({ getMessage, displayIncompleteSentences: _displayIncompleteSentences = false, stoppingStrings = null, trimNames = true, trimWrongNames = true } = {}) {
    if (arguments.length > 0 && typeof arguments[0] !== 'object') {
        console.trace('cleanUpMessage called with positional arguments. Please use an object instead.');
        [getMessage, _displayIncompleteSentences, stoppingStrings, trimNames, trimWrongNames] = arguments;
    }
    if (!getMessage) {
        return '';
    }
    // Allow for caching of stopping strings. getStoppingStrings is an expensive function, especially with macros
    // enabled, so for streaming, we call it once and then pass it into each cleanUpMessage call.
    if (!stoppingStrings) {
        stoppingStrings = getStoppingStrings(state.main_api);
    }
    for (const stoppingString of stoppingStrings) {
        if (stoppingString.length) {
            for (let j = stoppingString.length; j > 0; j--) {
                if (getMessage.slice(-j) === stoppingString.slice(0, j)) {
                    getMessage = getMessage.slice(0, -j);
                    break;
                }
            }
        }
    }
    // Regex uses vars, so add before formatting
    getMessage = getRegexedString(getMessage, state.regex_placement.AI_OUTPUT);
    // trailing invisible whitespace before every newlines, on a multiline string
    // "trailing whitespace on newlines       \nevery line of the string    \n?sample text" ->
    // "trailing whitespace on newlines\nevery line of the string\nsample text"
    getMessage = getMessage.replace(/[^\S\r\n]+$/gm, '');
    if (trimWrongNames) {
        // Delete the entire response if it starts with "{{user}}:"
        // Also delete any trailing text that starts with the wrong name.
        // This only occurs if the corresponding "power_user.allow_nameX_display" is false.
        let wrongName = state.name1;
        if (wrongName) {
            // If the message starts with the wrong name, delete the entire response
            let startIndex = getMessage.indexOf(`${wrongName}:`);
            if (startIndex === 0) {
                getMessage = '';
                console.debug(`Message started with the wrong name: "${wrongName}" - response was deleted.`);
            }
            // If there is trailing text starting with the wrong name, trim it off.
            startIndex = getMessage.indexOf(`\n${wrongName}:`);
            if (startIndex >= 0) {
                getMessage = getMessage.substring(0, startIndex);
            }
        }
    }
    if (getMessage.indexOf('<|endoftext|>') != -1) {
        getMessage = getMessage.substring(0, getMessage.indexOf('<|endoftext|>'));
    }
    const name2Escaped = escapeRegex(state.name2);
    getMessage = getMessage.replace(new RegExp(`(^|\n)${name2Escaped}:\\s*`, 'g'), '$1');
    if (trimNames) {
        // Trim "{{char}}:" from the beginning.
        // Only applied when the corresponding "power_user.allow_nameX_display" is false.
        const nameToTrim2 = state.name2;
        if (nameToTrim2 && getMessage.startsWith(nameToTrim2 + ':')) {
            getMessage = getMessage.replace(nameToTrim2 + ':', '');
            getMessage = getMessage.trimStart();
        }
    }
    if (!state.PromptReasoning.getLatestPrefix()) {
        getMessage = getMessage.trim();
    }
    return getMessage;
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
export async function processImageAttachment(message, { imageUrls, ownsRun = () => true }) {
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
            const [mime, base64] = /^data:(.*?);base64,(.*)$/.exec(imageUrl).slice(1);
            url = await saveBase64AsFile(base64, message.name, fileName, mime.split('/')[1]);
        }
        if (!ownsRun()) return;
        saveImageToMessage({ image: url, inline: true }, message);
    }
}
export async function replaceGenerationRecoveryMessage(messageId, { type, getMessage, title = '', reasoning = '', imageUrls = [], reasoningSignature = null, ownsRun = () => true, render }) {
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
export async function saveReply({ type, getMessage, fromStreaming = false, title = '', reasoning = '', imageUrls = [], reasoningSignature = null, ownsRun = () => true, onMessageCreated }) {
    // Backward compatibility
    if (arguments.length > 1 && typeof arguments[0] !== 'object') {
        console.trace('saveReply called with positional arguments. Please use an object instead.');
        [type, getMessage, fromStreaming, title, reasoning, imageUrls, reasoningSignature] = arguments;
    }
    if (!reasoning) {
        reasoning = '';
    }
    const generationFinished = new Date();
    console.debug('entering chat update routine');
    const targetChat = state.chat;
    const isCurrent = () => state.chat === targetChat && ownsRun();
    if (!isCurrent()) return { type, getMessage };
    const newMessage = {};
    newMessage.extra = { id: uuidv4() };
    newMessage.name = state.name2;
    newMessage.is_user = false;
    newMessage.send_date = getMessageTimeStamp();
    newMessage.extra.api = getGeneratingApi();
    newMessage.extra.model = getGeneratingModel();
    newMessage.extra.reasoning = reasoning;
    newMessage.extra.reasoning_duration = null;
    newMessage.extra.reasoning_signature = reasoningSignature;
    getMessage = getMessage.trim();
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
