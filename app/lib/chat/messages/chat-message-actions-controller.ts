import { transitionOpacity } from '../ui-motion.ts';
import { createMessageActionMenuController } from './chat-message-actions-controller-menu.ts';

export const MESSAGE_ACTION_TIERS = Object.freeze({
    highFrequency: ['extraMesButtonsHint', 'mes_copy', 'mes_edit'],
    secondary: ['mes_reasoning_copy', 'mes_translate', 'mes_narrate'],
    danger: ['mes_edit_delete', 'mes_reasoning_delete'],
});

const MESSAGE_ACTION_SNAPSHOT_SCHEMA = 'mainChatMessageActionSnapshotSchema';
const GENERIC_MESSAGE_ACTION_CLASSES = new Set([
    'mes_button',
    'menu_button',
    'edit_button',
    'right_menu_button',
    'interactable',
    'displayNone',
]);

export interface MessageActionTransitionOptions {
    opacity?: number;
    duration?: number;
    easing?: string;
    isCurrent?: () => boolean;
    complete?: (this: HTMLElement) => void;
    settled?: () => void;
}

export interface ChatMessageActionsDependencies {
    getExpandMessageActions: () => boolean;
    transitionElement: (element: HTMLElement, options: MessageActionTransitionOptions) => void;
    animationDuration: number;
    animationEasing: string;
    onStateChanged: () => void;
    onReactOwnedOutsideClick: () => void;
}

export interface MessageActionSnapshot {
    schema: string;
    messageId: string;
    eligible: true;
    expanded: boolean;
    availableActions: string[];
    highFrequencyActions: string[];
    secondaryActions: string[];
    dangerActions: string[];
}

function getDefaultExpandMessageActionsState(): boolean {
    // The "always expand message actions" setting is retired; actions open via
    // the hint menu only. Kept as a stable dependency-override seam for tests.
    return false;
}

function isElementLike(value: unknown): value is HTMLElement {
    return Boolean(
        value
        && typeof value === 'object'
        && typeof (value as HTMLElement).querySelectorAll === 'function'
        && typeof (value as HTMLElement).getAttribute === 'function',
    );
}

function getMessageActionNameFromClassList(classList: Iterable<string> | null | undefined): string | null {
    for (const className of classList ?? []) {
        if (!className || GENERIC_MESSAGE_ACTION_CLASSES.has(className) || className.startsWith('fa-')) {
            continue;
        }

        if (
            className === 'extraMesButtonsHint'
            || className.startsWith('sd_')
        ) {
            return className;
        }

        if (className.startsWith('mes_')) {
            return className;
        }
    }

    return null;
}

function getVisibleMessageActionNames(messageRow: HTMLElement): string[] {
    const availableActions: string[] = [];
    const seenActions = new Set<string>();
    const actionNodes = Array.from(messageRow.querySelectorAll?.('[role="button"]') ?? []);

    for (const actionNode of actionNodes) {
        const actionName = getMessageActionNameFromClassList(actionNode.classList);
        if (!actionName || seenActions.has(actionName)) {
            continue;
        }

        seenActions.add(actionName);
        availableActions.push(actionName);
    }

    return availableActions;
}

/**
 * Builds a DOM-derived message-action snapshot without changing legacy ownership.
 */
export function buildMessageActionSnapshot(
    messageRow: unknown,
    dependencyOverrides: { getExpandMessageActions?: () => boolean } = {},
): MessageActionSnapshot | null {
    if (!isElementLike(messageRow)) {
        return null;
    }

    const messageId = String(messageRow.getAttribute('mesid') ?? '').trim();
    if (!messageId || !messageRow.querySelector?.('.mes_buttons')) {
        return null;
    }

    const getExpandMessageActions = dependencyOverrides.getExpandMessageActions ?? getDefaultExpandMessageActionsState;
    const availableActions = getVisibleMessageActionNames(messageRow);
    const extraButtons = Array.from(messageRow.querySelectorAll<HTMLElement>('.extraMesButtons'));
    const hiddenHints = Array.from(messageRow.querySelectorAll<HTMLElement>('.extraMesButtonsHint'));
    const expanded = Boolean(
        getExpandMessageActions()
        || extraButtons.some(button => button.classList?.contains?.('visible') || button.style?.display === 'flex')
        || hiddenHints.some(hint => hint.style?.display === 'none'),
    );

    return {
        schema: MESSAGE_ACTION_SNAPSHOT_SCHEMA,
        messageId,
        eligible: true,
        expanded,
        availableActions,
        highFrequencyActions: MESSAGE_ACTION_TIERS.highFrequency.filter(actionName => availableActions.includes(actionName)),
        secondaryActions: MESSAGE_ACTION_TIERS.secondary.filter(actionName => availableActions.includes(actionName)),
        dangerActions: MESSAGE_ACTION_TIERS.danger.filter(actionName => availableActions.includes(actionName)),
    };
}


/**
 * Creates a root-scoped controller for low-risk message action menu affordances.
 */
export function createChatMessageActionsController(
    root: Document | HTMLElement = globalThis.document,
    dependencyOverrides: Partial<ChatMessageActionsDependencies> = {},
) {
    if (!root) {
        throw new Error('Chat message actions controller requires a root');
    }

    const dependencies: ChatMessageActionsDependencies = {
        getExpandMessageActions: () => false,
        transitionElement: transitionOpacity as unknown as ChatMessageActionsDependencies['transitionElement'],
        animationDuration: 0,
        animationEasing: 'linear',
        onStateChanged: () => {},
        onReactOwnedOutsideClick: () => {},
        ...dependencyOverrides,
    };
    return createMessageActionMenuController(root, dependencies);
}
