import { translate } from '/react/login/workspace/foundation.js';
import { getCharacterLibraryFetchErrorData, hasCharacterLibraryPayloadChanged } from './character-library-query-helpers.js';
import { createCharacterListPublication, createCharacterListRealtime, createCharacterListReconciliation } from './character-list-state-lifecycle.js';

/** Owns membership publication, refresh order, and realtime admission for the workspace list. */
export function createCharacterListLifecycle(deps) {
    const pendingDeletedCharacterAvatars = new Set();

    function markPendingDeletion(avatars) {
        for (const avatar of avatars) {
            if (typeof avatar === 'string' && avatar.length > 0) pendingDeletedCharacterAvatars.add(avatar);
        }
    }

    const publish = createCharacterListPublication({
        ...deps,
        hasPayloadChanged: hasCharacterLibraryPayloadChanged,
    }, pendingDeletedCharacterAvatars);

    let characterRefreshTail = Promise.resolve();

    function refresh({ reportStatus = false, required = false } = {}) {
        const refresh = characterRefreshTail.then(async () => {
            try {
                if (reportStatus && deps.isRealtimeRefreshBlocked()) return null;
                const snapshot = await deps.fetchSnapshot();
                // The user can enter bulk mode while the request is in flight.
                if (reportStatus && deps.isRealtimeRefreshBlocked()) return null;
                if (await publish(snapshot) === false) return reportStatus ? false : undefined;
                return reportStatus ? true : undefined;
            } catch (error) {
                console.error('Failed to fetch characters:', error);
                const errorData = getCharacterLibraryFetchErrorData(error);
                if (errorData?.overflow && !reportStatus) {
                    await deps.warnOverflow();
                }
                if (required) throw error;
                return reportStatus ? false : undefined;
            }
        });
        characterRefreshTail = refresh.catch(() => {});
        return refresh;
    }

    function startRealtime() {
        createCharacterListRealtime(deps, refresh);
    }

    function removeCharactersFromLifecycle(deletedAvatars) {
        if (typeof deps.removeCharacters === 'function') {
            return deps.removeCharacters(deletedAvatars);
        }
        // Legacy fallback: remove from the live array in place.
        return removeCharactersFromState(deps.getCharacters(), deletedAvatars);
    }

    const reconcileAfterDelete = createCharacterListReconciliation(deps, removeCharactersFromLifecycle);

    return { publish, refresh, startRealtime, markPendingDeletion, reconcileAfterDelete };
}

/**
 * Resolves current character ids to stable avatar keys.
 *
 * @param {Array<{avatar?: string}>} characters
 * @param {number[]} characterIds
 * @returns {string[]}
 */
export function resolveCharacterAvatarsByIds(characters, characterIds) {
    return characterIds
        .map(id => characters[id]?.avatar)
        .filter(avatar => typeof avatar === 'string' && avatar.length > 0);
}

/**
 * Resolves avatar keys to delete candidates while preserving explicit keys
 * that are no longer present in the local character list.
 *
 * @param {Array<{avatar?: string}>} characters
 * @param {string[]} avatars
 * @returns {{avatar: string, character: object|null, index: number}[]}
 */
export function getCharacterDeleteCandidates(characters, avatars) {
    return avatars
        .filter(avatar => typeof avatar === 'string' && avatar.length > 0)
        .map(avatar => {
            const index = characters.findIndex(character => character?.avatar === avatar);
            return {
                avatar,
                character: index === -1 ? null : characters[index],
                index,
            };
        });
}

/**
 * Removes characters from the provided list in place using avatar keys.
 *
 * @param {Array<{avatar?: string}>} characters
 * @param {string[]} avatars
 * @returns {Array<object>}
 */
export function removeCharactersFromState(characters, avatars) {
    const avatarSet = new Set(avatars);
    const removed = [];

    for (let index = characters.length - 1; index >= 0; index--) {
        if (!avatarSet.has(characters[index]?.avatar)) {
            continue;
        }

        const [character] = characters.splice(index, 1);
        removed.unshift(character);
    }

    return removed;
}

