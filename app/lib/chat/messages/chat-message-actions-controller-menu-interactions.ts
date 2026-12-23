import { createMessageActionMenuClose, type MessageActionMenuCloseDeps } from './chat-message-actions-controller-menu-close.ts';

const EXTRA_ACTIONS_HINT_SELECTOR = '.extraMesButtonsHint';
const EXTRA_ACTIONS_CLICK_AREA_SELECTOR = '.extraMesButtons, .extraMesButtonsHint';
const REACT_MESSAGE_ROW_OWNER_SELECTOR = '[data-main-chat-message-row-owner="react"]';

export interface MessageActionMenuInteractionsDeps extends MessageActionMenuCloseDeps {
    openExtraActions: (hint: HTMLElement) => void;
}

export function createMessageActionMenuInteractions({ root, dependencies, isLegacyElement, invalidate, transitionElement, pendingHints, openExtraActions }: MessageActionMenuInteractionsDeps) {
    const closeExtraActions = createMessageActionMenuClose({
        root,
        dependencies,
        isLegacyElement,
        invalidate,
        transitionElement,
        pendingHints,
    });

    function handleClick(event: Event): void {
        const rawTarget = event.target as { nodeType?: number; parentElement?: Element | null; closest?: (selector: string) => Element | null } | null;
        const target = rawTarget?.nodeType === 3 ? rawTarget.parentElement : rawTarget;
        if (target?.closest?.(REACT_MESSAGE_ROW_OWNER_SELECTOR)) {
            return;
        }
        const hint = target?.closest?.(EXTRA_ACTIONS_HINT_SELECTOR) as HTMLElement | null;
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
