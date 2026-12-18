'use strict';
import toastr from '/react/login/workspace/notifications.js';

import { requireCharacterLifecycleShellContext } from './character-lifecycle-shell-context.js';

import { eventSource, event_types } from '/react/login/workspace/foundation.js';
import { favsToHotswap } from './RossAscends-mods.js';
import { loader } from '/react/login/workspace/action-loader.js';
import { POPUP_TYPE, Popup } from './popup.js';
import { buildCascadeSectionHtml } from './world-cascade-dialog.js';
import { t } from '/react/login/workspace/foundation.js';
import {
    fetchDeletePreflight,
    buildCharacterNameTags,
    createDeleteConfirmationOptions,
    stopGenerationAndWait,
} from './bulk-edit-delete-dialog.js';
import { BulkTagPopupHandler } from './bulk-edit-tag-popup.js';
import { BulkEditOverlaySelection } from './bulk-edit-selection.js';
import { BulkEditOverlayMenu } from './bulk-edit-menu.js';
import { CharacterContextMenu } from './bulk-edit-context-menu.js';

class BulkEditOverlayState {
    /**
     *
     * @type {number}
     */
    static browse = 0;

    /**
     *
     * @type {number}
     */
    static select = 1;
}

/**
 * Implement a SingletonPattern, allowing access to the group overlay instance
 * from everywhere via (new CharacterGroupOverlay())
 *
 * @type {Readonly<BulkEditOverlay>}
 */
let bulkEditOverlayInstance = null;
class BulkEditOverlay {
    static containerId = 'rm_print_characters_block';
    static contextMenuId = 'character_context_menu';
    static characterClass = 'character_select';
    static bogusFolderClass = 'bogus_folder_select';
    static selectModeClass = 'group_overlay_mode_select';
    static selectedClass = 'character_selected';
    static legacySelectedClass = 'bulk_select_checkbox';
    static bulkSelectedCountSelector = '[data-character-library-command="bulk-selected-count"]';
    static bulkDeleteButtonSelector = '[data-character-library-command="bulk-delete"]';

    static longPressDelay = 2500;

    #selection = new BulkEditOverlaySelection();
    #bulkTagPopupHandler = new BulkTagPopupHandler();

    /**
     * @typedef {object} LastSelected - An object noting the last selected character and its state.
     * @property {number} [characterId] - The character id of the last selected character.
     * @property {boolean} [select] - The selected state of the last selected character. <c>true</c> if it was selected, <c>false</c> if it was deselected.
     */

    /**
     * @type {LastSelected} - An object noting the last selected character and its state.
     */
    lastSelected = { characterId: undefined, select: undefined };

    /**
     * Resolved lazily: #rm_print_characters_block is React-mounted after
     * module eval, so a constructor capture would freeze null.
     * @type HTMLElement
     */
    get container() {
        return document.getElementById(BulkEditOverlay.containerId);
    }

    get state() {
        return this.#selection.state;
    }

    /** @returns {BulkEditOverlaySelection} */
    get selection() {
        return this.#selection;
    }

    get contextMenuOpen() {
        return this.#selection.contextMenuOpen;
    }

    set contextMenuOpen(value) {
        this.#selection.contextMenuOpen = value;
    }

    get contextMenu() {
        return CharacterContextMenu;
    }

    get contextMenuId() {
        return BulkEditOverlay.contextMenuId;
    }

    get longPressDelay() {
        return BulkEditOverlay.longPressDelay;
    }

    set state(newState) {
        this.#selection.state = newState;
    }

    get isRealtimeRefreshBlocked() {
        return this.#selection.state === BulkEditOverlayState.select
            || this.#selection.pendingState === BulkEditOverlayState.select
            || this.#bulkTagPopupHandler.isBusy;
    }

    get isLongPress() {
        return this.#selection.isLongPress;
    }

    set isLongPress(longPress) {
        this.#selection.isLongPress = longPress;
    }

    get stateChangeCallbacks() {
        return this.#selection.stateChangeCallbacks;
    }

    /**
     *
     * @returns {number[]}
     */
    get selectedCharacters() {
        return this.#selection.selectedCharacters;
    }

    /**
     * The instance of the bulk tag popup handler that handles tagging of all selected characters
     *
     * @returns {BulkTagPopupHandler}
     */
    get bulkTagPopupHandler() {
        return this.#bulkTagPopupHandler;
    }

    constructor() {
        if (bulkEditOverlayInstance instanceof BulkEditOverlay)
            return bulkEditOverlayInstance;

        eventSource.on(event_types.CHARACTER_GROUP_OVERLAY_STATE_CHANGE_AFTER, this.handleStateChange);
        bulkEditOverlayInstance = Object.freeze(this);
    }

    /**
     * Set the overlay to browse mode
     */
    browseState = () => this.state = BulkEditOverlayState.browse;

