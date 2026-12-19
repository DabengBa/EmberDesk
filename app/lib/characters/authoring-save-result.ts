/**
 * Resolve create vs edit endpoint for a character authoring save.
 */
export function getCharacterAuthoringWriteUrl(mode: 'create' | 'edit', cropQuery?: string): string {
    const base = mode === 'edit' ? '/api/characters/edit' : '/api/characters/create';
    if (!cropQuery) {
        return base;
    }
    return `${base}?crop=${encodeURIComponent(cropQuery)}`;
}

export interface CharacterAuthoringSaveResultInput {
    generation?: number;
    activeGeneration?: number;
    cancelled?: boolean;
    deleted?: boolean;
    ok?: boolean;
}

/**
 * Decide whether a save response should update the active authoring draft.
 * Late responses after a newer generation, cancel, or deleted entity must be ignored.
 */
export function shouldApplyCharacterAuthoringSaveResult(input: CharacterAuthoringSaveResultInput = {}): boolean {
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
