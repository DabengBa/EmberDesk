'use strict';
import { requireCharacterLifecycleShellContext } from './character-lifecycle-shell-context.js';
import { duplicateCharacter, favoriteCharacter, deleteCharacters } from './bulk-edit-context-menu-operations.js';
import { BulkEditOverlay } from './BulkEditOverlay.js';

/**
 * Static object representing the actions of the
 * character context menu override.
 */
export class CharacterContextMenu {
    /**
     * The overlay instance, captured on construction for Escape handling.
     * @type {BulkEditOverlay?}
     */
    static #overlay = null;

    /**
     * Element focused before the menu opened, for focus restoration.
     * @type {HTMLElement?}
     */
    static #lastFocus = null;

    /**
     * Keyboard support while the menu is open: Escape closes, arrows move.
     * @param {KeyboardEvent} event
     */
    static #onKeydown = (event) => {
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
        const currentIndex = buttons.indexOf(document.activeElement);
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const nextIndex = currentIndex === -1
            ? (step === 1 ? 0 : buttons.length - 1)
            : (currentIndex + step + buttons.length) % buttons.length;
        buttons[nextIndex].focus();
    };

    /**
     * Tag one or more characters,
     * opens a popup.
     *
     * @param {Array<number>} selectedCharacters
     */
    static tag = (selectedCharacters) => {
        requireCharacterLifecycleShellContext().state.characterGroupOverlay.bulkTagPopupHandler.show(selectedCharacters);
    };

    /**
     * Duplicate one or more characters
     *
     * @param {number} characterId
     * @returns {Promise<any>}
     */
    static duplicate = async (characterId) => {
        await duplicateCharacter(characterId);
    };

    /**
     * Favorite a character. The list refresh after the bulk operation owns
     * the visible favorite state; the original numeric row may have moved.
     *
     * @param {number} characterId
     * @returns {Promise<void>}
     */
    static favorite = async (characterId) => {
        await favoriteCharacter(characterId);
    };

    /**
     * Delete one or more characters,
     * opens a popup.
     *
     * @param {string|string[]} characterKey
     * @param {boolean} [deleteChats]
     * @returns {Promise<void>}
     */
    static delete = async (characterKey, deleteChats = false) => {
        await deleteCharacters(characterKey, deleteChats);
    };

    /**
     * Show the context menu at the given position
     *
     * @param positionX
     * @param positionY
     */
    static show = (positionX, positionY) => {
        let contextMenu = document.getElementById(BulkEditOverlay.contextMenuId);
        contextMenu.style.left = `${positionX}px`;
        contextMenu.style.top = `${positionY}px`;

        document.getElementById(BulkEditOverlay.contextMenuId).classList.remove('hidden');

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
    static hide = () => {
        const contextMenu = document.getElementById(BulkEditOverlay.contextMenuId);
        contextMenu.classList.add('hidden');
        document.removeEventListener('keydown', CharacterContextMenu.#onKeydown, true);
        if (contextMenu.contains(document.activeElement)) {
            CharacterContextMenu.#lastFocus?.focus();
        }
    };

    /**
     * Sets up the context menu for the given overlay
     *
     * @param characterGroupOverlay
     */
    constructor(characterGroupOverlay) {
        CharacterContextMenu.#overlay = characterGroupOverlay;
        const contextMenuItems = [
            { id: 'character_context_menu_favorite', callback: characterGroupOverlay.handleContextMenuFavorite },
            { id: 'character_context_menu_duplicate', callback: characterGroupOverlay.handleContextMenuDuplicate },
            { id: 'character_context_menu_delete', callback: characterGroupOverlay.handleContextMenuDelete },
            { id: 'character_context_menu_tag', callback: characterGroupOverlay.handleContextMenuTag },
        ];

        contextMenuItems.forEach(contextMenuItem => document.getElementById(contextMenuItem.id).addEventListener('click', contextMenuItem.callback));
    }
}