/**
 * Checks whether a character edit response should refresh the local character list entry.
 *
 * @param {Array<{avatar?: string}>} characters
 * @param {FormDataEntryValue|null} avatar
 * @returns {boolean}
 */
export function shouldRefreshCharacterAfterEdit(characters, avatar) {
    return typeof avatar === 'string'
        && avatar.length > 0
        && characters.some(character => character?.avatar === avatar);
}

/**
 * Updates the delete affordance for character bulk edit selection.
 *
 * @param {HTMLElement|null} deleteButton
 * @param {boolean} hasSelection
 * @param {{focus?: Function}|null} [fallbackFocusElement]
 * @returns {void}
 */
export function updateBulkDeleteButtonState(deleteButton, hasSelection, fallbackFocusElement = null) {
    if (!deleteButton) {
        return;
    }

    const isDisabled = !hasSelection;
    deleteButton.classList.toggle('disabled', isDisabled);
    deleteButton.setAttribute('aria-disabled', String(isDisabled));

    if (isDisabled) {
        deleteButton.setAttribute('tabindex', '-1');
        if (globalThis.document?.activeElement === deleteButton) {
            deleteButton.blur();
            fallbackFocusElement?.focus?.();
        }
        return;
    }

    deleteButton.setAttribute('tabindex', '0');
}

/**
 * Updates the visible bulk selection count and any actions tied to that count.
 *
 * @param {object} options
 * @param {HTMLElement|null} options.selectedCount
 * @param {HTMLElement|null} options.deleteButton
 * @param {HTMLElement|null} [options.fallbackFocusElement]
 * @param {number} count
 * @returns {void}
 */
export function updateBulkSelectionCountState({ selectedCount, deleteButton, fallbackFocusElement = null }, count) {
    updateBulkDeleteButtonState(deleteButton, count > 0, fallbackFocusElement);

    if (!selectedCount) {
        return;
    }

    selectedCount.textContent = getBulkSelectionShortCountText(count);
    selectedCount.setAttribute('title', `${count} characters selected`);
    selectedCount.setAttribute('aria-label', `${count} characters selected`);
}

/**
 * Returns the compact visible count used by the character-list toolbar.
 * Full semantics stay on title/aria-label because this label is intentionally short.
 *
 * @param {number} count
 * @returns {string}
 */
export function getBulkSelectionShortCountText(count) {
    return translate('${0} sel', null).replace('${0}', String(count));
}

/**
 * Synchronizes visible character rows with the persisted bulk selection model.
 * Hidden filtered-out rows stay selected in the model, but visible rows always
 * reflect the current model after sorting, filtering, or pagination redraws.
 *
 * @param {object} options
 * @param {{getElementsByClassName: Function}|null} options.container
 * @param {number[]} options.selectedCharacterIds
 * @param {string} [options.characterClass]
 * @param {string} [options.selectedClass]
 * @param {string} [options.checkboxClass]
 * @returns {number} Number of visible rows restored as selected
 */
export function syncBulkSelectionDomState({
    container,
    selectedCharacterIds,
    characterClass = 'character_select',
    selectedClass = 'character_selected',
    checkboxClass = 'bulk_select_checkbox',
}) {
    if (!container) {
        return 0;
    }

    const selectedIdSet = new Set(selectedCharacterIds.map(id => Number(id)));
    let visibleSelectedCount = 0;

    for (const character of container.getElementsByClassName(characterClass)) {
        const characterId = Number(character.getAttribute('data-chid'));
        const isSelected = selectedIdSet.has(characterId);
        const checkbox = character.querySelector('.' + checkboxClass);

        character.classList.toggle(selectedClass, isSelected);
        character.setAttribute('aria-selected', String(isSelected));
        character.setAttribute('aria-checked', String(isSelected));
        if (checkbox) {
            checkbox.checked = isSelected;
            checkbox.setAttribute('aria-checked', String(isSelected));
        }
        if (isSelected) {
            visibleSelectedCount++;
        }
    }

    return visibleSelectedCount;
}
