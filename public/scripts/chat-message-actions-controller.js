import { transitionOpacity } from '/react/login/workspace/foundation.js';
import { createMessageActionMenuController } from './chat-message-actions-controller-menu.js';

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

function getDefaultExpandMessageActionsState() {
    // The "always expand message actions" setting is retired; actions open via
    // the hint menu only. Kept as a stable dependency-override seam for tests.
    return false;
}

function isElementLike(value) {
    return Boolean(
        value
        && typeof value === 'object'
        && typeof value.querySelectorAll === 'function'
        && typeof value.getAttribute === 'function',
    );
}

function getMessageActionNameFromClassList(classList) {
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

function getVisibleMessageActionNames(messageRow) {
    const availableActions = [];
    const seenActions = new Set();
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
 * @param {Element} messageRow Message row candidate
 * @param {object} [dependencyOverrides] Runtime dependency overrides
 * @param {() => boolean} [dependencyOverrides.getExpandMessageActions] Reads expanded action setting
 * @returns {object|null}
 */
export function buildMessageActionSnapshot(messageRow, dependencyOverrides = {}) {
    if (!isElementLike(messageRow)) {
        return null;
    }

    const messageId = String(messageRow.getAttribute('mesid') ?? '').trim();
    if (!messageId || !messageRow.querySelector?.('.mes_buttons')) {
        return null;
    }

    const getExpandMessageActions = dependencyOverrides.getExpandMessageActions ?? getDefaultExpandMessageActionsState;
    const availableActions = getVisibleMessageActionNames(messageRow);
    const extraButtons = Array.from(messageRow.querySelectorAll('.extraMesButtons'));
    const hiddenHints = Array.from(messageRow.querySelectorAll('.extraMesButtonsHint'));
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
 * @param {Document|HTMLElement} root Event root
 * @param {object} [dependencyOverrides] Runtime dependency overrides
 * @param {() => boolean} [dependencyOverrides.getExpandMessageActions] Reads expanded action setting
 * @param {(element: Element, options: object) => void} [dependencyOverrides.transitionElement] Transition adapter
 * @param {number} [dependencyOverrides.animationDuration] Transition duration
 * @param {string} [dependencyOverrides.animationEasing] Transition easing
 * @param {() => void} [dependencyOverrides.onStateChanged] Bridge callback after DOM state changes
 * @param {() => void} [dependencyOverrides.onReactOwnedOutsideClick] React state-owner close callback
 * @returns {{init: () => void, cleanup: () => void, openExtraActions: (hint: Element) => void, closeExtraActions: () => void}}
 */
export function createChatMessageActionsController(root = globalThis.document, dependencyOverrides = {}) {
    if (!root) {
        throw new Error('Chat message actions controller requires a root');
    }

    const dependencies = {
        getExpandMessageActions: () => false,
        transitionElement: transitionOpacity,
        animationDuration: 0,
        animationEasing: 'linear',
        onStateChanged: () => {},
        onReactOwnedOutsideClick: () => {},
        ...dependencyOverrides,
    };
    return createMessageActionMenuController(root, dependencies);
}
