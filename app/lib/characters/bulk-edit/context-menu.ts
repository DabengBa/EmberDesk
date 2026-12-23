'use strict';
import { requireCharacterLifecycleShellContext } from '../lifecycle-shell-context.ts';
import { duplicateCharacter, favoriteCharacter, deleteCharacters } from './context-menu-operations.ts';
import { BulkEditOverlay } from './BulkEditOverlay.ts';

/**
 * Static object representing the actions of the
 * character context menu override.
 */
export class CharacterContextMenu {
    /**
     * The overlay instance, captured on construction for Escape handling.
     */
    static #overlay: BulkEditOverlay | null = null;

    /**
     * Element focused before the menu opened, for focus restoration.
     */
    static #lastFocus: HTMLElement | null = null;

    /**
     * Keyboard support while the menu is open: Escape closes, arrows move.
     */
    static #onKeydown = (event: KeyboardEvent): void => {
        const contextMenu = document.getElementById(BulkEditOverlay.contextMenuId);
        if (!contextMenu || contextMenu.classList.contains('hidden')) {
            return;
        }

        // A modal layer above the menu (native popup or bulk tag popup) owns Escape.
        if (document.querySelector('dialog[open], #bulk_tag_shadow_popup')) {
            return;
        }

        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            CharacterContextMenu.#overlay?.closeContextMenu();
            return;
        }

        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
            return;
        }

        const buttons = [...contextMenu.querySelectorAll('button')];
        if (!buttons.length) {
            return;
        }

        event.preventDefault();
        const currentIndex = document.activeElement instanceof HTMLButtonElement ? buttons.indexOf(document.activeElement) : -1;
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const nextIndex = currentIndex === -1
            ? (step === 1 ? 0 : buttons.length - 1)
            : (currentIndex + step + buttons.length) % buttons.length;
        buttons[nextIndex].focus();
    };

    /**
     * Tag one or more characters,
     * opens a popup.
     */
    static tag = (selectedCharacters: number[]): void => {
        requireCharacterLifecycleShellContext().state.characterGroupOverlay.bulkTagPopupHandler.show(selectedCharacters);
    };

    /**
     * Duplicate one or more characters
     */
    static duplicate = async (characterId: number): Promise<void> => {
        await duplicateCharacter(characterId);
    };

    /**
     * Favorite a character. The list refresh after the bulk operation owns
     * the visible favorite state; the original numeric row may have moved.
     */
    static favorite = async (characterId: number): Promise<void> => {
        await favoriteCharacter(characterId);
    };

    /**
     * Delete one or more characters,
     * opens a popup.
     */
    static delete = async (characterKey: string | string[], deleteChats = false): Promise<void> => {
        await deleteCharacters(characterKey, deleteChats);
    };

    /**
     * Show the context menu at the given position
     */
    static show = (positionX: number, positionY: number): void => {
        const contextMenu = document.getElementById(BulkEditOverlay.contextMenuId);
        if (!contextMenu) return;
        contextMenu.style.left = `${positionX}px`;
        contextMenu.style.top = `${positionY}px`;

        contextMenu.classList.remove('hidden');

        // Adjust position if context menu is outside of viewport
        const boundingRect = contextMenu.getBoundingClientRect();
        if (boundingRect.right > window.innerWidth) {
            contextMenu.style.left = `${positionX - (boundingRect.right - window.innerWidth)}px`;
        }
        if (boundingRect.bottom > window.innerHeight) {
            contextMenu.style.top = `${positionY - (boundingRect.bottom - window.innerHeight)}px`;
        }

        CharacterContextMenu.#lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        document.addEventListener('keydown', CharacterContextMenu.#onKeydown, true);
        contextMenu.querySelector('button')?.focus();
    };

    /**
     * Hide the context menu
     */
    static hide = (): void => {
        const contextMenu = document.getElementById(BulkEditOverlay.contextMenuId);
        if (!contextMenu) return;
        contextMenu.classList.add('hidden');
        document.removeEventListener('keydown', CharacterContextMenu.#onKeydown, true);
        if (contextMenu.contains(document.activeElement)) {
            CharacterContextMenu.#lastFocus?.focus();
        }
    };

    /**
     * Sets up the context menu for the given overlay
     */
    constructor(characterGroupOverlay: BulkEditOverlay) {
        CharacterContextMenu.#overlay = characterGroupOverlay;
        const contextMenuItems = [
            { id: 'character_context_menu_favorite', callback: characterGroupOverlay.handleContextMenuFavorite },
            { id: 'character_context_menu_duplicate', callback: characterGroupOverlay.handleContextMenuDuplicate },
            { id: 'character_context_menu_delete', callback: characterGroupOverlay.handleContextMenuDelete },
            { id: 'character_context_menu_tag', callback: characterGroupOverlay.handleContextMenuTag },
        ];

        contextMenuItems.forEach(contextMenuItem => document.getElementById(contextMenuItem.id)?.addEventListener('click', contextMenuItem.callback));
    }
}
