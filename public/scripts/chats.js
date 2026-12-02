import toastr from './notifications.js';
// Move chat functions here from script.js (eventually)

import { css, DOMPurify } from '../lib.js';
import { isMessageCssDeclarationAllowed, isolateMessageAnimation } from './message-css-policy.js';
import {
    getWorkspaceChat,
    getWorkspaceCharacters,
    getWorkspaceCharacterIndex,
    getWorkspaceChatMetadata,
    getWorkspaceCurrentChatId,
    getWorkspaceCharacterName,
    substituteWorkspaceParams,
    requestWorkspaceUpdateChatMetadata,
} from '/react/login/workspace/runtime.js';
import { addCopyToCodeBlocks, appendMediaToMessage, getMediaDisplay, getMediaIndex } from './message-service.js';
import { clearChat, printMessages, saveChatConditional } from './chat-ops-service.js';
import { getSystemMessageByType, system_message_types } from './system-messages.js';
import { requireGenerationShellContext } from './generation-shell-context.js';
import { requireMessageShellContext } from './message-shell-context.js';
import { eventSource, event_types } from './events.js';
import { getRequestHeaders } from './request-context.js';

import {
    extractTextFromHTML,
    extractTextFromMarkdown,
    getBase64Async,
    getStringHash,
    humanFileSize,
    saveBase64AsFile,
    extractTextFromOffice,
    download,
    getFileText,
    getFileExtension,
    convertTextToBase64,
    isSameFile,
    clamp,
} from './utils.js';
import { POPUP_RESULT, POPUP_TYPE, Popup, callGenericPopup } from './popup.js';
import { reconcileActiveChatMemory, scheduleMemoryMaintenance } from './chat-memory-service.js';
import { DragAndDropHandler } from './dragdrop.js';
import { renderTemplateAsync } from './templates.js';
import { t } from './i18n.js';
import { humanizedDateTime } from './RossAscends-mods.js';
import { accountStorage } from './util/AccountStorage.js';
import { runCharacterNavigation } from './character-lifecycle-service.js';

import { MEDIA_DISPLAY, MEDIA_SOURCE, MEDIA_TYPE, SCROLL_BEHAVIOR, SWIPE_DIRECTION } from './constants.js';

/**
 * @typedef {Object} FileAttachment
 * @property {string} url File URL
 * @property {number} size File size
 * @property {string} name File name
 * @property {number} created Timestamp
 * @property {string} [text] File text
 */

/**
 * @typedef {function} ConverterFunction
 * @param {File} file File object
 * @returns {Promise<string>} Converted file text
 */

const fileSizeLimit = 1024 * 1024 * 350; // 350 MB

const getCurrentChatId = getWorkspaceCurrentChatId;
const substituteParams = (...args) => substituteWorkspaceParams(...args);
const updateChatMetadata = (...args) => requestWorkspaceUpdateChatMetadata(...args);

const NEUTRAL_CHARACTER_NAME = 'Assistant';
const converter = {
    makeHtml: (...args) => requireMessageShellContext().state.converter.makeHtml(...args),
};

/**
 * @type {Record<string, ConverterFunction>} File converters
 */
const converters = {
    'text/html': extractTextFromHTML,
    'text/markdown': extractTextFromMarkdown,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': extractTextFromOffice,
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.text': extractTextFromOffice,
    'application/vnd.oasis.opendocument.presentation': extractTextFromOffice,
    'application/vnd.oasis.opendocument.spreadsheet': extractTextFromOffice,
};

/**
 * Finds a matching key in the converters object.
 * @param {string} type MIME type
 * @returns {string} Matching key
 */
function findConverterKey(type) {
    return Object.keys(converters).find((key) => {
        // Match exact type
        if (type === key) {
            return true;
        }

        // Match wildcards
        if (key.endsWith('*')) {
            return type.startsWith(key.substring(0, key.length - 1));
        }

        return false;
    });
}

/**
 * Determines if the file type has a converter function.
 * @param {string} type MIME type
 * @returns {boolean} True if the file type is convertible, false otherwise.
 */
function isConvertible(type) {
    return Boolean(findConverterKey(type));
}

/**
 * Gets the converter function for a file type.
 * @param {string} type MIME type
 * @returns {ConverterFunction} Converter function
 */
function getConverter(type) {
    const key = findConverterKey(type);
    return key && converters[key];
}

/**
 * Mark a range of messages as hidden ("is_system") or not.
 * @param {number} start Starting message ID
 * @param {number} end Ending message ID (inclusive)
 * @param {boolean} unhide If true, unhide the messages instead.
 * @param {string} nameFitler Optional name filter
 * @returns {Promise<void>}
 */
export async function hideChatMessageRange(start, end, unhide, nameFitler = null) {
    if (isNaN(start)) return;
    if (!end) end = start;
    const hide = !unhide;

    for (let messageId = start; messageId <= end; messageId++) {
        const message = getWorkspaceChat()[messageId];
        if (!message) continue;
        if (nameFitler && message.name !== nameFitler) continue;

        requireMessageShellContext().getChatMessageCommands().updateMessage(messageId, target => { target.is_system = hide; });
    }

    await saveChatConditional();
    // is_system participates in turn hashing / summary source extraction.
    if (reconcileActiveChatMemory({ persist: true, ensureIds: true })) {
        scheduleMemoryMaintenance();
        requireGenerationShellContext().scheduleMainChatMessageListPanelRefresh();
    }
}

/**
 * Mark message as hidden (system message).
 * @deprecated Use hideChatMessageRange.
 * @param {number} messageId Message ID
 * @param {Element} _messageBlock Unused
 * @returns {Promise<void>}
 */
export async function hideChatMessage(messageId, _messageBlock) {
    return hideChatMessageRange(messageId, messageId, false);
}

/**
 * Mark message as visible (non-system message).
 * @deprecated Use hideChatMessageRange.
 * @param {number} messageId Message ID
 * @param {Element} _messageBlock Unused
 * @returns {Promise<void>}
 */
export async function unhideChatMessage(messageId, _messageBlock) {
    return hideChatMessageRange(messageId, messageId, true);
}

/**
 * Adds a file attachment to the message.
 * @param {ChatMessage} message Message object
 * @returns {Promise<void>} A promise that resolves when file is uploaded.
 */
