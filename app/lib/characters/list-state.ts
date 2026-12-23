import { translate } from '../i18n/runtime.ts';
import { getCharacterLibraryFetchErrorData, hasCharacterLibraryPayloadChanged } from './query-helpers.ts';
import { createCharacterListPublication, createCharacterListRealtime, createCharacterListReconciliation } from './list-state-lifecycle.ts';

/** Owns membership publication, refresh order, and realtime admission for the workspace list. */
export function createCharacterListLifecycle(deps: Record<string, any>) {
    const pendingDeletedCharacterAvatars = new Set<string>();

    function markPendingDeletion(avatars: Iterable<unknown>): void {
        for (const avatar of avatars) {
            if (typeof avatar === 'string' && avatar.length > 0) pendingDeletedCharacterAvatars.add(avatar);
        }
    }

    const publish = createCharacterListPublication({
        ...deps,
        hasPayloadChanged: hasCharacterLibraryPayloadChanged,
    }, pendingDeletedCharacterAvatars);

    let characterRefreshTail: Promise<any> = Promise.resolve();

    function refresh({ reportStatus = false, required = false } = {}): Promise<any> {
        const nextRefresh = characterRefreshTail.then(async () => {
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
        characterRefreshTail = nextRefresh.catch(() => {});
        return nextRefresh;
    }

    let realtimeStarted = false;

    function startRealtime(): void {
        if (realtimeStarted) return;
        realtimeStarted = true;
        createCharacterListRealtime(deps, refresh);
    }

    function removeCharactersFromLifecycle(deletedAvatars: string[]) {
        if (typeof deps.removeCharacters === 'function') {
            return deps.removeCharacters(deletedAvatars);
        }
        // Legacy fallback: remove from the live array in place.
        return removeCharactersFromState(deps.getCharacters(), deletedAvatars);
    }

    const reconcileAfterDelete = createCharacterListReconciliation(deps, removeCharactersFromLifecycle);

    return { publish, refresh, startRealtime, markPendingDeletion, reconcileAfterDelete };
}

export function resolveCharacterAvatarsByIds(characters: Array<{ avatar?: string }>, characterIds: number[]): string[] {
    return characterIds
        .map(id => characters[id]?.avatar)
        .filter((avatar): avatar is string => typeof avatar === 'string' && avatar.length > 0);
}

export function getCharacterDeleteCandidates<T extends { avatar?: string }>(
    characters: T[],
    avatars: unknown[],
): Array<{ avatar: string; character: T | null; index: number }> {
    return avatars
        .filter((avatar): avatar is string => typeof avatar === 'string' && avatar.length > 0)
        .map(avatar => {
            const index = characters.findIndex(character => character?.avatar === avatar);
            return {
                avatar,
                character: index === -1 ? null : characters[index],
                index,
            };
        });
}

export function removeCharactersFromState<T extends { avatar?: string }>(characters: T[], avatars: string[]): T[] {
    const avatarSet = new Set(avatars);
    const removed: T[] = [];

    for (let index = characters.length - 1; index >= 0; index--) {
        const avatar = characters[index]?.avatar;
        if (!avatar || !avatarSet.has(avatar)) {
            continue;
        }

        const [character] = characters.splice(index, 1);
        removed.unshift(character);
    }

    return removed;
}

export function shouldRefreshCharacterAfterEdit(characters: Array<{ avatar?: string }>, avatar: FormDataEntryValue | null | unknown): boolean {
    return typeof avatar === 'string'
        && avatar.length > 0
        && characters.some(character => character?.avatar === avatar);
}

export function updateBulkDeleteButtonState(
    deleteButton: HTMLElement | null,
    hasSelection: boolean,
    fallbackFocusElement: { focus?: () => void } | null = null,
): void {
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

export function updateBulkSelectionCountState(
    { selectedCount, deleteButton, fallbackFocusElement = null }: {
        selectedCount: HTMLElement | null;
        deleteButton: HTMLElement | null;
        fallbackFocusElement?: HTMLElement | null;
    },
    count: number,
): void {
    updateBulkDeleteButtonState(deleteButton, count > 0, fallbackFocusElement);

    if (!selectedCount) {
        return;
    }

    selectedCount.textContent = getBulkSelectionShortCountText(count);
    selectedCount.setAttribute('title', `${count} characters selected`);
    selectedCount.setAttribute('aria-label', `${count} characters selected`);
}

export function getBulkSelectionShortCountText(count: number): string {
    return translate('${0} sel', null).replace('${0}', String(count));
}

export function syncBulkSelectionDomState({
    container,
    selectedCharacterIds,
    characterClass = 'character_select',
    selectedClass = 'character_selected',
    checkboxClass = 'bulk_select_checkbox',
}: {
    container: { getElementsByClassName: (name: string) => HTMLCollectionOf<Element> | Element[] } | null;
    selectedCharacterIds: Array<number | string>;
    characterClass?: string;
    selectedClass?: string;
    checkboxClass?: string;
}): number {
    if (!container) {
        return 0;
    }

    const selectedIdSet = new Set(selectedCharacterIds.map(id => Number(id)));
    let visibleSelectedCount = 0;

    for (const character of Array.from(container.getElementsByClassName(characterClass))) {
        const characterId = Number(character.getAttribute('data-chid'));
        const isSelected = selectedIdSet.has(characterId);
        const checkbox = character.querySelector<HTMLInputElement>('.' + checkboxClass);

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
