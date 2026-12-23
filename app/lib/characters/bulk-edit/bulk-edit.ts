import { requireCharacterLifecycleShellContext } from '../lifecycle-shell-context.ts';
import { BulkEditOverlayState, CharacterContextMenu } from './BulkEditOverlay.ts';
import { event_types, eventSource } from '../../events.ts';

const overlay = () => requireCharacterLifecycleShellContext().state.characterGroupOverlay;
const syncReactCharacterLibraryToolbarState = () => requireCharacterLifecycleShellContext().syncReactCharacterLibraryToolbarState();

function isReactCharacterLibraryOwner(): boolean {
    return document.getElementById('rm_print_characters_block')?.dataset.reactCharacterLibraryOwner === 'react';
}

let is_bulk_edit = false;

function guardBulkCheckboxClick(event: Event): void {
    if (event.target instanceof Element && event.target.closest('.bulk_select_checkbox')) {
        event.stopImmediatePropagation();
    }
}

const enableBulkEdit = (): void => {
    enableBulkSelect();
    overlay().selectState();
    is_bulk_edit = true;
    overlay().updateSelectedCount(0);
    void syncReactCharacterLibraryToolbarState();
};

const disableBulkEdit = (): void => {
    disableBulkSelect();
    overlay().browseState();
    is_bulk_edit = false;
    overlay().updateSelectedCount(0);
    void syncReactCharacterLibraryToolbarState();
};

/**
 * Deletes all characters that have been selected via the bulk checkboxes.
 */
async function onDeleteButtonClick(): Promise<void> {
    console.log('Delete button clicked');
    const deleteButton = document.querySelector('[data-character-library-command="bulk-delete"]');
    if (deleteButton?.classList.contains('disabled') || deleteButton?.hasAttribute('disabled')) {
        return;
    }

    // Reuse the overlay's delete flow; it also no-ops when selection is empty.
    await overlay().handleContextMenuDelete();
}

/**
 * Enables bulk selection by adding a checkbox next to each character.
 */
function enableBulkSelect(): void {
    // The React character library owns row markup and renders its own bulk
    // checkboxes from the bulkMode store snapshot; only the container class and
    // delegated click guard remain relevant here.
    if (!isReactCharacterLibraryOwner()) {
        document.querySelectorAll('#rm_print_characters_block .character_select').forEach(el => {
            // Prevent checkbox from adding multiple times (because of stage change callback)
            if (el.querySelector('.bulk_select_checkbox')) {
                return;
            }
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'bulk_select_checkbox';
            checkbox.setAttribute('aria-label', 'Select character for bulk edit');
            checkbox.setAttribute('aria-checked', 'false');
            checkbox.setAttribute('aria-describedby', 'character-library-bulk-selection-hint');
            el.setAttribute('role', 'checkbox');
            el.setAttribute('aria-selected', 'false');
            el.setAttribute('aria-checked', 'false');
            el.setAttribute('aria-describedby', 'character-library-bulk-selection-hint');
            el.prepend(checkbox);
        });
        document.querySelectorAll('#rm_print_characters_block.group_overlay_mode_select .bogus_folder_select')
            .forEach(element => element.classList.add('disabled'));
    }

    document.getElementById('rm_print_characters_block')?.classList.add('bulk_select');
    // We also need to disable the default click event for the character_select divs
    document.removeEventListener('click', guardBulkCheckboxClick);
    document.addEventListener('click', guardBulkCheckboxClick);
}

/**
 * Disables bulk selection by removing the checkboxes.
 */
function disableBulkSelect(): void {
    if (!isReactCharacterLibraryOwner()) {
        document.querySelectorAll('.bulk_select_checkbox').forEach(element => element.remove());
        document.querySelectorAll('#rm_print_characters_block .character_select').forEach(element => {
            for (const attribute of ['role', 'aria-selected', 'aria-checked', 'aria-describedby']) element.removeAttribute(attribute);
        });
        document.querySelectorAll('#rm_print_characters_block.group_overlay_mode_select .bogus_folder_select')
            .forEach(element => element.classList.remove('disabled'));
    }
    document.getElementById('rm_print_characters_block')?.classList.remove('bulk_select');
    document.removeEventListener('click', guardBulkCheckboxClick);
}

/**
 * Entry point that runs on page load.
 */
export function initBulkEdit(): void {
    overlay().addStateChangeCallback((state: number) => {
        if (state === BulkEditOverlayState.select) enableBulkEdit();
        if (state === BulkEditOverlayState.browse) disableBulkEdit();
    });

    const characterContextMenu = new CharacterContextMenu(overlay());
    eventSource.on(event_types.CHARACTER_PAGE_LOADED, () => {
        if (is_bulk_edit) {
            enableBulkSelect();
        }
        overlay().onPageLoad();
        void syncReactCharacterLibraryToolbarState();
    });
    console.debug('Character context menu initialized', characterContextMenu);
}

export const __test = { onDeleteButtonClick };