export async function populateFileAttachment(message, inputId = 'file_form_input', { isCurrent = () => true, reset = true, stageFile = undefined } = {}) {
    const name2 = getWorkspaceCharacterName() ?? '';
    const fileInput = document.getElementById(inputId);
    const files = fileInput instanceof HTMLInputElement ? Array.from(fileInput.files ?? []) : [];
    const characterName = name2;
    try {
        if (!message) return;
        if (!message.extra || typeof message.extra !== 'object') message.extra = {};

        for (const file of files) {
            if (!isCurrent()) return;
            const slug = getStringHash(file.name);
            const fileNamePrefix = `${Date.now()}_${slug}`;
            const fileBase64 = await getBase64Async(file);
            if (!isCurrent()) return;
            let base64Data = fileBase64.split(',')[1];
            const extension = getFileExtension(file);

            const mediaType = MEDIA_TYPE.getFromMime(file.type);
            if (mediaType) {
                const imageUrl = stageFile ? stageFile({ base64: base64Data, name: file.name, type: mediaType, extension })
                    : await saveBase64AsFile(base64Data, characterName, fileNamePrefix, extension);
                if (!isCurrent()) return;
                if (!Array.isArray(message.extra.media)) {
                    message.extra.media = [];
                }
                /** @type {MediaAttachment} */
                const mediaAttachment = {
                    url: imageUrl,
                    type: mediaType,
                    title: file.name,
                    source: MEDIA_SOURCE.UPLOAD,
                };
                message.extra.media.push(mediaAttachment);
                message.extra.media_index = message.extra.media.length - 1;
                message.extra.inline_image = true;
            } else {
                const uniqueFileName = `${fileNamePrefix}.txt`;

                if (isConvertible(file.type)) {
                    try {
                        const converter = getConverter(file.type);
                        const fileText = await converter(file);
                        base64Data = convertTextToBase64(fileText);
                    } catch (error) {
                        toastr.error(String(error), t`Could not convert file`);
                        console.error('Could not convert file', error);
                    }
                }

                if (!isCurrent()) return;
                const fileUrl = stageFile ? stageFile({ base64: base64Data, name: file.name })
                    : await uploadFileAttachment(uniqueFileName, base64Data);
                if (!isCurrent()) return;

                if (!fileUrl) {
                    continue;
                }

                if (!Array.isArray(message.extra.files)) {
                    message.extra.files = [];
                }

                message.extra.files.push({
                    url: fileUrl,
                    size: file.size,
                    name: file.name,
                    created: Date.now(),
                });
            }
        }
    } catch (error) {
        console.error('Could not upload file', error);
        toastr.error(t`Either the file is corrupted or its format is not supported.`, t`Could not upload the file`);
    } finally {
        const selected = Array.from(fileInput?.files ?? []);
        if (reset && files.length && isCurrent() && selected.length === files.length && selected.every((file, index) => file === files[index])) {
            document.getElementById('file_form')?.reset();
        }
    }
}

/**
 * Uploads file to the server.
 * @param {string} fileName
 * @param {string} base64Data
 * @returns {Promise<string>} File URL
 */
export async function uploadFileAttachment(fileName, base64Data) {
    try {
        const result = await fetch('/api/files/upload', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({
                name: fileName,
                data: base64Data,
            }),
        });

        if (!result.ok) {
            const error = await result.text();
            throw new Error(error);
        }

        const responseData = await result.json();
        return responseData.path;
    } catch (error) {
        toastr.error(String(error), t`Could not upload file`);
        console.error('Could not upload file', error);
    }
}

/**
 * Downloads file from the server.
 * @param {string} url File URL
 * @returns {Promise<string>} File text
 */
export async function getFileAttachment(url) {
    try {
        const result = await fetch(url, {
            method: 'GET',
            cache: 'force-cache',
            headers: getRequestHeaders(),
        });

        if (!result.ok) {
            const error = await result.text();
            throw new Error(error);
        }

        const text = await result.text();
        return text;
    } catch (error) {
        toastr.error(error, t`Could not download file`);
        console.error('Could not download file', error);
    }
}

/**
 * Validates file to make sure it is not binary or not image.
 * @param {File} file File object
 * @returns {Promise<boolean>} True if file is valid, false otherwise.
 */
async function validateFile(file) {
    const fileText = await file.text();
    const isMedia = file.type.startsWith('image/') || file.type.startsWith('video/') || file.type.startsWith('audio/');
    const isBinary = /^[\x00-\x08\x0E-\x1F\x7F-\xFF]*$/.test(fileText);

    if (!isMedia && file.size > fileSizeLimit) {
        toastr.error(t`File is too big. Maximum size is ${humanFileSize(fileSizeLimit)}.`);
        return false;
    }

    // If file is binary
    if (isBinary && !isMedia && !isConvertible(file.type)) {
        toastr.error(t`Binary files are not supported. Select a text file or image.`);
        return false;
    }

    return true;
}

export function hasPendingFileAttachment() {
    const fileInput = document.getElementById('file_form_input');
    if (!(fileInput instanceof HTMLInputElement)) return false;
    return fileInput.files.length > 0;
}

/**
 * Displays file information in the message sending form.
 * @param {FileList} fileList File object
 * @returns {Promise<void>}
 */
async function onFileAttach(fileList) {
    if (!fileList || fileList.length === 0) return;

    for (const file of fileList) {
        const isValid = await validateFile(file);

        // If file is binary
        if (!isValid) {
            toastr.warning(t`File ${file.name} is not supported.`);
            document.getElementById('file_form')?.reset();
            return;
        }
    }

    const name = fileList.length === 1 ? fileList[0].name : t`${fileList.length} files selected`;
    const size = [...fileList].reduce((acc, file) => acc + file.size, 0);
    const title = [...fileList].map(x => x.name).join('\n');
    const form = document.getElementById('file_form');
    const nameElement = form?.querySelector('.file_name');
    const sizeElement = form?.querySelector('.file_size');
    if (nameElement) {
        nameElement.textContent = name;
        nameElement.setAttribute('title', title);
    }
    if (sizeElement) {
        sizeElement.textContent = humanFileSize(size);
        sizeElement.setAttribute('title', String(size));
    }
    form?.classList.remove('displayNone');

    // Reset form on chat change (if not on a welcome screen)
    const currentChatId = getCurrentChatId();
    if (currentChatId) {
        eventSource.once(event_types.CHAT_CHANGED, () => {
            document.getElementById('file_form')?.reset();
        });
    }
}

/**
 * Deletes file from a message.
 * @param {HTMLElement|null} messageBlock Message block element
 * @param {number} messageId Message ID
 * @param {number} fileIndex File index
 */
async function deleteMessageFile(messageBlock, messageId, fileIndex) {
    if (isNaN(messageId) || isNaN(fileIndex)) {
        console.warn('Invalid message ID or file index');
        return;
    }

    const confirm = await callGenericPopup('Are you sure you want to delete this file?', POPUP_TYPE.CONFIRM);

    if (confirm !== POPUP_RESULT.AFFIRMATIVE) {
        console.debug('Delete file cancelled');
        return;
    }

    const message = getWorkspaceChat()[messageId];

    if (!Array.isArray(message?.extra?.files)) {
        console.debug('Message has no files');
        return;
    }

    if (fileIndex < 0 || fileIndex >= message.extra.files.length) {
        console.warn('Invalid file index for message');
        return;
    }

    const url = message.extra.files[fileIndex]?.url;
    message.extra.files.splice(fileIndex, 1);

    await saveChatConditional();
    await deleteFileFromServer(url);

    appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}

/**
 * Opens file from message in a modal.
 * @param {number} messageId Message ID
 * @param {number} fileIndex File index
 */
async function viewMessageFile(messageId, fileIndex) {
    if (isNaN(messageId) || isNaN(fileIndex)) {
        console.warn('Invalid message ID or file index');
        return;
    }

    const message = getWorkspaceChat()[messageId];

    if (!Array.isArray(message?.extra?.files)) {
        console.debug('Message has no files');
        return;
    }

    if (fileIndex < 0 || fileIndex >= message.extra.files.length) {
        console.warn('Invalid file index for message');
        return;
    }

    const messageFile = message.extra.files[fileIndex];

    if (!messageFile) {
        console.debug('Message has no file or it is empty');
        return;
    }

    await openFilePopup(messageFile);
}

let embedChangeHandler;

/**
 * Inserts a file embed into the message.
 * @param {number} messageId
 * @param {HTMLElement|null} messageBlock
 * @returns {Promise<void>}
 */
