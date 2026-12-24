import crypto from 'node:crypto';
import { getConfigValue } from './util.ts';
import {
    type ContentPart,
    type PromptMessage,
    type TextPromptMessage,
    pushNamePrefixes,
    restoreMessageContentTokens,
    strictMessageRoles,
    type PromptNames,
} from './prompt-converters-messages.ts';

export type { PromptMessage, PromptNames } from './prompt-converters-messages.ts';

const PROMPT_PLACEHOLDER = getConfigValue('promptPlaceholder', 'Let\'s get started.');

/**
 * @typedef {object} PromptNames
 * @property {string} charName Character name
 * @property {string} userName User name
 */

/**
 * Extracts the character and user names from the request.
 * @param {import('express').Request} request Express request object
 * @returns {PromptNames} Prompt names
 */
export function getPromptNames(request: import('express').Request) {
    return {
        charName: String(request.body.char_name || ''),
        userName: String(request.body.user_name || ''),
    };
}

/**
 * Adds an assistant prefix to the last message.
 * @param {any[]} prompt Prompt messages array
 * @param {any[]} tools Array of tool definitions
 * @param {string} property The property to set the prefix on
 * @returns {any[]} Transformed messages array
 */
export function addAssistantPrefix(prompt: PromptMessage[], tools: unknown[], property: string) {
    if (!prompt.length) {
        return prompt;
    }
    const hasAnyTools = (Array.isArray(tools) && tools.length > 0) || prompt.some(x => x.role === 'tool');
    if (!hasAnyTools && prompt[prompt.length - 1].role === 'assistant') {
        prompt[prompt.length - 1][property] = true;
    }
    return prompt;
}

/**
 * Applies the fixed strict post-processing step to the generated messages:
 * consecutive same-role messages are merged, mid-prompt system messages are
 * demoted to user, and a user placeholder is inserted if the prompt does not
 * start with a user or system message. Native tool calls and results are preserved.
 * @param {object[]} messages Messages to post-process
 * @param {PromptNames} names Prompt names
 * @returns {object[]} Transformed messages
 */
export function postProcessPrompt(messages: PromptMessage[], names: PromptNames) {
    return mergeMessages(messages, names, { strict: true, placeholders: true, single: false, tools: true });
}

/**
 * Convert a prompt from the ChatML objects to the format used by Claude.
 * Mainly deprecated. Only used for counting tokens.
 * @param {object[]} messages Array of messages
 * @param {boolean}  addAssistantPostfix Add Assistant postfix.
 * @param {string}   addAssistantPrefill Add Assistant prefill after the assistant postfix.
 * @param {boolean}  withSysPromptSupport Indicates if the Claude model supports the system prompt format.
 * @param {boolean}  useSystemPrompt Indicates if the system prompt format should be used.
 * @param {boolean}  excludePrefixes Exlude Human/Assistant prefixes.
 * @param {string}   addSysHumanMsg Add Human message between system prompt and assistant.
 * @returns {string} Prompt for Claude
 * @copyright Prompt Conversion script taken from RisuAI by kwaroran (GPLv3).
 */
export function convertClaudePrompt(
    messages: TextPromptMessage[],
    ...options: [addAssistantPostfix: boolean, addAssistantPrefill: string, withSysPromptSupport: boolean,
        useSystemPrompt: boolean, addSysHumanMsg: string, excludePrefixes: boolean]
) {
    const [addAssistantPostfix, addAssistantPrefill, withSysPromptSupport, useSystemPrompt, addSysHumanMsg, excludePrefixes] = options;
    normalizeClaudeMessages(messages, { addAssistantPostfix, addAssistantPrefill, excludePrefixes });
    if (messages.length === 0) return '';
    let hasUser = false;
    const firstAssistantIndex = messages.findIndex((message, i) => {
        if (message.role === 'user' || message.content.includes('\n\nHuman: ')) hasUser = true;
        return message.role === 'assistant' && i > 0;
    });
    if (withSysPromptSupport && useSystemPrompt) {
        messages[0].role = 'system';
        if (firstAssistantIndex > 0 && addSysHumanMsg && !hasUser) {
            messages.splice(firstAssistantIndex, 0, { role: 'user', content: addSysHumanMsg });
        }
    } else {
        messages[0].role = 'user';
        if (firstAssistantIndex > 0 && !excludePrefixes) {
            const previous = messages[firstAssistantIndex - 1];
            previous.role = firstAssistantIndex - 1 !== 0 && previous.role === 'user' ? 'FixHumMsg' : previous.role;
        }
    }
    return messages.map((message, i) => {
        const prefix = ({
            'assistant': '\n\nAssistant: ',
            'user': '\n\nHuman: ',
            'system': i === 0 ? '' : message.name === 'example_assistant' ? '\n\nA: ' : message.name === 'example_user' ? '\n\nH: ' : excludePrefixes && message.name ? `\n\n${message.name}: ` : '\n\n',
            'FixHumMsg': '\n\nFirst message: ',
        } as Record<string, string>)[message.role] ?? '';
        return `${prefix}${message.name && message.role !== 'system' ? `${message.name}: ` : ''}${message.content}`;
    }).join('');
}

