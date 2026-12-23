import { REASONING_PREFIX, REASONING_SUFFIX } from '../../constants.ts';
import { isCharacterExternalMediaAllowed } from '../external-media-policy.ts';
import { filterMessageInlineStyles } from '../message-css-policy.ts';
import { requireMessageShellContext } from '../message-shell-context.ts';
import { getMessageUid } from './message-uid.ts';
import { uuidv4 } from '../../utils/index.ts';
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
function currentCharacterAllowsExternalMedia(): boolean {
    const character = state.characters[state.this_chid];
    return isCharacterExternalMediaAllowed(state.power_user, character?.avatar, character?.canonical_id);
}
const COMMENT_NAME_DEFAULT = 'Note';
function getMessageStyleScope(messageId: number | undefined, isReasoning: boolean): string {
    const message = messageId !== undefined ? state.chat[messageId] : undefined;
    if (!message || typeof message !== 'object') return `message-${uuidv4()}`;
    const uid = getMessageUid(message);
    if (!uid) return `message-${uuidv4()}`;
    return isReasoning ? `message-${uid}-reasoning` : `message-${uid}`;
}
const decodeStyleTags = (...args: any[]) => shell().decodeStyleTags(...args);
const encodeStyleTags = (...args: any[]) => shell().encodeStyleTags(...args);
const normalizeStyleTagsForMarkdown = (...args: any[]) => shell().normalizeStyleTagsForMarkdown(...args);
const escapeHtml = (...args: any[]) => shell().escapeHtml(...args);
const escapeRegex = (...args: any[]) => shell().escapeRegex(...args);
const getRegexedString = (...args: any[]) => shell().getRegexedString(...args);
const substituteParams = (...args: any[]) => shell().substituteParams(...args);
function applyMarkdownConversion(mesValue: string): string {
    let mes = mesValue;
    // Markdown only treats a single-line `<style ...>` as raw HTML. Flatten
    // whitespace inside style tags first; the post-Markdown encode step
    // applies the message CSS policy to every spelling.
    mes = normalizeStyleTagsForMarkdown(mes);

    // Save double quotes in tags as a special character to prevent them from being encoded
    mes = mes.replace(/<([^>]+)>/g, function (_, contents) {
        return '<' + contents.replace(/"/g, '\ufffe') + '>';
    });

    mes = mes.replace(
        /<style(?:\s[^>]*)?>[\s\S]*?<\/style\s*>|```[\s\S]*?```|~~~[\s\S]*?~~~|``[\s\S]*?``|`[\s\S]*?`|(".*?")|(\u201C.*?\u201D)|(\u00AB.*?\u00BB)|(\u300C.*?\u300D)|(\u300E.*?\u300F)|(\uFF02.*?\uFF02)/gim,
        function (match, p1, p2, p3, p4, p5, p6) {
            // Only auto-highlighted quotes already contain typed punctuation.
            return p1 || p2 || p3 || p4 || p5 || p6 ? `<q class="message-typed-quote">${match}</q>` : match;
        },
    );

    // Restore double quotes in tags
    mes = mes.replace(/\ufffe/g, '"');

    mes = mes.replaceAll('\\begin{align*}', '$$');
    mes = mes.replaceAll('\\end{align*}', '$$');
    mes = state.converter.makeHtml(mes);

    mes = mes.replace(/<code(.*)>[\s\S]*?<\/code>/g, function (match) {
        // Firefox creates extra newlines from <br>s in code blocks, so we replace them before converting newlines to <br>s.
        return match.replace(/\n/gm, '\u0000');
    });
    mes = mes.replace(/\u0000/g, '\n'); // Restore converted newlines
    mes = mes.trim();

    mes = mes.replace(/<code(.*)>[\s\S]*?<\/code>/g, function (match) {
        return match.replace(/&amp;/g, '&');
    });
    return mes;
}
function sanitizeFormattedMessage(
    mesValue: string,
    { sanitizerOverrides, messageId, isReasoning }: { sanitizerOverrides?: Record<string, unknown>; messageId?: number; isReasoning: boolean },
): string {
    let mes = mesValue;
    const config: Record<string, any> = {
        RETURN_DOM: false,
        RETURN_DOM_FRAGMENT: false,
        RETURN_TRUSTED_TYPE: false,
        MESSAGE_SANITIZE: true,
        ADD_TAGS: ['custom-style'],
        ...sanitizerOverrides,
        // Only decoded custom-style elements may become active message CSS.
        // HTML's error recovery accepts malformed tags that the encoder cannot parse.
        FORBID_TAGS: [...(Array.isArray(sanitizerOverrides?.FORBID_TAGS) ? sanitizerOverrides.FORBID_TAGS : []), 'style'],
    };
    mes = encodeStyleTags(mes);
    mes = state.DOMPurify.sanitize(mes, config);
    const allowExternalMedia = currentCharacterAllowsExternalMedia();
    const animationScope = getMessageStyleScope(messageId, isReasoning);
    const animationNames = new Map<string, string>();
    mes = decodeStyleTags(mes, { prefix: `.mes_text [data-message-style-scope="${animationScope}"] `, messagePolicy: true, allowExternalMedia, animationScope, animationNames });
    mes = filterMessageInlineStyles(mes, allowExternalMedia, animationNames);
    mes = `<div data-message-style-scope="${animationScope}">${mes}</div>`;

    return mes;
}
function applyMessageRegexes(
    mesValue: string,
    { ch_name, isUser, isReasoning, messageId }: { ch_name?: string; isUser?: boolean; isReasoning: boolean; messageId?: number },
): string {
    let mes = mesValue;
    function getRegexPlacement() {
        try {
            if (isReasoning) {
                return state.regex_placement.REASONING;
            }
            if (isUser) {
                return state.regex_placement.USER_INPUT;
            } else if (messageId !== undefined && state.chat[messageId]?.extra?.type === 'narrator') {
                return state.regex_placement.SLASH_COMMAND;
            } else {
                return state.regex_placement.AI_OUTPUT;
            }
        } catch {
            return state.regex_placement.AI_OUTPUT;
        }
    }

    const regexPlacement = getRegexPlacement();
    const usableMessages = state.chat
        .map((x: Record<string, any>, index: number) => ({ message: x, index }))
        .filter((x: { message: Record<string, any>; index: number }) => !x.message.is_system);
    const indexOf = usableMessages.findIndex((x: { index: number }) => x.index === Number(messageId));
    const depth = typeof messageId === 'number' && messageId >= 0 && indexOf !== -1 ? (usableMessages.length - indexOf - 1) : undefined;

    // Always override the character name
    mes = getRegexedString(mes, regexPlacement, {
        characterOverride: ch_name,
        isMarkdown: true,
        depth: depth,
    });
    return mes;
}
/**
 * Formats the message text into an HTML string using Markdown and other formatting.
 */
export function messageFormatting(
    mes: string,
    ch_name?: string,
    isSystem?: boolean,
    isUser?: boolean,
    messageId?: number,
    sanitizerOverrides: Record<string, unknown> = {},
    isReasoning = false,
): string {
    return formatMessageWithOptions({
        mes,
        ch_name,
        isSystem,
        isUser,
        messageId,
        sanitizerOverrides,
        isReasoning,
    });
}

function formatMessageWithOptions({
    mes,
    ch_name,
    isSystem,
    isUser,
    messageId,
    sanitizerOverrides = {},
    isReasoning = false,
}: {
    mes: string;
    ch_name?: string;
    isSystem?: boolean;
    isUser?: boolean;
    messageId?: number;
    sanitizerOverrides?: Record<string, unknown>;
    isReasoning?: boolean;
}): string {
    let isSystemValue = Boolean(isSystem);
    if (!mes) {
        return '';
    }
    if (Number(messageId) === 0 && !isSystem && !isUser && !isReasoning) {
        const mesBeforeReplace = mes;
        const chatMessage = messageId !== undefined ? state.chat[messageId] : undefined;
        mes = substituteParams(mes, undefined, ch_name);
        if (chatMessage && chatMessage.mes === mesBeforeReplace && chatMessage.extra?.display_text !== mesBeforeReplace) {
            chatMessage.mes = mes;
        }
    }
    state.mesForShowdownParse = mes;
    // Force isSystem = false on comment messages so they get formatted properly
    if (ch_name === COMMENT_NAME_DEFAULT && isSystemValue && !isUser) {
        isSystemValue = false;
    }
    // Let hidden messages have markdown
    if (isSystemValue && ch_name !== state.systemUserName) {
        isSystemValue = false;
    }
    if (!isSystemValue) {
        mes = applyMessageRegexes(mes, { ch_name, isUser, isReasoning, messageId });
    }
    // Make sure reasoning strings are always shown, even if they include "<" or ">"
    [REASONING_PREFIX, REASONING_SUFFIX].forEach((reasoningString) => {
        // Only replace the first occurrence of the reasoning string
        if (mes.includes(reasoningString)) {
            mes = mes.replace(reasoningString, escapeHtml(reasoningString));
        }
    });
    if (!isSystemValue) {
        mes = applyMarkdownConversion(mes);
    }
    if (ch_name && !isUser && !isSystemValue) {
        mes = mes.replace(new RegExp(`(^|\n)${escapeRegex(ch_name)}:`, 'g'), '$1');
    }
    return sanitizeFormattedMessage(mes, { sanitizerOverrides, messageId, isReasoning });
}