function embedMessageFile(messageId, messageBlock) {
    const message = getWorkspaceChat()[messageId];

    if (!message) {
        console.warn('Failed to find message with id', messageId);
        return;
    }

    const input = document.getElementById('embed_file_input');
    if (!input) return;
    if (embedChangeHandler) input.removeEventListener('change', embedChangeHandler);
    embedChangeHandler = parseAndUploadEmbed;
    input.addEventListener('change', embedChangeHandler);
    input.click();

    async function parseAndUploadEmbed(/** @type {Event} */ e) {
        if (!(e.target instanceof HTMLInputElement)) return;
        if (!e.target.files.length) return;

        for (const file of e.target.files) {
            const isValid = await validateFile(file);

            if (!isValid) {
                toastr.warning(t`File ${file.name} is not supported.`);
                document.getElementById('file_form')?.reset();
                return;
            }
        }

        await populateFileAttachment(message, 'embed_file_input');
        await eventSource.emit(event_types.MESSAGE_FILE_EMBEDDED, messageId);
        appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
        await saveChatConditional();
    }
}

/**
 * Appends file content to the message text.
 * @param {ChatMessage} message Message object
 * @param {string} messageText Message text
 * @returns {Promise<string>} Message text with file content appended.
 */
export async function appendFileContent(message, messageText) {
    if (!message || !message.extra || typeof message.extra !== 'object') {
        return messageText;
    }
    if (message.extra.fileLength >= 0) {
        delete message.extra.fileLength;
    }
    if (Array.isArray(message.extra?.files) && message.extra.files.length > 0) {
        const fileTexts = [];
        for (const file of message.extra.files) {
            const fileText = file.text || (await getFileAttachment(file.url));
            if (fileText) {
                fileTexts.push(fileText);
            }
        }
        const mergedFileTexts = fileTexts.join('\n\n') + '\n\n';
        message.extra.fileLength = mergedFileTexts.length;
        return mergedFileTexts + messageText;
    }
    return messageText;
}

/**
 * Replaces style tags in the message text with custom tags with encoded content.
 * @param {string} text
 * @returns {string} Encoded message text
 * @copyright https://github.com/kwaroran/risuAI
 */