    /**
     * Set the overlay to select mode
     */
    selectState = () => this.state = BulkEditOverlayState.select;

    /**
     * Set up a Sortable grid for the loaded page
     */
    onPageLoad = () => {
        if (this.state !== BulkEditOverlayState.select) {
            this.browseState();
        }

        const elements = this.#getEnabledElements();
        elements.forEach(element => element.addEventListener('touchstart', this.handleHold));
        elements.forEach(element => element.addEventListener('mousedown', this.handleHold));
        elements.forEach(element => element.addEventListener('contextmenu', this.handleDefaultContextMenu));

        elements.forEach(element => element.addEventListener('touchend', this.handleLongPressEnd));
        elements.forEach(element => element.addEventListener('mouseup', this.handleLongPressEnd));
        elements.forEach(element => element.addEventListener('dragend', this.handleLongPressEnd));
        elements.forEach(element => element.addEventListener('touchmove', this.handleLongPressEnd));

        if (this.state === BulkEditOverlayState.select) {
            this.#disableClickEventsForCharacters();
            this.updateSelectedCount();
        }

        // Cohee: It only triggers when clicking on a margin between the elements?
        // Feel free to fix or remove this, I'm not sure how to.
        //this.container.addEventListener('click', this.handleCancelClick);
    };

    /**
     * Handle state changes
     *
     *
     */
    handleStateChange = () => {
        switch (this.state) {
            case BulkEditOverlayState.browse:
                this.container.classList.remove(BulkEditOverlay.selectModeClass);
                this.#selection.contextMenuOpen = false;
                this.#enableClickEventsForCharacters();
                this.clearSelectedCharacters();
                this.disableContextMenu();
                this.#disableBulkEditButtonHighlight();
                this.closeContextMenu();
                break;
            case BulkEditOverlayState.select:
                this.container.classList.add(BulkEditOverlay.selectModeClass);
                this.#disableClickEventsForCharacters();
                this.enableContextMenu();
                this.#enableBulkEditButtonHighlight();
                break;
        }

        this.stateChangeCallbacks.forEach(callback => callback(this.state));
    };

    /**
     * Block the browsers native context menu and
     * set a click event to hide the custom context menu.
     */
    enableContextMenu = () => {
        this.container.addEventListener('contextmenu', this.handleContextMenuShow);
        document.addEventListener('click', this.handleContextMenuHide);
    };

    /**
     * Remove event listeners, allowing the native browser context
     * menu to be opened.
     */
    disableContextMenu = () => {
        this.container.removeEventListener('contextmenu', this.handleContextMenuShow);
        document.removeEventListener('click', this.handleContextMenuHide);
    };

    /**
     * Opens menu on long-press.
     *
     * @param event - Pointer event
     */
    handleHold = event => BulkEditOverlayMenu.handleHold(this, event, BulkEditOverlayState);

    handleLongPressEnd = event => BulkEditOverlayMenu.handleLongPressEnd(this, event);

    handleDefaultContextMenu = event => BulkEditOverlayMenu.handleDefaultContextMenu(this, event);

    handleContextMenuShow = event => BulkEditOverlayMenu.handleShow(this, event);

    handleContextMenuHide = event => BulkEditOverlayMenu.handleHide(this, event);

    closeContextMenu = () => BulkEditOverlayMenu.close(this);

    handleCancelClick = () => BulkEditOverlayMenu.handleCancelClick(this);

    #enableClickEventsForCharacters = () => this.#getEnabledElements().forEach(element => element.removeEventListener('click', this.toggleCharacterSelected));

    #disableClickEventsForCharacters = () => this.#getEnabledElements().forEach(element => element.addEventListener('click', this.toggleCharacterSelected));

    #enableBulkEditButtonHighlight = () => BulkEditOverlayMenu.enableButtonHighlight();

    #disableBulkEditButtonHighlight = () => BulkEditOverlayMenu.disableButtonHighlight();

    #getEnabledElements = () => BulkEditOverlayMenu.getEnabledElements(this.container, BulkEditOverlay.characterClass);

    toggleCharacterSelected = event => BulkEditOverlayMenu.toggleSelected(this, event, {
        onToggle: (character, options) => this.toggleSingleCharacter(character, options),
    });

    handleShiftClick = character => BulkEditOverlayMenu.handleShiftClick(this, character, {
        containerId: BulkEditOverlay.containerId,
        characterClass: BulkEditOverlay.characterClass,
        onToggle: (target, options) => this.toggleSingleCharacter(target, options),
    });

    toggleSingleCharacter = (character, options) => BulkEditOverlayMenu.toggleSingle(this, character, options);

    /**
     * Updates the selected count element with the current count
     *
     * @param {number} [countOverride] - optional override for a manual number to set
     */
    updateSelectedCount = () => {
        void requireCharacterLifecycleShellContext().syncReactCharacterLibraryToolbarState();
    };

