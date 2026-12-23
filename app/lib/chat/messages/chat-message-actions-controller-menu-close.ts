import type { ChatMessageActionsDependencies, MessageActionTransitionOptions } from './chat-message-actions-controller.ts';

const EXTRA_ACTIONS_HINT_SELECTOR = '.extraMesButtonsHint';
const EXTRA_ACTIONS_OPEN_SELECTOR = '.extraMesButtons.visible';
const REACT_MESSAGE_ROW_OWNER_SELECTOR = '[data-main-chat-message-row-owner="react"]';

export interface MessageActionMenuCloseDeps {
    root: Document | HTMLElement;
    dependencies: ChatMessageActionsDependencies;
    isLegacyElement: (element: HTMLElement) => boolean;
    invalidate: (element: HTMLElement) => void;
    transitionElement: (element: HTMLElement, options: MessageActionTransitionOptions) => void;
    pendingHints: Set<HTMLElement>;
}

export function createMessageActionMenuClose({ root, dependencies, isLegacyElement, invalidate, transitionElement, pendingHints }: MessageActionMenuCloseDeps): () => void {
    function restoreHiddenHint(hint: HTMLElement): void {
        if (!isLegacyElement(hint)) return;
        hint.style.display = '';
        transitionElement(hint, {
            opacity: 0.3,
            complete() {
                hint.style.opacity = '';
            },
        });
    }

    function closeExtraActions(): void {
        for (const hint of pendingHints) {
            invalidate(hint);
            if (isLegacyElement(hint)) hint.style.opacity = '';
        }
        pendingHints.clear();
        const visibleButtons = Array.from(root.querySelectorAll?.<HTMLElement>(EXTRA_ACTIONS_OPEN_SELECTOR) ?? [])
            .filter(button => !button.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR));
        if (visibleButtons.length === 0) {
            return;
        }
        const hiddenHints = Array.from(root.querySelectorAll?.<HTMLElement>(EXTRA_ACTIONS_HINT_SELECTOR) ?? [])
            .filter(hint => (
                hint.style.display === 'none'
                && !hint.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR)
            ));
        let remainingVisibleButtons = visibleButtons.length;
        function finishClosingButtons(buttons: HTMLElement): void {
            buttons.style.display = 'none';
            buttons.classList.remove('visible');
            remainingVisibleButtons -= 1;
            if (remainingVisibleButtons === 0) {
                for (const hint of hiddenHints) {
                    restoreHiddenHint(hint);
                }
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