export function encodeStyleTags(text) {
    // Match every HTML spelling of a style element: attributes, extra whitespace,
    // newlines and mixed case. Quoted attribute values may contain '>'.
    // An unclosed style element also swallows the rest of the document as CSS,
    // so it is matched to the end of the input and never reaches the browser.
    const styleRegex = /<style(?=[\t\n\f\r />])((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)(?:<\/style(?=[\t\n\f\r />])(?:[^>"']|"[^"]*"|'[^']*')*>|$)/gi;
    return text.replaceAll(styleRegex, (_, rawAttributes, css) => {
        const attributes = parseStyleTagAttributes(rawAttributes);
        const type = attributes.get('type')?.split(';')[0].trim().toLowerCase();
        if (type && type !== 'text/css') return '';
        const media = safeStyleMedia(attributes.get('media'));
        return `<custom-style${media ? ` data-style-media="${escapeAttribute(media)}"` : ''}>${encodeURIComponent(css)}</custom-style>`;
    });
}

/**
 * Replaces Markdown fenced code blocks with placeholders so their text is never
 * rewritten. Handles backtick and tilde fences, up to three spaces of
 * indentation, longer closing fences and unterminated fences (which run to the
 * end of the document, per CommonMark).
 * @param {string} text
 * @returns {{ source: string, fences: string[] }}
 */
function protectFencedCode(text) {
    const lines = text.split('\n');
    const fences = [];
    let output = '';
    for (let index = 0; index < lines.length;) {
        const opening = /^ {0,3}(`{3,}|~{3,})/.exec(lines[index]);
        const character = opening?.[1][0];
        const minimumLength = opening?.[1].length ?? 0;
        let end = lines.length;
        if (opening) {
            const closing = new RegExp(`^ {0,3}${character === '`' ? '`' : '~'}{${minimumLength},}[ \\t]*$`);
            for (let cursor = index + 1; cursor < lines.length; cursor++) {
                if (closing.test(lines[cursor])) {
                    end = cursor + 1;
                    break;
                }
            }
            fences.push(lines.slice(index, end).join('\n'));
        }
        if (opening) {
            output += `\u0000${fences.length - 1}\u0000`;
        } else {
            output += lines[index];
        }
        if (index < lines.length - 1) output += '\n';
        index = opening ? end : index + 1;
    }
    return { source: output, fences };
}

/**
 * Collapses whitespace in style tag markup so Markdown keeps it as raw HTML.
 * The CSS itself is untouched; the message CSS policy is applied by encodeStyleTags.
 * @param {string} text
 * @returns {string}
 */
export function normalizeStyleTagsForMarkdown(text) {
    // Fenced code is display-only; its content must keep its exact spelling.
    const { source, fences } = protectFencedCode(String(text ?? ''));
    const spans = [];
    const withoutSpans = source.replace(/(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (span) => {
        spans.push(span);
        return `\u0001${spans.length - 1}\u0001`;
    });
    return withoutSpans
        .replace(/<style(?=[\t\n\f\r />])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi, (_, rawAttributes) => `<style ${rawAttributes.replace(/[\t\n\f\r ]+/g, ' ')}>`)
        .replace(/<\/style(?=[\t\n\f\r />])(?:[^>"']|"[^"]*"|'[^']*')*>/gi, '</style>')
        .replace(/\u0001(\d+)\u0001/g, (_, index) => spans[Number(index)])
        .replace(/\u0000(\d+)\u0000/g, (_, index) => fences[Number(index)]);
}

function parseStyleTagAttributes(raw) {
    const attributes = new Map();
    const attributeRegex = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    for (const match of String(raw ?? '').matchAll(attributeRegex)) {
        attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '');
    }
    return attributes;
}

// A media query cannot load a resource, but it is re-emitted as an attribute, so
// keep it free of quotes and markup that could escape the style tag.
function safeStyleMedia(value) {
    if (typeof value !== 'string') return '';
    const media = value.trim();
    return media.length <= 200 && !/["'<>\\]/.test(media) ? media : '';
}

function escapeAttribute(value) {
    return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Sanitizes custom style tags in the message text to prevent DOM pollution.
 * @param {string} text Message text
 * @param {object} options Options object
 * @param {string} options.prefix Prefix the selectors with this value
 * @returns {string} Sanitized message text
 * @copyright https://github.com/kwaroran/risuAI
 */
export function decodeStyleTags(text, { prefix, messagePolicy = false, creatorPolicy = false, allowExternalMedia = false, animationScope = '', animationNames = new Map() } = { prefix: '.mes_text ' }) {
    const styleDecodeRegex = /<custom-style((?:\s[^>]*)?)>([\s\S]*?)<\/custom-style>/gms;
    const isolateStyles = messagePolicy || creatorPolicy;

    if (isolateStyles && /^[a-zA-Z0-9_-]+$/.test(animationScope)) {
        for (const match of text.matchAll(styleDecodeRegex)) {
            try {
                const ast = css.parse(decodeURIComponent(match[2]).replaceAll(/<br\/>/g, ''));
                const collect = rules => {
                    for (const rule of rules ?? []) {
                        if (rule.type === 'keyframes' && /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(rule.name)) {
                            animationNames.set(rule.name, `${animationScope}-${rule.name}`);
                        }
                        collect(rule.rules);
                    }
                };
                collect(ast.stylesheet?.rules);
            } catch { /* Invalid styles are discarded by the main parse. */ }
        }
    }

    function isolateAnimation(declaration) {
        const property = declaration.property.toLowerCase();
        // CSS escapes can disguise animation properties from a textual comparison.
        if (property.includes('\\')) return false;
        if (property !== 'animation' && property !== 'animation-name') return !property.startsWith('-webkit-animation');
        const rewritten = isolateMessageAnimation(property, declaration.value, animationNames);
        if (rewritten === null) return false;
        declaration.value = rewritten;
        return true;
    }


    function sanitizeRule(rule) {
        if (Array.isArray(rule.selectors)) {
            if (isolateStyles) {
                rule.selectors = rule.selectors.filter(selector => selector && !/^[\s]*[+~>]/.test(selector) && !selector.includes('\\'));
            }
            for (let i = 0; i < rule.selectors.length; i++) {
                const selector = rule.selectors[i];
                if (selector) {
                    rule.selectors[i] = prefix + sanitizeSelector(selector);
                }
            }
        }
    }

    function sanitizeSelector(selector) {
        // Handle pseudo-classes that can contain nested selectors
        const pseudoClasses = ['has', 'not', 'where', 'is', 'matches', 'any'];
        const pseudoRegex = new RegExp(`:(${pseudoClasses.join('|')})\\(([^)]+)\\)`, 'g');

        // First, sanitize any nested selectors within pseudo-classes
        selector = selector.replace(pseudoRegex, (match, pseudoClass, content) => {
            // Recursively sanitize the content within the pseudo-class
            const sanitizedContent = sanitizeSimpleSelector(content);
            return `:${pseudoClass}(${sanitizedContent})`;
        });

        // Then sanitize the main selector parts
        return sanitizeSimpleSelector(selector);
    }

    function sanitizeSimpleSelector(selector) {
        // Split by spaces but preserve complex selectors
        return selector.split(/\s+/).map((part) => {
            // Handle class selectors, but preserve pseudo-classes and other complex parts
            return part.replace(/\.([\w-]+)/g, (match, className) => {
                // Don't modify if it's already prefixed with 'custom-'
                if (className.startsWith('custom-')) {
                    return match;
                }
                return `.custom-${className}`;
            });
        }).join(' ');
    }

    function sanitizeRuleSet(ruleSet) {
        if (isolateStyles && Array.isArray(ruleSet.declarations)) {
            ruleSet.declarations = ruleSet.declarations.filter(declaration => declaration.type === 'declaration'
                && (!messagePolicy || isMessageCssDeclarationAllowed(declaration.property, declaration.value, allowExternalMedia))
                && isolateAnimation(declaration));
        }
        if (Array.isArray(ruleSet.selectors) || Array.isArray(ruleSet.declarations)) {
            sanitizeRule(ruleSet);
        }

        if (Array.isArray(ruleSet.rules)) {
            ruleSet.rules = ruleSet.rules.filter(rule => isolateStyles
                ? ['rule', 'media', 'keyframes', 'keyframe', 'comment', ...(creatorPolicy ? ['supports'] : [])].includes(rule.type) && (rule.type !== 'keyframes' || animationNames.has(rule.name))
                : rule.type !== 'import');

            for (const mediaRule of ruleSet.rules) {
                if (isolateStyles && mediaRule.type === 'keyframes') mediaRule.name = animationNames.get(mediaRule.name);
                sanitizeRuleSet(mediaRule);
            }
        }
        if (isolateStyles && Array.isArray(ruleSet.keyframes)) {
            for (const keyframe of ruleSet.keyframes) sanitizeRuleSet(keyframe);
        }
    }

    return text.replaceAll(styleDecodeRegex, (_, rawAttributes, style) => {
        try {
            let styleCleaned = decodeURIComponent(style).replaceAll(/<br\/>/g, '');
            const ast = css.parse(styleCleaned);
            const sheet = ast?.stylesheet;
            if (sheet) {
                sanitizeRuleSet(ast.stylesheet);
            }
            const sanitizedCss = css.stringify(ast).replace(/<\/style/gi, closingTag => closingTag.replace('/', '\\/'));
            const media = safeStyleMedia(parseStyleTagAttributes(rawAttributes).get('data-style-media'));
            return `<style${media ? ` media="${escapeAttribute(media)}"` : ''}>${sanitizedCss}</style>`;
        } catch {
            return '';
        }
    });
}

/** Isolate inline animation names without applying the stricter message CSS policy. */
function isolateCreatorInlineAnimations(html, animationNames) {
    const template = document.createElement('template');
    template.innerHTML = html;
    for (const element of template.content.querySelectorAll('[style]')) {
        const property = element.style.getPropertyValue('animation') ? 'animation' : 'animation-name';
        const value = element.style.getPropertyValue(property);
        if (!value) continue;
        const rewritten = isolateMessageAnimation(property, value, animationNames);
        if (rewritten === null) element.style.removeProperty(property);
        else element.style.setProperty(property, rewritten, element.style.getPropertyPriority(property));
    }
    return template.innerHTML;
}

/**
 * Class to manage style preferences for characters.
 */
class StylesPreference {
    /**
     * Creates a new StylesPreference instance.
     * @param {string|null} avatarId - The avatar ID of the character
     */
    constructor(avatarId) {
        this.avatarId = avatarId;
    }

    /**
     * Gets the account storage key for the style preference.
     */
    get key() {
        return `AllowGlobalStyles-${this.avatarId}`;
    }

    /**
     * Checks if a preference exists for this character.
     * @returns {boolean} True if preference exists, false otherwise
     */
    exists() {
        return this.avatarId
            ? accountStorage.getItem(this.key) !== null
            : true; // No character == assume preference is set
    }

    /**
     * Gets the current style preference.
     * @returns {boolean} True if global styles are allowed, false otherwise
     */
    get() {
        return this.avatarId
            ? accountStorage.getItem(this.key) === 'true'
            : false; // Always disabled when creating a new character
    }

    /**
     * Sets the global styles preference.
     * @param {boolean} allowed - Whether global styles are allowed
     */
    set(allowed) {
        if (this.avatarId) {
            accountStorage.setItem(this.key, String(allowed));
        }
    }
}

/**
 * Formats creator notes in the message text.
 * @param {string} text Raw Markdown text
 * @param {string} avatarId Avatar ID
 * @returns {string} Formatted HTML text
 */
export function formatCreatorNotes(text, avatarId) {
    const preference = new StylesPreference(avatarId);
    const sanitizeStyles = !preference.get();
    const animationNames = new Map();
    // A fresh namespace prevents a note from choosing a page animation's name.
    const animationScope = sanitizeStyles ? `creator-notes-${Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('')}` : '';
    const decodeStyleParam = sanitizeStyles
        ? { prefix: '#creator_notes_spoiler ', creatorPolicy: true, animationScope, animationNames }
        : { prefix: '' };
    /** @type {DOMPurify.Config} */
    const config = {
        RETURN_DOM: false,
        RETURN_DOM_FRAGMENT: false,
        RETURN_TRUSTED_TYPE: false,
        MESSAGE_SANITIZE: true,
        ADD_TAGS: ['custom-style'],
        FORBID_TAGS: ['style'],
    };

    let html = converter.makeHtml(substituteParams(text));
    html = encodeStyleTags(html);
    html = DOMPurify.sanitize(html, config);
    html = decodeStyleTags(html, decodeStyleParam);
    if (sanitizeStyles) html = isolateCreatorInlineAnimations(html, animationNames);

    return html;
}

async function openGlobalStylesPreferenceDialog() {
    const entityId = getCurrentEntityId();
    const preference = new StylesPreference(entityId);
    const currentValue = preference.get();

    const container = document.createElement('div');
    container.innerHTML = DOMPurify.sanitize((await renderTemplateAsync('globalStylesPreference')) ?? '');
    const template = container.firstElementChild ?? container;

    for (const radio of template.querySelectorAll('input[name="global_styles_preference"]')) {
        radio.addEventListener('change', function () {
            const allowed = this.id === 'global_styles_allowed';
            preference.set(allowed);
            runCharacterNavigation('current');
            setGlobalStylesButtonClass(allowed);
        });
    }

    const currentPreferenceRadio = template.querySelector(currentValue ? '#global_styles_allowed' : '#global_styles_forbidden');
    if (currentPreferenceRadio) currentPreferenceRadio.checked = true;

    await callGenericPopup(template, POPUP_TYPE.TEXT, '', { wide: false, large: false, okButton: t`Done` });

    // Re-render the notes if the preference changed
    const newValue = preference.get();
    if (newValue !== currentValue) {
        runCharacterNavigation('current');
        setGlobalStylesButtonClass(newValue);
    }
}

async function checkForCreatorNotesStyles() {
    const characters = getWorkspaceCharacters();
    const this_chid = getWorkspaceCharacterIndex();
    // Don't do anything when no character chat is selected
    if (this_chid === undefined) {
        return;
    }

    const notes = characters[this_chid].data?.creator_notes || characters[this_chid].creatorcomment;
    const avatarId = characters[this_chid].avatar;
    const styleContents = getStyleContentsFromMarkdown(notes);

    if (!styleContents) {
        setGlobalStylesButtonClass(null);
        return;
    }

    const preference = new StylesPreference(avatarId);
    const hasPreference = preference.exists();
    if (!hasPreference) {
        const container = document.createElement('div');
        container.innerHTML = DOMPurify.sanitize((await renderTemplateAsync('globalStylesPopup')) ?? '');
        const template = container.firstElementChild ?? container;
        const preview = template.querySelector('textarea');
        if (preview) preview.value = styleContents;
        const confirmResult = await callGenericPopup(template, POPUP_TYPE.TEXT, '', {
            wide: false,
            large: false,
            okButton: false,
            cancelButton: false,
            customButtons: [
                { text: t`Just to Creator's Notes`, result: POPUP_RESULT.AFFIRMATIVE },
                { text: t`Apply to the entire app`, result: POPUP_RESULT.CUSTOM1 },
            ],
        });

        switch (confirmResult) {
            case POPUP_RESULT.AFFIRMATIVE:
                preference.set(false);
                break;
            case POPUP_RESULT.CUSTOM1:
                preference.set(true);
                break;
            case POPUP_RESULT.CANCELLED:
                preference.set(false);
                break;
        }

        runCharacterNavigation('current');
    }

    const currentPreference = preference.get();
    setGlobalStylesButtonClass(currentPreference);
}

/**
 * Sets the class of the global styles button based on the state.
 * @param {boolean|null} state State of the button
 */
function setGlobalStylesButtonClass(state) {
    const button = document.getElementById('creators_note_styles_button');
    button?.classList.toggle('empty', state === null);
    button?.classList.toggle('allowed', state === true);
    button?.classList.toggle('forbidden', state === false);
}

/**
 * Extracts the contents of all style elements from the Markdown text.
 * @param {string} text Markdown text
 * @returns {string} The joined contents of all style elements
 */
function getStyleContentsFromMarkdown(text) {
    if (!text) {
        return '';
    }

    const html = converter.makeHtml(substituteParams(text));
    const parsedDocument = new DOMParser().parseFromString(html, 'text/html');
    const styleElements = Array.from(parsedDocument.querySelectorAll('style'));
    return styleElements
        .filter(s => s.textContent.trim().length > 0)
        .map(s => s.textContent.trim())
        .join('\n\n');
}

export function getCurrentEntityId() {
    return getWorkspaceCharacters()[getWorkspaceCharacterIndex()]?.avatar ?? null;
}

/**
 * Expands the message media attachment.
 * @param {number} messageId Message ID
 * @param {number} mediaIndex Media index
 * @returns {HTMLElement} Enlarged media element
 */
function expandMessageMedia(messageId, mediaIndex) {
    if (isNaN(messageId) || isNaN(mediaIndex)) {
        console.warn('Invalid message ID or media index');
        return;
    }

    /** @type {ChatMessage} */
    const message = getWorkspaceChat()[messageId];

    if (!Array.isArray(message?.extra?.media) || message.extra.media.length === 0) {
        console.warn('Message has no media to expand');
        return;
    }

    const mediaAttachment = message.extra.media[mediaIndex];
    const title = mediaAttachment.title || message.extra.title || '';

    if (!mediaAttachment) {
        return;
    }

    if (mediaAttachment.type === MEDIA_TYPE.AUDIO) {
        console.warn('Audio media cannot be expanded');
        return;
    }

    /**
     * Gets the media element based on its type.
     * @returns {HTMLElement} Media element
     */
    function getMediaElement() {
        function getImageElement() {
            const img = document.createElement('img');
            img.src = mediaAttachment.url;
            img.alt = title || t`Media preview`;
            img.classList.add('img_enlarged');
            return img;
        }

        function getVideoElement() {
            const video = document.createElement('video');
            video.src = mediaAttachment.url;
            video.classList.add('img_enlarged');
            video.controls = true;
            video.autoplay = true;
            return video;
        }

        switch (mediaAttachment.type) {
            case MEDIA_TYPE.IMAGE:
                return getImageElement();
            case MEDIA_TYPE.VIDEO:
                return getVideoElement();
        }

        console.warn('Unsupported media type for enlargement:', mediaAttachment.type);
        return getImageElement();
    }

    const mediaElement = getMediaElement();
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
        mediaTitleCode.addEventListener('click', event => {
            event.stopPropagation();
        });
        mediaContainer.append(mediaTitlePre);
        addCopyToCodeBlocks(mediaContainer);
    }

    const popup = new Popup(mediaContainer, POPUP_TYPE.DISPLAY, '', { large: true, transparent: true });
    popup.dlg.setAttribute('aria-label', t`Media preview`);

    popup.dlg.style.width = 'unset';
    popup.dlg.style.height = 'unset';
    popup.dlg.addEventListener('click', event => {
        if ([popup.dlg, popup.content, mediaContainer, mediaHolder].includes(event.target)) popup.completeCancelled();
    });

    popup.show();
    return mediaElement;
}

