import type { ChatMessageActionsDependencies } from './chat-message-actions-controller.ts';
import { createMessageActionMenuInteractions } from './chat-message-actions-controller-menu-interactions.ts';
import { createMessageActionMenuTransitions } from './chat-message-actions-controller-menu-transitions.ts';

export function createMessageActionMenuController(
    root: Document | HTMLElement,
    dependencies: ChatMessageActionsDependencies,
) {
    let abortController: AbortController | null = null;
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
        init(): void {
            if (initialized) {
                return;
            }
            abortController = new AbortController();
            root.addEventListener('click', interactions.handleClick, { signal: abortController.signal });
            initialized = true;
        },
        cleanup(): void {
            transitions.cleanupTransitions();
            abortController?.abort();
            abortController = null;
            initialized = false;
        },
        openExtraActions: transitions.openExtraActions,
        closeExtraActions: interactions.closeExtraActions,
    };
}
