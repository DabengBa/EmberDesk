'use strict';
import { eventSource, event_types } from '../../events.ts';

export interface LastSelectedState {
    characterId: number | undefined;
    select: boolean | undefined;
}

export interface ToggleRangeOptions {
    containerId: string;
    characterClass: string;
    onToggle: (character: HTMLElement, options?: { markState?: boolean }) => void;
}

/**
 * Owns the bulk-overlay's mutable selection/state bookkeeping. Every field
 * maps to a former private field of BulkEditOverlay; the host class keeps the
 * authoritative DOM and public API and delegates only the state transitions.
 */
export class BulkEditOverlaySelection {
    #state = 0;
    #pendingState = 0;
    isLongPress = false;
    stateChangeCallbacks: Array<(state: number) => void> = [];
    selectedCharacters: number[] = [];
    contextMenuOpen = false;
    cancelNextToggle = false;
    lastSelected: LastSelectedState = { characterId: undefined, select: undefined };

    get state(): number {
        return this.#state;
    }

    set state(newState: number) {
        if (this.#pendingState === newState) return;

        this.#pendingState = newState;
        eventSource.emit(event_types.CHARACTER_GROUP_OVERLAY_STATE_CHANGE_BEFORE, newState)
            .then(() => {
                if (this.#pendingState !== newState) return;
                this.#state = newState;
                void eventSource.emit(event_types.CHARACTER_GROUP_OVERLAY_STATE_CHANGE_AFTER, this.state);
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new Event('character-library-bulk-idle'));
                }
            })
            .catch(() => {
                if (this.#pendingState === newState) {
                    this.#pendingState = this.#state;
                }
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new Event('character-library-bulk-idle'));
                }
            });
    }

    get pendingState(): number {
        return this.#pendingState;
    }

    add(characterId: number): void {
        if (!this.selectedCharacters.includes(characterId)) {
            this.selectedCharacters.push(characterId);
        }
    }

    remove(characterId: number): void {
        this.selectedCharacters = this.selectedCharacters.filter(item => characterId !== item);
    }

    clear(): void {
        this.selectedCharacters.length = 0;
        this.lastSelected = { characterId: undefined, select: undefined };
    }

    toggleCharactersInRange(currentCharacter: Element, select: boolean, { containerId, characterClass, onToggle }: ToggleRangeOptions): void {
        const currentCharacterId = Number(currentCharacter.getAttribute('data-chid'));
        const characters = Array.from(document.querySelectorAll('#' + containerId + ' .' + characterClass));

        const startIndex = characters.findIndex(c => Number(c.getAttribute('data-chid')) === Number(this.lastSelected.characterId));
        const endIndex = characters.findIndex(c => Number(c.getAttribute('data-chid')) === currentCharacterId);
        if (startIndex === -1 || endIndex === -1) return;

        for (let i = Math.min(startIndex, endIndex); i <= Math.max(startIndex, endIndex); i++) {
            const character = characters[i];
            const characterId = Number(character.getAttribute('data-chid'));
            const isCharacterSelected = this.selectedCharacters.includes(characterId);

            // Only toggle the character if it wasn't on the state we have are toggling towards.
            // Also doing a weird type check, because typescript checker doesn't like the return of 'querySelectorAll'.
            if ((select && !isCharacterSelected || !select && isCharacterSelected) && character instanceof HTMLElement) {
                onToggle(character, { markState: currentCharacterId == characterId });
            }
        }
    }
}
