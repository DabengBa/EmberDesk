/**
 * Resolve create vs edit endpoint for a character authoring save.
 * @param {'create'|'edit'} mode
 * @param {string} [cropQuery]
 */
export function getCharacterAuthoringWriteUrl(mode, cropQuery) {
    const base = mode === 'edit' ? '/api/characters/edit' : '/api/characters/create';
    if (!cropQuery) {
        return base;
    }
    return `${base}?crop=${encodeURIComponent(cropQuery)}`;
}

/**
 * Decide whether a save response should update the active authoring draft.
 * Late responses after a newer generation, cancel, or deleted entity must be ignored.
 * @param {{ generation: number, activeGeneration: number, cancelled?: boolean, deleted?: boolean, ok?: boolean }} input
 */
export function shouldApplyCharacterAuthoringSaveResult(input = {}) {
    if (input.cancelled || input.deleted) {
        return false;
    }
    if (input.ok === false) {
        return false;
    }
    if (!Number.isFinite(input.generation) || !Number.isFinite(input.activeGeneration)) {
        return false;
    }
    return input.generation === input.activeGeneration;
}
