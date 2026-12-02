import type { CharacterRecord } from '../../stores/characters-store';

/**
 * Normalizes a character selection value into the canonical stringified index
 * (or undefined). Moved verbatim from the classic composition root so both
 * classic and app-side callers share one normalization.
 */
export function normalizeCharacterId(
    value: number | bigint | string | Record<string, unknown> | undefined,
    characters: CharacterRecord[],
): string | undefined {
    switch (typeof value) {
        case 'bigint':
        case 'number':
            return String(value);
        case 'string':
            return !isNaN(parseInt(value)) ? value : undefined;
        case 'object':
            return characters.indexOf(value as CharacterRecord) !== -1
                ? String(characters.indexOf(value as CharacterRecord))
                : undefined;
        case 'undefined':
            return undefined;
        default:
            console.error('Invalid character ID type:', value);
            return undefined;
    }
}