function normalizeClaudeMessages(messages: TextPromptMessage[], options: {
    addAssistantPostfix: boolean; addAssistantPrefill: string; excludePrefixes: boolean;
}) {
    //Prepare messages for claude.
    //When 'Exclude Human/Assistant prefixes' checked, setting messages role to the 'system'(last message is exception).
    if (messages.length > 0) {
        messages.forEach((m) => {
            if (!m.content) {
                m.content = '';
            }
            if (m.tool_calls) {
                m.content += JSON.stringify(m.tool_calls);
            }
        });
        if (options.excludePrefixes) messages.slice(0, -1).forEach(message => message.role = 'system');
        else messages[0].role = 'system';
        //Add the assistant's message to the end of messages.
        if (options.addAssistantPostfix) {
            messages.push({
                role: 'assistant',
                content: options.addAssistantPrefill || '',
            });
        }
    }
}


/**
 * Convert a prompt from the ChatML objects to the format used by Cohere.
 * @param {object[]} messages Array of messages
 * @param {PromptNames} names Prompt names
 * @returns {{chatHistory: object[]}} Prompt for Cohere
 */
export function convertCohereMessages(messages: TextPromptMessage[], names: PromptNames) {
    if (messages.length === 0) {
        messages.unshift({
            role: 'user',
            content: PROMPT_PLACEHOLDER,
        });
    }

    messages.forEach((msg, index) => {
        // Tool calls require an assistent primer
        if (Array.isArray(msg.tool_calls)) {
            if (index > 0 && messages[index - 1].role === 'assistant') {
                msg.content = messages[index - 1].content;
                messages.splice(index - 1, 1);
            } else {
                msg.content = `I'm going to call a tool for that: ${msg.tool_calls.map(tc => tc?.function?.name).join(', ')}`;
            }
        }
        // No names support (who would've thought)
        if (msg.name) {
            if (msg.role == 'system' && msg.name == 'example_assistant') {
                if (names.charName && !msg.content.startsWith(`${names.charName}: `)) {
                    msg.content = `${names.charName}: ${msg.content}`;
                }
            }
            if (msg.role == 'system' && msg.name == 'example_user') {
                if (names.userName && !msg.content.startsWith(`${names.userName}: `)) {
                    msg.content = `${names.userName}: ${msg.content}`;
                }
            }
            if (msg.role !== 'system' && !msg.content.startsWith(`${msg.name}: `)) {
                msg.content = `${msg.name}: ${msg.content}`;
            }
            delete msg.name;
        }
    });

    return { chatHistory: messages };
}

export function convertAI21Messages(messages: TextPromptMessage[], names: PromptNames) {
    if (!Array.isArray(messages)) {
        return [];
    }

    // Collect all the system messages up until the first instance of a non-system message, and then remove them from the messages array.
    let i = 0, systemPrompt = '';

    for (i = 0; i < messages.length; i++) {
        if (messages[i].role !== 'system') {
            break;
        }
        // Append example names if not already done by the frontend.
        if (names.userName && messages[i].name === 'example_user') {
            if (!messages[i].content.startsWith(`${names.userName}: `)) {
                messages[i].content = `${names.userName}: ${messages[i].content}`;
            }
        }
        if (names.charName && messages[i].name === 'example_assistant') {
            if (!messages[i].content.startsWith(`${names.charName}: `)) {
                messages[i].content = `${names.charName}: ${messages[i].content}`;
            }
        }
        systemPrompt += `${messages[i].content}\n\n`;
    }

    messages.splice(0, i);

    // Prevent erroring out if the messages array is empty.
    if (messages.length === 0) {
        messages.unshift({
            role: 'user',
            content: PROMPT_PLACEHOLDER,
        });
    }

    if (systemPrompt) {
        messages.unshift({
            role: 'system',
            content: systemPrompt.trim(),
        });
    }

    // Doesn't support completion names, so prepend if not already done by the frontend.
    messages.forEach(msg => {
        if ('name' in msg) {
            if (msg.role !== 'system' && !msg.content.startsWith(`${msg.name}: `)) {
                msg.content = `${msg.name}: ${msg.content}`;
            }
            delete msg.name;
        }
    });

    // Since the messaging endpoint only supports alternating turns, we have to merge messages with the same role if they follow each other
    let mergedMessages: TextPromptMessage[] = [];
    messages.forEach((message) => {
        if (mergedMessages.length > 0 && mergedMessages[mergedMessages.length - 1].role === message.role) {
            mergedMessages[mergedMessages.length - 1].content += '\n\n' + message.content;
        } else {
            mergedMessages.push(message);
        }
    });

    return mergedMessages;
}

export { convertMistralMessages, convertXAIMessages } from './prompt-converters-provider.ts';

