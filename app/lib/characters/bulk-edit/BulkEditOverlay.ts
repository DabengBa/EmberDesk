'use strict';
import toastr from '../../notifications.ts';

import { requireCharacterLifecycleShellContext } from '../lifecycle-shell-context.ts';

import { eventSource, event_types } from '../../events.ts';
import { loader } from '../../dom/action-loader.ts';
import { t } from '../../i18n/runtime.ts';
import {
    fetchDeletePreflight,
    buildCharacterNameTags,
    createDeleteConfirmationOptions,
    stopGenerationAndWait,
} from './delete-dialog.ts';
import { BulkTagPopupHandler } from './tag-popup.ts';
import { BulkEditOverlaySelection, type LastSelectedState } from './selection.ts';
import { BulkEditOverlayMenu } from './menu.ts';
import { CharacterContextMenu } from './context-menu.ts';

class BulkEditOverlayState {
    static browse = 0;
    static select = 1;
}

/**
 * Implement a SingletonPattern, allowing access to the group overlay instance
 * from everywhere via (new CharacterGroupOverlay())
 */
let bulkEditOverlayInstance: Readonly<BulkEditOverlay> | null = null;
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

    get lastSelected(): LastSelectedState {
        return this.#selection.lastSelected;
    }

    set lastSelected(value: LastSelectedState) {
        this.#selection.lastSelected = value;
    }

    /**
     * Resolved lazily: #rm_print_characters_block is React-mounted after
     * module eval, so a constructor capture would freeze null.
     */
    get container(): HTMLElement | null {
        return document.getElementById(BulkEditOverlay.containerId);
    }

    get state(): number {
        return this.#selection.state;
    }

    get selection(): BulkEditOverlaySelection {
        return this.#selection;
    }

    get contextMenuOpen(): boolean {
        return this.#selection.contextMenuOpen;
    }

    set contextMenuOpen(value: boolean) {
        this.#selection.contextMenuOpen = value;
    }

    get contextMenu(): typeof CharacterContextMenu {
        return CharacterContextMenu;
    }

    get contextMenuId(): string {
        return BulkEditOverlay.contextMenuId;
    }

    get longPressDelay(): number {
        return BulkEditOverlay.longPressDelay;
    }

    set state(newState: number) {
        this.#selection.state = newState;
    }

    get isRealtimeRefreshBlocked(): boolean {
        return this.#selection.state === BulkEditOverlayState.select
            || this.#selection.pendingState === BulkEditOverlayState.select
            || this.#bulkTagPopupHandler.isBusy;
    }

    get isLongPress(): boolean {
        return this.#selection.isLongPress;
    }

    set isLongPress(longPress: boolean) {
        this.#selection.isLongPress = longPress;
    }

    get stateChangeCallbacks(): Array<(state: number) => void> {
        return this.#selection.stateChangeCallbacks;
    }

    get selectedCharacters(): number[] {
        return this.#selection.selectedCharacters;
    }

    /**
     * The instance of the bulk tag popup handler that handles tagging of all selected characters
     */
    get bulkTagPopupHandler(): BulkTagPopupHandler {
        return this.#bulkTagPopupHandler;
    }

    constructor() {
        if (bulkEditOverlayInstance instanceof BulkEditOverlay)
            return bulkEditOverlayInstance as BulkEditOverlay;

        eventSource.on(event_types.CHARACTER_GROUP_OVERLAY_STATE_CHANGE_AFTER, this.handleStateChange);
        bulkEditOverlayInstance = Object.freeze(this);
    }

    /**
     * Set the overlay to browse mode
     */
    browseState = (): number => this.state = BulkEditOverlayState.browse;

    /**
     * Set the overlay to select mode
     */
    selectState = (): number => this.state = BulkEditOverlayState.select;

    /**
     * Set up a Sortable grid for the loaded page
     */
    onPageLoad = (): void => {
        if (this.state !== BulkEditOverlayState.select) {
            this.browseState();
        }

        const elements = this.#getEnabledElements();
        elements.forEach(element => element.addEventListener('touchstart', this.handleHold as EventListener));
        elements.forEach(element => element.addEventListener('mousedown', this.handleHold as EventListener));
        elements.forEach(element => element.addEventListener('contextmenu', this.handleDefaultContextMenu));

        elements.forEach(element => element.addEventListener('touchend', this.handleLongPressEnd));
        elements.forEach(element => element.addEventListener('mouseup', this.handleLongPressEnd));
        elements.forEach(element => element.addEventListener('dragend', this.handleLongPressEnd));
        elements.forEach(element => element.addEventListener('touchmove', this.handleLongPressEnd));

        if (this.state === BulkEditOverlayState.select) {
            this.#disableClickEventsForCharacters();
            this.updateSelectedCount();
        }
    };

    /**
     * Handle state changes
     */
    handleStateChange = (): void => {
        switch (this.state) {
            case BulkEditOverlayState.browse:
                this.container?.classList.remove(BulkEditOverlay.selectModeClass);
                this.#selection.contextMenuOpen = false;
                this.#enableClickEventsForCharacters();
                this.clearSelectedCharacters();
                this.disableContextMenu();
                this.#disableBulkEditButtonHighlight();
                this.closeContextMenu();
                break;
            case BulkEditOverlayState.select:
                this.container?.classList.add(BulkEditOverlay.selectModeClass);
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
    enableContextMenu = (): void => {
        this.container?.addEventListener('contextmenu', this.handleContextMenuShow as EventListener);
        document.addEventListener('click', this.handleContextMenuHide);
    };

    /**
     * Remove event listeners, allowing the native browser context
     * menu to be opened.
     */
    disableContextMenu = (): void => {
        this.container?.removeEventListener('contextmenu', this.handleContextMenuShow as EventListener);
        document.removeEventListener('click', this.handleContextMenuHide);
    };

    /**
     * Opens menu on long-press.
     */
    handleHold = (event: MouseEvent | TouchEvent): void => BulkEditOverlayMenu.handleHold(this, event, BulkEditOverlayState);

    handleLongPressEnd = (event: Event): void => BulkEditOverlayMenu.handleLongPressEnd(this, event);

    handleDefaultContextMenu = (event: Event): boolean | undefined => BulkEditOverlayMenu.handleDefaultContextMenu(this, event);

    handleContextMenuShow = (event: MouseEvent | TouchEvent): void => BulkEditOverlayMenu.handleShow(this, event);

    handleContextMenuHide = (event: Event): void => BulkEditOverlayMenu.handleHide(this, event);

    closeContextMenu = (): void => BulkEditOverlayMenu.close(this);

    handleCancelClick = (): void => BulkEditOverlayMenu.handleCancelClick(this);

    #enableClickEventsForCharacters = (): void => this.#getEnabledElements().forEach(element => element.removeEventListener('click', this.toggleCharacterSelected as EventListener));

    #disableClickEventsForCharacters = (): void => this.#getEnabledElements().forEach(element => element.addEventListener('click', this.toggleCharacterSelected as EventListener));

    #enableBulkEditButtonHighlight = (): void => BulkEditOverlayMenu.enableButtonHighlight();

    #disableBulkEditButtonHighlight = (): void => BulkEditOverlayMenu.disableButtonHighlight();

    #getEnabledElements = (): Element[] => BulkEditOverlayMenu.getEnabledElements(this.container, BulkEditOverlay.characterClass);

    toggleCharacterSelected = (event: MouseEvent): void => BulkEditOverlayMenu.toggleSelected(this, event, {
        onToggle: (character: Element, options?: { markState?: boolean }) => this.toggleSingleCharacter(character, options),
    });

    handleShiftClick = (character: Element): void => BulkEditOverlayMenu.handleShiftClick(this, character, {
        containerId: BulkEditOverlay.containerId,
        characterClass: BulkEditOverlay.characterClass,
        onToggle: (target: HTMLElement, options?: { markState?: boolean }) => this.toggleSingleCharacter(target, options),
    });

    toggleSingleCharacter = (character: Element, options?: { markState?: boolean }): void => BulkEditOverlayMenu.toggleSingle(this, character, options);

    /**
     * Updates the selected count element with the current count
     */
    updateSelectedCount = (_countOverride?: number): void => {
        void requireCharacterLifecycleShellContext().syncReactCharacterLibraryToolbarState();
    };

    /**
     * Concurrently handle character favorite requests.
     */
    handleContextMenuFavorite = async (): Promise<void> => {
        const promises: Promise<void>[] = [];

        for (const characterId of this.selectedCharacters) {
            promises.push(CharacterContextMenu.favorite(characterId));
        }

        await Promise.allSettled(promises);
        await requireCharacterLifecycleShellContext().getCharacters();
        await requireCharacterLifecycleShellContext().favsToHotswap?.();
        this.browseState();
    };

    /**
     * Concurrently handle character duplicate requests.
     */
    handleContextMenuDuplicate = (): Promise<number> => Promise.all(this.selectedCharacters.map(async characterId => CharacterContextMenu.duplicate(characterId)))
        .then(() => requireCharacterLifecycleShellContext().getCharacters())
        .then(() => this.browseState());

    static #buildDeleteDialogHtml = ({ count, nameTagsHtml, inTempChat, cascadeHtml }: {
        count: number;
        nameTagsHtml: string;
        inTempChat: boolean;
        cascadeHtml: string;
    }): string => {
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
     */
    handleContextMenuDelete = async (): Promise<void> => {
        const snapshot = this.selectedCharacters
            .map(id => requireCharacterLifecycleShellContext().state.characters[id])
            .filter(character => typeof character?.avatar === 'string' && character.avatar.length > 0)
            .map(character => ({ avatar: character.avatar as string, name: character.name as string }));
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
        const cascadeHtml = requireCharacterLifecycleShellContext().buildCascadeSectionHtml?.(worldInfos) ?? '';
        const dialogHtml = BulkEditOverlay.#buildDeleteDialogHtml({ count, nameTagsHtml, inTempChat, cascadeHtml });

        // 4. Configure popup
        const deleteOptions = createDeleteConfirmationOptions(worldInfos);
        const { Popup, POPUP_TYPE } = requireCharacterLifecycleShellContext();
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
            void loaderHandle.hide();
            this.browseState();
        }
    };

    handleContextMenuTag = (): void => BulkEditOverlayMenu.tag(this, this.selectedCharacters);

    addStateChangeCallback = (callback: (state: number) => void): number => this.stateChangeCallbacks.push(callback);

    clearSelectedCharacters = (): void => {
        this.#selection.clear();
        void requireCharacterLifecycleShellContext().syncReactCharacterLibraryToolbarState();
    };
}

export let characterGroupOverlay: BulkEditOverlay | undefined;

export function initializeCharacterGroupOverlay(): BulkEditOverlay {
    return characterGroupOverlay ??= new BulkEditOverlay();
}

export { BulkEditOverlayState, CharacterContextMenu, BulkEditOverlay };