/**
 * Deletes an image from a message.
 * @param {number} messageId Message ID
 * @param {number} mediaIndex Image index
 * @param {HTMLElement|null} messageBlock Message block element
 */
async function deleteMessageMedia(messageId, mediaIndex, messageBlock) {
    if (isNaN(messageId) || isNaN(mediaIndex)) {
        console.warn('Invalid message ID or media index');
        return;
    }

    const deleteUrls = [];
    const deleteFromServerId = 'delete_media_files_checkbox';
    let deleteFromServer = true;

    const value = await Popup.show.confirm(t`Delete media from message?`, t`This action can't be undone.`, {
        okButton: t`Delete one`,
        cancelButton: false,
        customButtons: [
            {
                text: t`Delete all`,
                appendAtEnd: true,
                result: POPUP_RESULT.CUSTOM1,
            },
            {
                text: t`Cancel`,
                appendAtEnd: true,
                result: POPUP_RESULT.CANCELLED,
            },
        ],
        customInputs: [
            {
                type: 'checkbox',
                label: t`Also delete files from server`,
                id: deleteFromServerId,
                defaultState: true,
            },
        ],
        onClose: (popup) => {
            deleteFromServer = Boolean(popup.inputResults.get(deleteFromServerId) ?? false);
        },
    });

    if (!value) {
        return;
    }

    /** @type {ChatMessage} */
    const message = getWorkspaceChat()[messageId];

    if (!Array.isArray(message?.extra?.media)) {
        console.debug('Message has no media');
        return;
    }

    if (mediaIndex < 0 || mediaIndex >= message.extra.media.length) {
        console.warn('Invalid media index for message');
        return;
    }

    deleteUrls.push(message.extra.media[mediaIndex].url);
    message.extra.media.splice(mediaIndex, 1);

    if (message.extra.media_index === mediaIndex) {
        const newIndex = mediaIndex > 0 ? mediaIndex - 1 : 0;
        message.extra.media_index = clamp(newIndex, 0, message.extra.media.length - 1);
    }

    if (value === POPUP_RESULT.CUSTOM1) {
        for (const media of message.extra.media) {
            deleteUrls.push(media.url);
        }
        delete message.extra.media;
        delete message.extra.inline_image;
        delete message.extra.title;
        delete message.extra.append_title;
    }

    if (deleteFromServer) {
        for (const url of deleteUrls) {
            if (!url) continue;
            await deleteMediaFromServer(url, true);
        }
    }

    await saveChatConditional();
    appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}

