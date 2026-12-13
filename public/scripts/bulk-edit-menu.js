'use strict';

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
export function handleHold(overlay, event, states) {
    if (0 !== event.button && event.type !== 'touchstart') return;
    if (overlay.contextMenuOpen) {
        overlay.contextMenuOpen = false;
        overlay.selection.cancelNextToggle = true;
        close(overlay);
        return;
    }

    let cancel = false;
    const cancelHold = () => { cancel = true; };
    overlay.container.addEventListener('mouseup', cancelHold);
    overlay.container.addEventListener('touchend', cancelHold);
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
        overlay.container.removeEventListener('mouseup', cancelHold);
        overlay.container.removeEventListener('touchend', cancelHold);
    }, overlay.longPressDelay);
}

/** End the press and stop propagation when it was opening the menu. */
export function handleLongPressEnd(overlay, event) {
    overlay.isLongPress = false;
    if (overlay.contextMenuOpen) event.stopPropagation();
}

/** Prevent the native context menu during a long press. */
export function handleDefaultContextMenu(overlay, event) {
    if (overlay.isLongPress) {
        event.preventDefault();
        event.stopPropagation();
        return false;
    }
}

/** Open the custom context menu at the pointer position. */
export function handleShow(overlay, event) {
    event.preventDefault();
    const [x, y] = [event.clientX || event.touches[0].clientX, event.clientY || event.touches[0].clientY];
    overlay.contextMenu.show(x, y);
    overlay.contextMenuOpen = true;
}

/** Close the custom context menu when a click lands outside it. */
export function handleHide(overlay, event) {
    const contextMenu = document.getElementById(overlay.contextMenuId);
    if (false === contextMenu.contains(event.target)) {
        close(overlay);
    }
}

/** Close the context menu and clear its open flag. */
export function close(overlay) {
    overlay.contextMenu.hide();
    overlay.contextMenuOpen = false;
}

/** Leave select mode when a click is not consumed by the context menu. */
export function handleCancelClick(overlay) {
    if (false === overlay.contextMenuOpen) overlay.browseState();
    overlay.contextMenuOpen = false;
}

/** Handle the context menu's Tag action and return to browse mode. */
export function tag(overlay, selectedCharacters) {
    overlay.contextMenu.tag(selectedCharacters);
    overlay.browseState();
}

/** Highlight the native bulk-edit toggle while in select mode. */
export function enableButtonHighlight() {
    document.querySelector('[data-character-library-command="bulk-toggle"]')?.classList.add('bulk_edit_overlay_active');
}

/** Remove the select-mode highlight from the native bulk-edit toggle. */
export function disableButtonHighlight() {
    document.querySelector('[data-character-library-command="bulk-toggle"]')?.classList.remove('bulk_edit_overlay_active');
}

/** Character rows currently attached to the overlay container. */
export function getEnabledElements(container, characterClass) {
    return [...container.getElementsByClassName(characterClass)];
}

/** Toggle one character (or a shift-selected range); block input while the menu is open. */
export function toggleSelected(overlay, event, { onToggle }) {
    event.stopPropagation();
    const character = event.currentTarget;
    if (!overlay.contextMenuOpen && !overlay.selection.cancelNextToggle) {
        if (event.shiftKey) {
            document.getSelection().removeAllRanges();
            overlay.handleShiftClick(character);
        } else {
            onToggle(character);
        }
    }
    overlay.selection.cancelNextToggle = false;
}

/** Extend the selection to the last-selected character when shift is held. */
export function handleShiftClick(overlay, currentCharacter, { containerId, characterClass, onToggle }) {
    const characterId = Number(currentCharacter.getAttribute('data-chid'));
    const select = !overlay.selectedCharacters.includes(characterId);
    if (overlay.lastSelected.characterId >= 0 && overlay.lastSelected.select !== undefined
        && select === overlay.lastSelected.select) {
        overlay.selection.toggleCharactersInRange(currentCharacter, select, {
            containerId, characterClass, onToggle,
        });
    }
}

/** Toggle a single character id and remember the last toggle when requested. */
export function toggleSingle(overlay, character, { markState = true } = {}) {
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
