import { cancelOpacity } from '/react/login/workspace/foundation.js';

const EXTRA_ACTIONS_SELECTOR = '.extraMesButtons';
const REACT_MESSAGE_ROW_OWNER_SELECTOR = '[data-main-chat-message-row-owner="react"]';

export function createMessageActionMenuTransitions({ root, dependencies }) {
    let epoch = 0;
    const versions = new WeakMap();
    const animated = new Set();
    const pendingHints = new Set();

    function isLegacyElement(element) {
        return root.contains?.(element) !== false && !element.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR);
    }

    function invalidate(element) {
        versions.set(element, (versions.get(element) ?? 0) + 1);
        cancelOpacity(element);
        animated.delete(element);
    }

    function transitionElement(element, options) {
        invalidate(element);
        const version = versions.get(element);
        const currentEpoch = epoch;
        animated.add(element);
        dependencies.transitionElement(element, {
            duration: dependencies.animationDuration,
            easing: dependencies.animationEasing,
            ...options,
            isCurrent: () => currentEpoch === epoch && versions.get(element) === version && isLegacyElement(element),
            complete() {
                if (currentEpoch !== epoch || versions.get(element) !== version || !isLegacyElement(element)) return;
                animated.delete(element);
                options.complete?.call(element);
            },
            settled() {
                if (versions.get(element) !== version) return;
                animated.delete(element);
                pendingHints.delete(element);
            },
        });
    }

    function findExtraButtonsForHint(hint) {
        return hint.closest?.('.mes_buttons')?.querySelector?.(EXTRA_ACTIONS_SELECTOR)
            ?? hint.parentElement?.querySelector?.(EXTRA_ACTIONS_SELECTOR)
            ?? null;
    }

    function openExtraActions(hint) {
        const buttons = findExtraButtonsForHint(hint);
        if (!buttons || hint.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR)) {
            return;
        }
        invalidate(buttons);
        pendingHints.add(hint);
        transitionElement(hint, {
            opacity: 0,
            complete() {
                pendingHints.delete(hint);
                if (!isLegacyElement(buttons) || findExtraButtonsForHint(hint) !== buttons) return;
                hint.style.display = 'none';
                buttons.classList.add('visible');
                buttons.style.opacity = '0';
                buttons.style.display = 'flex';
                transitionElement(buttons, { opacity: 1 });
                dependencies.onStateChanged();
            },
        });
    }

    function cleanupTransitions() {
        epoch++;
        for (const element of animated) invalidate(element);
        pendingHints.clear();
    }

    return {
        isLegacyElement,
        invalidate,
        transitionElement,
        pendingHints,
        openExtraActions,
        cleanupTransitions,
    };
}
