import { REASONING_PREFIX, REASONING_SUFFIX, REASONING_SEPARATOR } from '/react/login/workspace/foundation.js';
import { updateMessageBlock } from './message-service.js';
import { requireMessageShellContext } from '/react/login/workspace/foundation.js';
import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { getRegexedString, regex_placement } from './extensions/regex/engine.js';
import { t } from '/react/login/workspace/foundation.js';
import { macros, MacroCategory } from './macros/macro-system.js';
import { escapeRegex, trimSpaces } from './utils.js';
import { FIXED_REASONING_TEMPLATE, ReasoningType } from './reasoning-base.js';
import { PromptReasoning } from './reasoning-prompt.js';

function registerReasoningMacros() {
    macros.register('reasoningPrefix', {
        category: MacroCategory.PROMPTS,
        description: t`The prefix string used before reasoning blocks`,
        handler: () => REASONING_PREFIX,
    });
    macros.register('reasoningSuffix', {
        category: MacroCategory.PROMPTS,
        description: t`The suffix string used after reasoning blocks`,
        handler: () => REASONING_SUFFIX,
    });
    macros.register('reasoningSeparator', {
        category: MacroCategory.PROMPTS,
        description: t`The separator between thinking content and response`,
        handler: () => REASONING_SEPARATOR,
    });
}


/**
 * Removes reasoning from a string if auto-parsing is enabled.
 * @param {string} str Input string
 * @returns {string} Output string
 */
export function removeReasoningFromString(str) {
    const parsedReasoning = parseReasoningFromString(str);
    return parsedReasoning?.content ?? str;
}

/**
 * Parses reasoning from a string using the power user reasoning settings or optional template.
 * @typedef {Object} ParsedReasoning
 * @property {string} reasoning Reasoning block
 * @property {string} content Message content
 * @param {string} str Content of the message
 * @param {Object} options Optional arguments
 * @param {boolean} [options.strict=true] Whether the reasoning block **has** to be at the beginning of the provided string (excluding whitespaces), or can be anywhere in it
 * @param {ReasoningTemplate} template Optional reasoning template to use instead of the fixed markers
 * @returns {ParsedReasoning|null} Parsed reasoning block and message content
 */
export function parseReasoningFromString(str, { strict = true } = {}, template = null) {
    template = template ?? FIXED_REASONING_TEMPLATE;  // if no template given, use the fixed reasoning markers

    // Both prefix and suffix must be defined
    if (!template.prefix || !template.suffix) {
        return null;
    }

    try {
        const regex = new RegExp(`${(strict ? '^\\s*?' : '')}${escapeRegex(template.prefix)}(.*?)${escapeRegex(template.suffix)}`, 's');

        let didReplace = false;
        let reasoning = '';
        let content = String(str).replace(regex, (_match, captureGroup) => {
            didReplace = true;
            reasoning = captureGroup;
            return '';
        });

        if (didReplace) {
            reasoning = trimSpaces(reasoning);
            content = trimSpaces(content);
        }

        return { reasoning, content };
    } catch (error) {
        console.error('[Reasoning] Error parsing reasoning block', error);
        return null;
    }
}

/**
 * Formats reasoning and content into a string using the reasoning template.
 * This is the inverse of parseReasoningFromString.
 * @typedef {Object} FormattedReasoning
 * @property {string} formatted The formatted string with reasoning wrapped in prefix/suffix
 * @property {string} contentOnly The content without reasoning
 * @param {string} reasoning The reasoning/thinking text
 * @param {string} content The main content/response text
 * @param {ReasoningTemplate} [template=null] Optional template to use. Defaults to the fixed markers
 * @returns {FormattedReasoning} Object containing both formatted (reasoning + content) and contentOnly
 */
export function formatReasoning(reasoning, content, template = null) {
    template = template ?? FIXED_REASONING_TEMPLATE;

    // If no reasoning provided, return content only
    if (!reasoning || !template.prefix || !template.suffix) {
        return { formatted: content, contentOnly: content };
    }

    // Substitute macros in template parts
    const { substituteParams } = requireMessageShellContext();
    const prefix = substituteParams(template.prefix || '');
    const suffix = substituteParams(template.suffix || '');
    const separator = substituteParams(template.separator || '');

    // Build the formatted string: prefix + reasoning + suffix + separator + content
    const formatted = `${prefix}${reasoning}${suffix}${separator}${content}`;

    return { formatted, contentOnly: content };
}

function registerReasoningAppEvents() {
    const eventHandler = (/** @type {string} */ type, /** @type {number} */ idx) => {
        console.debug('[Reasoning] Auto-parsing reasoning block for message', idx);
        const prefix = type === event_types.MESSAGE_RECEIVED ? PromptReasoning.getLatestPrefix() : '';
        const message = requireMessageShellContext().state.chat[idx];

        if (!message) {
            console.warn('[Reasoning] Message not found', idx);
            return null;
        }

        if (!message.mes || message.mes === '...') {
            console.debug('[Reasoning] Message content is empty or a placeholder', idx);
            return null;
        }

        if (message.extra?.reasoning && !prefix) {
            console.debug('[Reasoning] Message already has reasoning', idx);
            return null;
        }

        const parsedReasoning = parseReasoningFromString(prefix + message.mes);

        // No reasoning block found
        if (!parsedReasoning) {
            return;
        }

        // Make sure the message has an extra object
        if (!message.extra || typeof message.extra !== 'object') {
            message.extra = {};
        }

        const contentUpdated = !!parsedReasoning.reasoning || parsedReasoning.content !== message.mes;

        // If reasoning was found, add it to the message
        if (parsedReasoning.reasoning) {
            message.extra.reasoning = getRegexedString(parsedReasoning.reasoning, regex_placement.REASONING);
            message.extra.reasoning_type = ReasoningType.Parsed;
        }

        // Update the message text if it was changed
        if (parsedReasoning.content !== message.mes) {
            message.mes = parsedReasoning.content;
        }

        if (contentUpdated) {
            requireMessageShellContext().saveChatDebounced();

            // Find if a message already exists in DOM and must be updated
            const messageRendered = document.querySelector(`.mes[mesid="${idx}"]`) !== null;
            if (messageRendered) {
                console.debug('[Reasoning] Updating message block', idx);
                updateMessageBlock(idx, message);
            }
        }
    };

    for (const event of [event_types.MESSAGE_RECEIVED, event_types.MESSAGE_UPDATED]) {
        eventSource.on(event, (/** @type {number} */ idx) => eventHandler(event, idx));
    }

    for (const event of [event_types.GENERATION_STOPPED, event_types.GENERATION_ENDED, event_types.CHAT_CHANGED]) {
        eventSource.on(event, () => PromptReasoning.clearLatest());
    }
}

/**
 * Initializes reasoning settings and event handlers.
 */
export function initReasoning() {
    registerReasoningMacros();
    registerReasoningAppEvents();
}
