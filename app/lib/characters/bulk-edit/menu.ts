'use strict';

import type { BulkEditOverlay } from './BulkEditOverlay.ts';

export const BulkEditOverlayMenu = {
    handleHold,
    handleLongPressEnd,
    handleDefaultContextMenu,
    handleShow,
    handleHide,
    close,
    handleCancelClick,
    enableButtonHighlight,
    disableButtonHighlight,
    getEnabledElements,
    toggleSelected,
    handleShiftClick,
    toggleSingle,
    tag,
};

/** Open the menu after a long press in select mode, otherwise enter select mode. */
function handleHold(overlay: BulkEditOverlay, event: MouseEvent | TouchEvent, states: { browse: number; select: number }): void {
    if ('button' in event && 0 !== event.button && event.type !== 'touchstart') return;
    if (overlay.contextMenuOpen) {
        overlay.contextMenuOpen = false;
        overlay.selection.cancelNextToggle = true;
        close(overlay);
        return;
    }

    let cancel = false;
    const cancelHold = () => { cancel = true; };
    const container = overlay.container;
    container?.addEventListener('mouseup', cancelHold);
    container?.addEventListener('touchend', cancelHold);
    overlay.isLongPress = true;

    setTimeout(() => {
        if (overlay.isLongPress && !cancel) {
            if (overlay.state === states.browse) {
                overlay.selectState();
            } else if (overlay.state === states.select) {
                overlay.contextMenuOpen = true;
                handleShow(overlay, event);
            }
        }
        container?.removeEventListener('mouseup', cancelHold);
        container?.removeEventListener('touchend', cancelHold);
    }, overlay.longPressDelay);
}

/** End the press and stop propagation when it was opening the menu. */
function handleLongPressEnd(overlay: BulkEditOverlay, event: Event): void {
    overlay.isLongPress = false;
    if (overlay.contextMenuOpen) event.stopPropagation();
}

/** Prevent the native context menu during a long press. */
function handleDefaultContextMenu(overlay: BulkEditOverlay, event: Event): boolean | undefined {
    if (overlay.isLongPress) {
        event.preventDefault();
        event.stopPropagation();
        return false;
    }
    return undefined;
}

/** Open the custom context menu at the pointer position. */
function handleShow(overlay: BulkEditOverlay, event: MouseEvent | TouchEvent): void {
    event.preventDefault();
    const x = ('clientX' in event && event.clientX) || ('touches' in event ? event.touches[0]?.clientX ?? 0 : 0);
    const y = ('clientY' in event && event.clientY) || ('touches' in event ? event.touches[0]?.clientY ?? 0 : 0);
    overlay.contextMenu.show(x, y);
    overlay.contextMenuOpen = true;
}

/** Close the custom context menu when a click lands outside it. */
function handleHide(overlay: BulkEditOverlay, event: Event): void {
    const contextMenu = document.getElementById(overlay.contextMenuId);
    if (contextMenu && false === contextMenu.contains(event.target as Node | null)) {
        close(overlay);
    }
}

/** Close the context menu and clear its open flag. */
function close(overlay: BulkEditOverlay): void {
    overlay.contextMenu.hide();
    overlay.contextMenuOpen = false;
}

/** Leave select mode when a click is not consumed by the context menu. */
function handleCancelClick(overlay: BulkEditOverlay): void {
    if (false === overlay.contextMenuOpen) overlay.browseState();
    overlay.contextMenuOpen = false;
}

/** Handle the context menu's Tag action and return to browse mode. */
function tag(overlay: BulkEditOverlay, selectedCharacters: number[]): void {
    overlay.contextMenu.tag(selectedCharacters);
    overlay.browseState();
}

/** Highlight the native bulk-edit toggle while in select mode. */
function enableButtonHighlight(): void {
    document.querySelector('[data-character-library-command="bulk-toggle"]')?.classList.add('bulk_edit_overlay_active');
}

/** Remove the select-mode highlight from the native bulk-edit toggle. */
function disableButtonHighlight(): void {
    document.querySelector('[data-character-library-command="bulk-toggle"]')?.classList.remove('bulk_edit_overlay_active');
}

/** Character rows currently attached to the overlay container. */
function getEnabledElements(container: HTMLElement | null, characterClass: string): Element[] {
    if (!container) return [];
    return [...container.getElementsByClassName(characterClass)];
}

/** Toggle one character (or a shift-selected range); block input while the menu is open. */
function toggleSelected(
    overlay: BulkEditOverlay,
    event: MouseEvent,
    { onToggle }: { onToggle: (character: Element, options?: { markState?: boolean }) => void },
): void {
    event.stopPropagation();
    const character = event.currentTarget as Element | null;
    if (!character) return;
    if (!overlay.contextMenuOpen && !overlay.selection.cancelNextToggle) {
        if (event.shiftKey) {
            document.getSelection()?.removeAllRanges();
            overlay.handleShiftClick(character);
        } else {
            onToggle(character);
        }
    }
    overlay.selection.cancelNextToggle = false;
}

/** Extend the selection to the last-selected character when shift is held. */
function handleShiftClick(
    overlay: BulkEditOverlay,
    currentCharacter: Element,
    { containerId, characterClass, onToggle }: {
        containerId: string;
        characterClass: string;
        onToggle: (character: HTMLElement, options?: { markState?: boolean }) => void;
    },
): void {
    const characterId = Number(currentCharacter.getAttribute('data-chid'));
    const select = !overlay.selectedCharacters.includes(characterId);
    if (overlay.lastSelected.characterId !== undefined && overlay.lastSelected.characterId >= 0 && overlay.lastSelected.select !== undefined
        && select === overlay.lastSelected.select) {
        overlay.selection.toggleCharactersInRange(currentCharacter, select, {
            containerId, characterClass, onToggle,
        });
    }
}

/** Toggle a single character id and remember the last toggle when requested. */
function toggleSingle(overlay: BulkEditOverlay, character: Element, { markState = true }: { markState?: boolean } = {}): void {
    const characterId = Number(character.getAttribute('data-chid'));
    const select = !overlay.selectedCharacters.includes(characterId);
    if (select) {
        overlay.selection.add(characterId);
    } else {
        overlay.selection.remove(characterId);
    }
    overlay.updateSelectedCount();
    if (markState) {
        overlay.lastSelected.characterId = characterId;
        overlay.lastSelected.select = select;
    }
}
