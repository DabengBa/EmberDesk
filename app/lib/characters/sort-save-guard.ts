export interface SortSaveToken {
    version: number;
    expectedRevision: number | null | undefined;
    overlapped: boolean;
}

export interface SortSaveGuard {
    changed: () => void;
    begin(expectedRevision?: number | null): SortSaveToken;
    finish: (save: SortSaveToken, revision?: number | null) => void;
}

/** Tracks only character-sort changes, without changing the settings save scheduler. */
export function createSortSaveGuard(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>): SortSaveGuard {
    let version = 0;
    let pending = false;
    let latestSuccess: { version: number; revision: number | null } | null = null;
    let ambiguous = false;
    const active = new Set<SortSaveToken>();

    function beforeUnload(event: Event): void {
        event.preventDefault();
        (event as BeforeUnloadEvent).returnValue = true;
    }

    return {
        changed() {
            version++;
            if (!pending) target.addEventListener('beforeunload', beforeUnload);
            pending = true;
        },
        begin(expectedRevision?: number | null) {
            const save: SortSaveToken = { version, expectedRevision, overlapped: active.size > 0 };
            if (save.overlapped) for (const other of active) other.overlapped = true;
            active.add(save);
            return save;
        },
        finish(save: SortSaveToken, revision?: number | null) {
            active.delete(save);
            // undefined means failure; null is a successful legacy response with no revision.
            if (revision !== undefined) {
                if (revision === null && save.overlapped) ambiguous = true;
                if (!save.overlapped) ambiguous = false;
                if (revision !== null && (!latestSuccess || latestSuccess.revision === null || revision > latestSuccess.revision
                    || (revision === latestSuccess.revision && save.version > latestSuccess.version))) {
                    latestSuccess = { version: save.version, revision };
                } else if (revision === null && !save.overlapped) {
                    latestSuccess = { version: save.version, revision };
                    ambiguous = false;
                }
            }
            // The canonical endpoint uses compare-and-swap. An in-flight request
            // based on an older revision can no longer overwrite this success.
            const blocking = [...active].some(request =>
                latestSuccess?.revision == null || !Number.isSafeInteger(request.expectedRevision)
                || (request.expectedRevision as number) < 0 || (request.expectedRevision as number) >= latestSuccess.revision);
            if (pending && !blocking && !ambiguous && latestSuccess?.version === version) {
                pending = false;
                target.removeEventListener('beforeunload', beforeUnload);
            }
        },
    };
}

let guard: SortSaveGuard | undefined;
function getGuard(): SortSaveGuard {
    return guard ??= createSortSaveGuard(window);
}
export const markCharacterSortChanged = (): void => getGuard().changed();
export const beginSettingsSaveSnapshot = (revision?: number | null): SortSaveToken => getGuard().begin(revision);
export const finishSettingsSaveSnapshot = (save: SortSaveToken, revision?: number | null): void => getGuard().finish(save, revision);
