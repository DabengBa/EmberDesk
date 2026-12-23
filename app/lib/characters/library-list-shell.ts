/**
 * Creates the mutable shell state shared by character list controllers.
 * @returns {object} Mutable character list state fields.
 */
export function createCharacterListShell() {
    return {
        saveCharactersPage: 0,
        isCharacterDeleteReconcileInProgress: false,
        characterDeleteReconcileGeneration: 0,
        currentCharacterListPageEntities: [],
        currentCharacterListEntitySnapshot: null,
    };
}