/**
 * Merge messages with the same consecutive role, removing names if they exist.
 * @param {any[]} messages Messages to merge
 * @param {PromptNames} names Prompt names
 * @param {object} options Options for merging
 * @param {boolean} [options.strict] Enable strict mode: only allow one system message at the start, force user first message
 * @param {boolean} [options.placeholders] Add user placeholders to the messages in strict mode
 * @param {boolean} [options.single] Force every role to be user, merging all messages into one
 * @param {boolean} [options.tools] Allow tool calls in the prompt. If false, tool call messages are removed.
 * @returns {any[]} Merged messages
 */
export function mergeMessages(messages: PromptMessage[], names: PromptNames, { strict = false, placeholders = false, single = false, tools = false } = {}): PromptMessage[] {
    const options = { strict, placeholders, single, tools };
    const contentTokens = new Map<string, ContentPart>();

    // Remove names from the messages. Flatten contents and replace media URLs with tokens.
    messages.forEach((message) => {
        if (!message.content) message.content = '';
        if (Array.isArray(message.content)) {
            message.content = message.content.map(content => {
                if (content.type === 'text') return content.text;
                if (['image_url', 'video_url', 'audio_url'].includes(content.type)) {
                    const token = crypto.randomBytes(32).toString('base64');
                    contentTokens.set(token, content);
                    return token;
                }
                return '';
            }).join('\n\n');
        }
        pushNamePrefixes(message, names, options);
        if (!options.tools) {
            delete message.tool_calls;
            delete message.tool_call_id;
        }
    });

    let mergedMessages: PromptMessage[] = [];
    messages.forEach((message) => {
        const last = mergedMessages[mergedMessages.length - 1];
        if (last && last.role === message.role && message.content && message.role !== 'tool'
            && !(options.tools && (message.tool_calls || last.tool_calls))) {
            last.content = `${typeof last.content === 'string' ? last.content : ''}\n\n${typeof message.content === 'string' ? message.content : ''}`;
        } else {
            mergedMessages.push(message);
        }
    });

    if (mergedMessages.length === 0) {
        mergedMessages.unshift({ role: 'user', content: PROMPT_PLACEHOLDER });
    }

    if (contentTokens.size > 0) restoreMessageContentTokens(mergedMessages, contentTokens);

    if (strict) {
        strictMessageRoles(mergedMessages, placeholders, PROMPT_PLACEHOLDER);
        return mergeMessages(mergedMessages, names, { strict: false, placeholders, single: false, tools });
    }

    return mergedMessages;
}

/**
 * Convert a prompt from the ChatML objects to the format used by Text Completion API.
 * @param {object[]} messages Array of messages
 * @returns {string} Prompt for Text Completion API
 */
export function convertTextCompletionPrompt(messages: TextPromptMessage[] | string) {
    if (typeof messages === 'string') {
        return messages;
    }

    const messageStrings: string[] = [];
    messages.forEach(m => {
        if (m.role === 'system' && m.name === undefined) {
            messageStrings.push('System: ' + m.content);
        } else if (m.role === 'system' && m.name !== undefined) {
            messageStrings.push(m.name + ': ' + m.content);
        } else {
            messageStrings.push(m.role + ': ' + m.content);
        }
    });
    return messageStrings.join('\n') + '\nassistant:';
}

export { cachingAtDepthForOpenRouterClaude, cachingSystemPromptForOpenRouter } from './prompt-converters-cache.ts';

export function embedOpenRouterMedia(messages: PromptMessage[], { audio = true, video = true } = { audio: true, video: true }) {
    if (!Array.isArray(messages)) {
        return;
    }

    for (const message of messages) {
        if (!Array.isArray(message.content)) {
            continue;
        }

        for (const contentPart of message.content) {
            if (video && contentPart?.type === 'video_url' && contentPart.video_url?.url?.startsWith('data:')) {
                contentPart.type = 'video_url';
            }

            if (audio && contentPart?.type === 'audio_url' && contentPart.audio_url?.url?.startsWith('data:')) {
                const formatMap: Record<string, string> = {
                    'audio/mpeg': 'mp3',
                    'audio/wav': 'wav',
                };

                const [header, base64Data] = contentPart.audio_url.url.split(',');
                const mimeType = header.match(/data:([^;]+)/)?.[1] || 'audio/mpeg';

                contentPart.type = 'input_audio';
                contentPart.input_audio = {
                    format: formatMap[mimeType] || 'mp3',
                    data: base64Data,
                };

                delete contentPart.audio_url;
            }
        }
    }
}

/**
 * Adds a dummy reasoning_content field to messages with tool calls for DeepSeek reasoner.
 * @param {object[]} messages Array of messages
 * @returns {void}
 */
export function addReasoningContentToToolCalls(messages: PromptMessage[]) {
    if (!Array.isArray(messages)) {
        return;
    }

    for (const message of messages) {
        if (!Array.isArray(message.tool_calls) || 'reasoning_content' in message) {
            continue;
        }

        message.reasoning_content = '';
    }
}
