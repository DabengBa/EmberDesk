const EXTRA_ACTIONS_HINT_SELECTOR = '.extraMesButtonsHint';
const EXTRA_ACTIONS_OPEN_SELECTOR = '.extraMesButtons.visible';
const REACT_MESSAGE_ROW_OWNER_SELECTOR = '[data-main-chat-message-row-owner="react"]';

export function createMessageActionMenuClose({ root, dependencies, isLegacyElement, invalidate, transitionElement, pendingHints }) {
    function restoreHiddenHint(hint) {
        if (!isLegacyElement(hint)) return;
        hint.style.display = '';
        transitionElement(hint, {
            opacity: 0.3,
            complete() {
                hint.style.opacity = '';
            },
        });
    }

    function closeExtraActions() {
        for (const hint of pendingHints) {
            invalidate(hint);
            if (isLegacyElement(hint)) hint.style.opacity = '';
        }
        pendingHints.clear();
        const visibleButtons = Array.from(root.querySelectorAll?.(EXTRA_ACTIONS_OPEN_SELECTOR) ?? [])
            .filter(button => !button.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR));
        if (visibleButtons.length === 0) {
            return;
        }
        const hiddenHints = Array.from(root.querySelectorAll?.(EXTRA_ACTIONS_HINT_SELECTOR) ?? [])
            .filter(hint => (
                hint.style.display === 'none'
                && !hint.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR)
            ));
        let remainingVisibleButtons = visibleButtons.length;
        function finishClosingButtons(buttons) {
            buttons.style.display = 'none';
            buttons.classList.remove('visible');
            for (const hint of hiddenHints) {
                restoreHiddenHint(hint);
            }
            remainingVisibleButtons -= 1;
            if (remainingVisibleButtons === 0) {
                dependencies.onStateChanged();
            }
        }
        for (const buttons of visibleButtons) {
            transitionElement(buttons, {
                opacity: 0,
                complete() {
                    finishClosingButtons(buttons);
                },
            });
        }
    }

    return closeExtraActions;
}