/**
 * Switches the media display mode for a message.
 * @param {number} messageId Message ID
 * @param {HTMLElement|null} messageBlock Message block element
 * @param {MEDIA_DISPLAY} targetDisplay Target display mode
 */
async function switchMessageMediaDisplay(messageId, messageBlock, targetDisplay) {
    if (isNaN(messageId)) {
        console.warn('Invalid message ID');
        return;
    }

    /** @type {ChatMessage} */
    const message = getWorkspaceChat()[messageId];

    if (!message) {
        console.warn('Message not found for ID', messageId);
        return;
    }

    if (!message.extra || typeof message.extra !== 'object') {
        message.extra = {};
    }

    message.extra.media_display = targetDisplay;
    await saveChatConditional();
    appendMediaToMessage(message, messageBlock, SCROLL_BEHAVIOR.KEEP);
}

/**
 * Deletes media file from the server.
 * @param {string} url Path to the media file on the server
 * @param {boolean} [silent=false] If true, do not show error messages
 * @returns {Promise<boolean>} True if media file was deleted, false otherwise.
 */
export async function deleteMediaFromServer(url, silent = false) {
    try {
        const result = await fetch('/api/images/delete', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ path: url }),
        });

        if (!result.ok) {
            if (!silent) {
                const error = await result.text();
                throw new Error(error);
            }
            return false;
        }

        await eventSource.emit(event_types.MEDIA_ATTACHMENT_DELETED, url);
        return true;
    } catch (error) {
        toastr.error(String(error), t`Could not delete image`);
        console.error('Could not delete image', error);
        return false;
    }
}

/**
 * Deletes file from the server.
 * @param {string} url Path to the file on the server
 * @param {boolean} [silent=false] If true, do not show error messages
 * @returns {Promise<boolean>} True if file was deleted, false otherwise.
 */
export async function deleteFileFromServer(url, silent = false) {
    try {
        const result = await fetch('/api/files/delete', {
            method: 'POST',
            headers: getRequestHeaders(),
            body: JSON.stringify({ path: url }),
        });

        if (!result.ok) {
            if (!silent) {
                const error = await result.text();
                throw new Error(error);
            }
            return false;
        }

        await eventSource.emit(event_types.FILE_ATTACHMENT_DELETED, url);
        return true;
    } catch (error) {
        toastr.error(String(error), t`Could not delete file`);
        console.error('Could not delete file', error);
        return false;
    }
}

/**
 * Opens file attachment in a modal.
 * @param {FileAttachment} attachment File attachment
 */
async function openFilePopup(attachment) {
    const fileText = attachment.text || (await getFileAttachment(attachment.url));

    const modalTemplate = document.createElement('div');
    modalTemplate.className = 'file_modal textarea_compact fontsize90p';
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = 'txt';
    code.textContent = fileText ?? '';
    pre.append(code);
    modalTemplate.append(pre);
    addCopyToCodeBlocks(modalTemplate);

    callGenericPopup(modalTemplate, POPUP_TYPE.TEXT, '', { wide: true, large: true });
}

const NEUTRAL_CHAT_KEY = 'neutralChat';

export function preserveNeutralChat() {
    const this_chid = getWorkspaceCharacterIndex();
    const name2 = getWorkspaceCharacterName() ?? '';
    if (this_chid !== undefined || name2 !== NEUTRAL_CHARACTER_NAME) {
        return;
    }

    sessionStorage.setItem(NEUTRAL_CHAT_KEY, JSON.stringify({ chat: getWorkspaceChat(), chat_metadata: getWorkspaceChatMetadata() }));
}

export function restoreNeutralChat() {
    const this_chid = getWorkspaceCharacterIndex();
    const name2 = getWorkspaceCharacterName() ?? '';
    if (this_chid !== undefined || name2 !== NEUTRAL_CHARACTER_NAME) {
        return;
    }

    const neutralChat = sessionStorage.getItem(NEUTRAL_CHAT_KEY);
    if (!neutralChat) {
        return;
    }

    const { chat: neutralChatData, chat_metadata: neutralChatMetadata } = JSON.parse(neutralChat);
    const chat = getWorkspaceChat();
    chat.splice(0, chat.length, ...neutralChatData);
    updateChatMetadata(neutralChatMetadata, true);
    sessionStorage.removeItem(NEUTRAL_CHAT_KEY);
}

/**
 * Registers a file converter function.
 * @param {string} mimeType MIME type
 * @param {ConverterFunction} converter Function to convert file
 * @returns {void}
 */
export function registerFileConverter(mimeType, converter) {
    if (typeof mimeType !== 'string' || typeof converter !== 'function') {
        console.error('Invalid converter registration');
        return;
    }

    if (Object.keys(converters).includes(mimeType)) {
        console.error('Converter already registered');
        return;
    }

    converters[mimeType] = converter;
}

