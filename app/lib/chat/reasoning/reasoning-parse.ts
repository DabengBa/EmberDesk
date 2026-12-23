import { REASONING_PREFIX, REASONING_SUFFIX, REASONING_SEPARATOR } from '../../constants.ts';
import { updateMessageBlock } from '../messages/message-service.js';
import { requireMessageShellContext } from '../message-shell-context.ts';
import { eventSource, event_types } from '../../events.ts';
import { getRegexedString, regex_placement } from '../../regex/engine.ts';
import { t } from '../../i18n/runtime.ts';
import { macros, MacroCategory } from '../../macros/macro-system.js';
import { escapeRegex, trimSpaces } from '../../utils/index.ts';
import { FIXED_REASONING_TEMPLATE, ReasoningType, type ReasoningTemplate } from './reasoning-base.ts';
import { PromptReasoning } from './reasoning-prompt.ts';

export interface ParsedReasoning {
    reasoning: string;
    content: string;
}

export interface FormattedReasoning {
    formatted: string;
    contentOnly: string;
}

function registerReasoningMacros(): void {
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
 */
export function removeReasoningFromString(str: string): string {
    const parsedReasoning = parseReasoningFromString(str);
    return parsedReasoning?.content ?? str;
}

/**
 * Parses reasoning from a string using the power user reasoning settings or optional template.
 */
export function parseReasoningFromString(
    str: string,
    { strict = true }: { strict?: boolean } = {},
    template: ReasoningTemplate | null = null,
): ParsedReasoning | null {
    const activeTemplate = template ?? FIXED_REASONING_TEMPLATE; // if no template given, use the fixed reasoning markers

    // Both prefix and suffix must be defined
    if (!activeTemplate.prefix || !activeTemplate.suffix) {
        return null;
    }

    try {
        const regex = new RegExp(`${(strict ? '^\\s*?' : '')}${escapeRegex(activeTemplate.prefix)}(.*?)${escapeRegex(activeTemplate.suffix)}`, 's');

        let didReplace = false;
        let reasoning = '';
        let content = String(str).replace(regex, (_match, captureGroup: string) => {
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
 */
export function formatReasoning(
    reasoning: string,
    content: string,
    template: ReasoningTemplate | null = null,
): FormattedReasoning {
    const activeTemplate = template ?? FIXED_REASONING_TEMPLATE;

    // If no reasoning provided, return content only
    if (!reasoning || !activeTemplate.prefix || !activeTemplate.suffix) {
        return { formatted: content, contentOnly: content };
    }

    // Substitute macros in template parts
    const { substituteParams } = requireMessageShellContext();
    const prefix = substituteParams(activeTemplate.prefix || '');
    const suffix = substituteParams(activeTemplate.suffix || '');
    const separator = substituteParams(activeTemplate.separator || '');

    // Build the formatted string: prefix + reasoning + suffix + separator + content
    const formatted = `${prefix}${reasoning}${suffix}${separator}${content}`;

    return { formatted, contentOnly: content };
}

function registerReasoningAppEvents(): void {
    const eventHandler = (type: string, idx: number): null | undefined => {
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
        return undefined;
    };

    for (const event of [event_types.MESSAGE_RECEIVED, event_types.MESSAGE_UPDATED]) {
        eventSource.on(event, (idx: number) => eventHandler(event, idx));
    }

    for (const event of [event_types.GENERATION_STOPPED, event_types.GENERATION_ENDED, event_types.CHAT_CHANGED]) {
        eventSource.on(event, () => PromptReasoning.clearLatest());
    }
}

/**
 * Initializes reasoning settings and event handlers.
 */
export function initReasoning(): void {
    registerReasoningMacros();
    registerReasoningAppEvents();
}
