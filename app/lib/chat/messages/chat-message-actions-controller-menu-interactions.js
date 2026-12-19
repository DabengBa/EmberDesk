import { createMessageActionMenuClose } from './chat-message-actions-controller-menu-close.js';

const EXTRA_ACTIONS_HINT_SELECTOR = '.extraMesButtonsHint';
const EXTRA_ACTIONS_CLICK_AREA_SELECTOR = '.extraMesButtons, .extraMesButtonsHint';
const REACT_MESSAGE_ROW_OWNER_SELECTOR = '[data-main-chat-message-row-owner="react"]';

export function createMessageActionMenuInteractions({ root, dependencies, isLegacyElement, invalidate, transitionElement, pendingHints, openExtraActions }) {
    const closeExtraActions = createMessageActionMenuClose({
        root,
        dependencies,
        isLegacyElement,
        invalidate,
        transitionElement,
        pendingHints,
    });

    function handleClick(event) {
        const target = event.target;
        if (target?.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR)) {
            return;
        }
        const hint = target?.closest?.(EXTRA_ACTIONS_HINT_SELECTOR);
        if (hint) {
            openExtraActions(hint);
            return;
        }
        if (dependencies.getExpandMessageActions()) {
            return;
        }
        if (!target?.closest?.(EXTRA_ACTIONS_CLICK_AREA_SELECTOR)) {
            if (event.isTrusted === false) {
                return;
            }
            dependencies.onReactOwnedOutsideClick();
            closeExtraActions();
        }
    }
    return { closeExtraActions, handleClick };
}