export function addDOMPurifyHooks() {
    // Allow target="_blank" in links
    DOMPurify.addHook('afterSanitizeAttributes', function (node) {
        if ('target' in node) {
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener');
        }
    });

    DOMPurify.addHook('uponSanitizeAttribute', (node, data, config) => {
        if (!config.MESSAGE_SANITIZE) {
            return;
        }

        /* Retain the classes on UI elements of messages that interact with the main UI */
        const permittedNodeTypes = ['BUTTON', 'DIV'];
        if (config.MESSAGE_ALLOW_SYSTEM_UI && node.classList.contains('menu_button') && permittedNodeTypes.includes(node.nodeName)) {
            return;
        }

        switch (data.attrName) {
            case 'class': {
                if (data.attrValue) {
                    data.attrValue = data.attrValue.split(' ').map((v) => {
                        if (v.startsWith('fa-') || v.startsWith('note-') || v === 'monospace') {
                            return v;
                        }

                        return 'custom-' + v;
                    }).join(' ');
                }
                break;
            }
        }
    });

    DOMPurify.addHook('uponSanitizeElement', (node, _, config) => {
        if (!config.MESSAGE_SANITIZE) {
            return;
        }

        // Trim literal serialized boundary whitespace without reparsing the
        // subtree DOMPurify is currently walking. NBSP serializes as &nbsp;.
        const trimSerializedWhitespace = (value, start) => {
            let index = start ? 0 : value.length - 1;
            while (index >= 0 && index < value.length) {
                const character = value[index];
                if (!/\s/u.test(character) || character === '\u00a0') break;
                index += start ? 1 : -1;
            }
            return start ? value.slice(index) : value.slice(0, index + 1);
        };

        // Replace line breaks with <br> in unknown elements
        if (node instanceof HTMLUnknownElement) {
            if (node.firstChild?.nodeType === Node.TEXT_NODE) {
                node.firstChild.data = trimSerializedWhitespace(node.firstChild.data, true);
            }
            if (node.lastChild?.nodeType === Node.TEXT_NODE) {
                node.lastChild.data = trimSerializedWhitespace(node.lastChild.data, false);
            }

            /** @type {Text[]} */
            const candidates = [];
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                const textNode = /** @type {Text} */ (walker.currentNode);
                if (!textNode.data.includes('\n')) continue;

                // Skip if this text node is within a <pre> (any ancestor)
                if (textNode.parentElement && textNode.parentElement.closest('pre')) continue;

                candidates.push(textNode);
            }

            for (const textNode of candidates) {
                const parts = textNode.data.split('\n');
                const frag = document.createDocumentFragment();
                parts.forEach((part, idx) => {
                    if (part.length) {
                        frag.appendChild(document.createTextNode(part));
                    }
                    if (idx < parts.length - 1) {
                        frag.appendChild(document.createElement('br'));
                    }
                });
                textNode.replaceWith(frag);
            }
        }

        if (!(node instanceof Element)) {
            return;
        }
    });
}

/**
 * Switches an image to the next or previous one in the swipe list.
 * @param {number} messageId Message ID
 * @param {HTMLElement|null} element Message element
 * @param {string} direction Swipe direction
 * @returns {Promise<void>}
 */
async function onImageSwiped(messageId, element, direction) {
    const animationClass = 'fa-fade';
    // Current image is already animating
    if (element?.querySelector(`.mes_img.${animationClass}, .mes_video.${animationClass}`)) {
        return;
    }

    const message = getWorkspaceChat()[messageId];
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

    // Switch to previous image or wrap around if at the beginning
    if (direction === SWIPE_DIRECTION.LEFT) {
        const newIndex = currentIndex === 0 ? media.length - 1 : currentIndex - 1;
        message.extra.media_index = newIndex;
    }

    // Switch to next image or generate a new one if at the end
    if (direction === SWIPE_DIRECTION.RIGHT) {
        const newIndex = currentIndex === media.length - 1 ? 0 : currentIndex + 1;
        message.extra.media_index = newIndex >= media.length ? 0 : newIndex;
    }

    await saveChatConditional();
    appendMediaToMessage(message, element);
}

let openAttachmentPicker = () => {};

export function openFileAttachmentPicker() {
    openAttachmentPicker();
}

