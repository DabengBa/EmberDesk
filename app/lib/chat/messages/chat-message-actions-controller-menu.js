import { createMessageActionMenuInteractions } from './chat-message-actions-controller-menu-interactions.js';
import { createMessageActionMenuTransitions } from './chat-message-actions-controller-menu-transitions.js';

export function createMessageActionMenuController(root, dependencies) {
    let abortController = null;
    let initialized = false;
    const transitions = createMessageActionMenuTransitions({ root, dependencies });
    const interactions = createMessageActionMenuInteractions({
        root,
        dependencies,
        isLegacyElement: transitions.isLegacyElement,
        invalidate: transitions.invalidate,
        transitionElement: transitions.transitionElement,
        pendingHints: transitions.pendingHints,
        openExtraActions: transitions.openExtraActions,
    });
    return {
        init() {
            if (initialized) {
                return;
            }
            abortController = new AbortController();
            root.addEventListener('click', interactions.handleClick, { signal: abortController.signal });
            initialized = true;
        },
        cleanup() {
            transitions.cleanupTransitions();
            abortController?.abort();
            abortController = null;
            initialized = false;
        },
        openExtraActions: transitions.openExtraActions,
        closeExtraActions: interactions.closeExtraActions,
    };
}