    /**
     * Toggles the selection of characters in a given range.
     * The range is provided by the given character and the last selected one remembered in the selection state.
     *
     * @param {HTMLElement} currentCharacter - The html element of the currently toggled character
     * @param {boolean} select - <c>true</c> if the characters in the range are to be selected, <c>false</c> if deselected
     */
    /**
     * Concurrently handle character favorite requests.
     *
     * @returns {Promise<void>}
     */
    handleContextMenuFavorite = async () => {
        const promises = [];

        for (const characterId of this.selectedCharacters) {
            promises.push(CharacterContextMenu.favorite(characterId));
        }

        await Promise.allSettled(promises);
        await requireCharacterLifecycleShellContext().getCharacters();
        await favsToHotswap();
        this.browseState();
    };

    /**
     * Concurrently handle character duplicate requests.
     *
     * @returns {Promise<number>}
     */
    handleContextMenuDuplicate = () => Promise.all(this.selectedCharacters.map(async characterId => CharacterContextMenu.duplicate(characterId)))
        .then(() => requireCharacterLifecycleShellContext().getCharacters())
        .then(() => this.browseState());

    static #buildDeleteDialogHtml = ({ count, nameTagsHtml, inTempChat, cascadeHtml }) => {
        let html = `
            <h3>${t`Delete ${count} characters?`}</h3>
            <div class="delete-dialog-names">${nameTagsHtml}</div>
            <label class="delete-dialog-option" for="del_char_checkbox">
                <input type="checkbox" id="del_char_checkbox" checked />
                <span>${t`Also delete the chat files`}</span>
            </label>`;

        if (inTempChat) {
            html += `
            <div class="delete-dialog-info">
                <span>${t`temporary chat — unsaved messages will be lost`}</span>
            </div>`;
        }

        if (cascadeHtml) {
            html += cascadeHtml;
        }

        return html;
    };

    /**
     * Shows a unified delete confirmation dialog with character names,
     * inline info banners, and optional world info cascade section.
     *
     * @returns {Promise<void>}
     */
    handleContextMenuDelete = async () => {
        const snapshot = this.selectedCharacters
            .map(id => requireCharacterLifecycleShellContext().state.characters[id])
            .filter(character => typeof character?.avatar === 'string' && character.avatar.length > 0)
            .map(character => ({ avatar: character.avatar, name: character.name }));
        const avatarList = snapshot.map(character => character.avatar);
        const count = avatarList.length;
        if (count === 0) {
            return;
        }

        // 1. Detect state before showing dialog
        const inTempChat = requireCharacterLifecycleShellContext().state.this_chid === undefined && requireCharacterLifecycleShellContext().state.name2 === requireCharacterLifecycleShellContext().state.neutralCharacterName;

        // 2. Pre-fetch world info data (does NOT close chat or change state)
        const worldInfos = await fetchDeletePreflight(avatarList);

        // 3. Build dialog HTML
        const nameTagsHtml = buildCharacterNameTags(snapshot);
        const cascadeHtml = buildCascadeSectionHtml(worldInfos);
        const dialogHtml = BulkEditOverlay.#buildDeleteDialogHtml({ count, nameTagsHtml, inTempChat, cascadeHtml });

        // 4. Configure popup
        const deleteOptions = createDeleteConfirmationOptions(worldInfos);
        const popup = new Popup(dialogHtml, POPUP_TYPE.CONFIRM, '', deleteOptions);
        const result = await popup.show();
        if (!result) return;

        // 5. Execute deletion
        const loaderHandle = loader.show({
            slug: 'bulk-delete',
            title: t`Bulk Delete`,
            message: t`Deleting ${count} character(s)…`,
            toastMode: loader.ToastMode.STATIC,
        });

        try {
            await stopGenerationAndWait();
            const deletedCount = await requireCharacterLifecycleShellContext().deleteCharacter(avatarList, {
                deleteChats: deleteOptions.deleteChats,
                deleteWorlds: deleteOptions.cascade.deleteWorlds,

                temporaryChatAcknowledged: inTempChat,
                deleteContext: { source: 'bulk', selectedCount: count },
            });
            if (deletedCount) toastr.success(t`Deleted ${deletedCount} character(s)`);
        } finally {
            loaderHandle.hide();
            this.browseState();
        }
    };

    handleContextMenuTag = () => BulkEditOverlayMenu.tag(this, this.selectedCharacters);

    addStateChangeCallback = callback => this.stateChangeCallbacks.push(callback);

    clearSelectedCharacters = () => {
        this.#selection.clear();
        void requireCharacterLifecycleShellContext().syncReactCharacterLibraryToolbarState();
    };
}

export let characterGroupOverlay;

export function initializeCharacterGroupOverlay() {
    return characterGroupOverlay ??= new BulkEditOverlay();
}

export { BulkEditOverlayState, CharacterContextMenu, BulkEditOverlay };