export function initChatUtilities(mergeAttachmentFiles) {
    const chatElement = document.getElementById('chat');
    function delegateClick(root, selector, handler) {
        root?.addEventListener('click', event => {
            const target = event.target?.nodeType === 3 ? event.target.parentElement : event.target;
            const match = target?.closest?.(selector);
            if (match && (root === document || root.contains(match))) handler.call(match, event);
        });
    }

    delegateClick(document, '.mes_pin', async function () {
        // Pinned messages never participate in turn summarization: pinning any
        // message locks its whole turn verbatim (chat-memory contract).
        const messageBlock = this.closest('.mes');
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        const message = getWorkspaceChat()[messageId];
        if (!message || typeof message !== 'object') {
            return;
        }
        if (!message.extra || typeof message.extra !== 'object') {
            message.extra = {};
        }
        message.extra.pinned = message.extra.pinned !== true;
        await saveChatConditional();
        await eventSource.emit(event_types.MESSAGE_UPDATED, messageId);
        requireGenerationShellContext().scheduleMainChatMessageListPanelRefresh();
    });

    delegateClick(document, '.mes_hide', async function () {
        const messageBlock = this.closest('.mes');
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        await hideChatMessageRange(messageId, messageId, false);
    });

    delegateClick(document, '.mes_unhide', async function () {
        const messageBlock = this.closest('.mes');
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        await hideChatMessageRange(messageId, messageId, true);
    });

    delegateClick(document, '.mes_file_delete', async function () {
        const messageBlock = this.closest('.mes');
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        const fileBlock = this.closest('.mes_file_container');
        const fileIndex = Number(fileBlock?.getAttribute('data-index') ?? undefined);
        await deleteMessageFile(messageBlock, messageId, fileIndex);
    });

    delegateClick(document, '.mes_file_open', async function () {
        const messageBlock = this.closest('.mes');
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        const fileBlock = this.closest('.mes_file_container');
        const fileIndex = Number(fileBlock?.getAttribute('data-index') ?? undefined);
        await viewMessageFile(messageId, fileIndex);
    });

    delegateClick(document, '.assistant_note_export', async function (_e) {
        /** @type {ChatHeader} */
        const chatHeader = {
            chat_metadata: getWorkspaceChatMetadata(),
            user_name: 'unused',
            character_name: 'unused',
        };
        const chatToSave = [
            chatHeader,
            ...getWorkspaceChat().filter(x => x?.extra?.type !== system_message_types.ASSISTANT_NOTE),
        ];

        download(chatToSave.map((m) => JSON.stringify(m)).join('\n'), `Assistant - ${humanizedDateTime()}.jsonl`, 'application/json');
    });

    delegateClick(document, '.assistant_note_import', async function () {
        const importFile = async () => {
            const file = fileInput.files[0];
            if (!file) {
                return;
            }

            try {
                const text = await getFileText(file);
                const lines = text.split('\n').filter(line => line.trim() !== '');
                const messages = lines.map(line => JSON.parse(line));
                const metadata = messages.shift()?.chat_metadata || {};
                messages.unshift(getSystemMessageByType(system_message_types.ASSISTANT_NOTE));
                await clearChat();
                const chat = getWorkspaceChat();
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

    const fileInput = document.getElementById('file_form_input');

    let attachmentChangeHandler;
    openAttachmentPicker = function () {
        if (!(fileInput instanceof HTMLInputElement)) return;
        const existing = Array.from(fileInput.files);
        if (attachmentChangeHandler) fileInput.removeEventListener('change', attachmentChangeHandler);
        attachmentChangeHandler = async () => {
            const dataTransfer = new DataTransfer();
            for (const file of mergeAttachmentFiles(existing, fileInput.files, isSameFile)) dataTransfer.items.add(file);
            fileInput.files = dataTransfer.files;
            await onFileAttach(fileInput.files);
        };
        fileInput.addEventListener('change', attachmentChangeHandler);
        fileInput.click();
    };

    delegateClick(document, '.mes_embed', function () {
        const messageBlock = this.closest('.mes');
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        embedMessageFile(messageId, messageBlock);
    });

    delegateClick(document, '.editor_maximize', async function (e) {
        e.preventDefault();
        e.stopPropagation();

        const broId = this.getAttribute('data-for');
        const bro = document.getElementById(broId);
        const withTab = this.getAttribute('data-tab');

        if (!bro) {
            console.error('Could not find editor with id', broId);
            return;
        }
        const contentEditable = bro.hasAttribute('contenteditable');

        const wrapper = document.createElement('div');
        wrapper.classList.add('height100p', 'wide100p', 'flex-container');
        wrapper.classList.add('flexFlowColumn', 'justifyCenter', 'alignitemscenter');
        let previous = bro.previousElementSibling;
        while (previous && !previous.matches('h4, .title_restorable')) previous = previous.previousElementSibling;
        const fieldName = bro.getAttribute('aria-label')
            || document.getElementById(bro.getAttribute('aria-labelledby'))?.textContent?.trim()
            || bro.labels?.[0]?.textContent?.trim()
            || previous?.querySelector('span')?.textContent?.trim()
            || t`Expanded editor`;
        const heading = document.createElement('h3');
        heading.textContent = fieldName;
        heading.className = 'margin0';
        const hint = document.createElement('p');
        hint.id = `expanded-editor-hint-${broId}`;
        hint.textContent = t`Changes apply as you type.`;
        wrapper.append(heading, hint);
        const textarea = document.createElement('textarea');
        textarea.dataset.for = broId;
        textarea.setAttribute('aria-label', fieldName);
        textarea.setAttribute('aria-describedby', hint.id);
        textarea.autofocus = true;
        if (bro.dataset.macros !== undefined) {
            textarea.dataset.macros = bro.dataset.macros;
            textarea.dataset.macrosAutocomplete = 'always'; // Always show autocomplete in expanded editor
            textarea.dataset.macrosAutocompleteStyle = 'expanded'; // Use expanded autocomplete style
        }
        textarea.value = String(contentEditable ? bro.innerText : bro.value);
        textarea.classList.add('height100p', 'wide100p', 'maximized_textarea');
        if (bro.classList.contains('monospace')) textarea.classList.add('monospace');
        textarea.addEventListener('input', function () {
            if (contentEditable) {
                bro.innerText = textarea.value;
            } else {
                bro.value = textarea.value;
            }
            bro.dispatchEvent(new Event('input', { bubbles: true }));
        });
        wrapper.appendChild(textarea);

        if (withTab) {
            textarea.addEventListener('keydown', (evt) => {
                if (evt.key == 'Tab' && !evt.shiftKey && !evt.ctrlKey && !evt.altKey) {
                    evt.preventDefault();
                    const start = textarea.selectionStart;
                    const end = textarea.selectionEnd;
                    if (end - start > 0 && textarea.value.substring(start, end).includes('\n')) {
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
                } else if (evt.key == 'Tab' && evt.shiftKey && !evt.ctrlKey && !evt.altKey) {
                    evt.preventDefault();
                    const start = textarea.selectionStart;
                    const end = textarea.selectionEnd;
                    const lineStart = textarea.value.lastIndexOf('\n', start);
                    const count = textarea.value.substring(lineStart, end).split('\n\t').length - 1;
                    textarea.value = `${textarea.value.substring(0, lineStart)}${textarea.value.substring(lineStart, end).replace(/\n\t/g, '\n')}${textarea.value.substring(end)}`;
                    textarea.selectionStart = start - 1;
                    textarea.selectionEnd = end - count;
                }
            });
        }

        await callGenericPopup(wrapper, POPUP_TYPE.TEXT, '', {
            wide: true, large: true, okButton: t`Done`,
            onOpen: () => {
                textarea.focus();
                if (!contentEditable) textarea.setSelectionRange(bro.selectionStart, bro.selectionEnd);
            },
        });
    });


    document.getElementById('creators_note_styles_button')?.addEventListener('click', function (e) {
        e.stopPropagation();
        openGlobalStylesPreferenceDialog();
    });

    /**
     * Returns information about the closest media container.
     * @returns {MediaContainerInfo} Information about the media container
     * @typedef {object} MediaContainerInfo
     * @property {HTMLElement|null} messageBlock The closest message block
     * @property {number} messageId The message ID
     * @property {HTMLElement|null} mediaBlock The closest media container block
     * @property {number} mediaIndex The media index within the message
     */
    function getMediaContainerInfo(containerClass = '.mes_media_container') {
        const messageBlock = this.closest('.mes');
        const messageId = Number(messageBlock?.getAttribute('mesid') ?? undefined);
        const mediaBlock = this.closest(containerClass);
        const mediaIndex = Number(mediaBlock?.getAttribute('data-index') ?? undefined);
        return { messageBlock, messageId, mediaBlock, mediaIndex };
    }
    const chatRoot = chatElement;
    delegateClick(chatRoot, '.mes_img', async function () {
        const { messageId, mediaIndex } = getMediaContainerInfo.call(this);
        expandMessageMedia(messageId, mediaIndex);
    });
    delegateClick(chatRoot, '.mes_media_enlarge', async function () {
        const { messageId, mediaIndex } = getMediaContainerInfo.call(this);
        expandMessageMedia(messageId, mediaIndex).click();
    });
    delegateClick(chatRoot, '.mes_media_delete', async function () {
        const { messageId, mediaIndex, messageBlock } = getMediaContainerInfo.call(this);
        await deleteMessageMedia(messageId, mediaIndex, messageBlock);
    });
    delegateClick(chatRoot, '.mes_media_list', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await switchMessageMediaDisplay(messageId, messageBlock, MEDIA_DISPLAY.GALLERY);
    });
    delegateClick(chatRoot, '.mes_media_gallery', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await switchMessageMediaDisplay(messageId, messageBlock, MEDIA_DISPLAY.LIST);
    });
    delegateClick(chatRoot, '.mes_img_swipe_left', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await onImageSwiped(messageId, messageBlock, SWIPE_DIRECTION.LEFT);
    });
    delegateClick(chatRoot, '.mes_img_swipe_right', async function () {
        const { messageId, messageBlock } = getMediaContainerInfo.call(this);
        await onImageSwiped(messageId, messageBlock, SWIPE_DIRECTION.RIGHT);
    });

    document.getElementById('file_form')?.addEventListener('reset', function () {
        this.classList.add('displayNone');
    });

    document.getElementById('send_textarea').addEventListener('paste', async function (event) {
        if (event.clipboardData.files.length === 0) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        await handleFileAttach(Array.from(event.clipboardData.files));
    });

    new DragAndDropHandler('#form_sheld', async (files) => {
        await handleFileAttach(files);
    });

    /**
     * Common handler for file attachments.
     * @param {File[]} files Files to attach
     * @returns {Promise<void>}
     */
    async function handleFileAttach(files) {
        if (!(fileInput instanceof HTMLInputElement)) return;

        // Workaround for Firefox: Use a DataTransfer object to indirectly set fileInput.files
        const dataTransfer = new DataTransfer();
        for (const file of mergeAttachmentFiles(fileInput.files, files, isSameFile)) dataTransfer.items.add(file);

        fileInput.files = dataTransfer.files;
        await onFileAttach(fileInput.files);
    }

    eventSource.on(event_types.CHAT_CHANGED, checkForCreatorNotesStyles);
}
