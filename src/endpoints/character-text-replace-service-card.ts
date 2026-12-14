import { replaceInString } from './character-text-replace-service-matcher.ts';
import { dedupeStrings, getAtPath, setAtPath } from './character-text-replace-service-paths.ts';
import { CARD_FIELD_DEFS } from './character-text-replace-service-fields.ts';
import type { FieldDefinition, JsonObject, Match, Matcher } from './character-text-replace-service-types.ts';

function replaceCardArrayField(
    cardPayload: JsonObject,
    field: string,
    def: FieldDefinition,
    primaryFieldPath: string,
    matcher: Matcher,
    excluded: Set<string>,
    matches: Match[],
) {
    const primary = getAtPath(cardPayload, def.paths[0]);
    if (!Array.isArray(primary)) {
        return false;
    }
    let changed = false;
    primary.forEach((item, index) => {
        const itemPath = `${primaryFieldPath}[${index}]`;
        if (excluded.has(itemPath)) {
            return;
        }
        const result = replaceInString(item, matcher);
        if (!result.occurrences) {
            return;
        }
        for (const path of def.paths) {
            const mirror = getAtPath(cardPayload, path);
            if (Array.isArray(mirror) && index < mirror.length) {
                const mirrorResult = replaceInString(mirror[index], matcher);
                if (mirrorResult.occurrences) {
                    mirror[index] = mirrorResult.value;
                }
            }
        }
        changed = true;
        matches.push({
            field,
            label: def.label,
            path: itemPath,
            occurrences: result.occurrences,
            samples: result.samples,
        });
    });
    if (def.dedupe) {
        for (const path of def.paths) {
            const mirror = getAtPath(cardPayload, path);
            if (!Array.isArray(mirror)) {
                continue;
            }
            const deduped = dedupeStrings(mirror);
            if (deduped.length !== mirror.length) {
                mirror.length = 0;
                mirror.push(...deduped);
                changed = true;
            }
        }
    }
    return changed;
}

function replaceCardScalarField(
    cardPayload: JsonObject,
    field: string,
    def: FieldDefinition,
    primaryFieldPath: string,
    matcher: Matcher,
    excluded: Set<string>,
    matches: Match[],
) {
    if (excluded.has(primaryFieldPath)) {
        return false;
    }
    let occurrences = 0;
    let samples: Match['samples'] = [];
    let fieldChanged = false;
    for (const path of def.paths) {
        const result = replaceInString(getAtPath(cardPayload, path), matcher);
        if (!result.occurrences) {
            continue;
        }
        if (setAtPath(cardPayload, path, result.value)) {
            fieldChanged = true;
        }
        // Report the canonical data.* numbers; fall back to the mirror's
        // if the card somehow only carries the V1 field.
        if (!occurrences) {
            occurrences = result.occurrences;
            samples = result.samples;
        }
    }
    if (!fieldChanged) {
        return false;
    }
    matches.push({
        field,
        label: def.label,
        path: primaryFieldPath,
        occurrences,
        samples,
    });
    return true;
}

/**
 * Applies the matcher to the selected card fields, syncing the V1 top-level
 * mirrors with their `data.*` counterparts. Mutates the payload.
 * @returns {{ changed: boolean, matches: object[] }}
 */
export function transformCharacterCard(cardPayload: JsonObject, cardFields: string[], matcher: Matcher, excluded = new Set<string>()): { changed: boolean; matches: Match[] } {
    const matches: Match[] = [];
    let changed = false;

    // Exclusion and match reporting happen per logical field (the primary
    // `data.*` path). All existing V1/V2 mirrors of that field are written
    // together so the card never ends up half-replaced.
    for (const field of cardFields) {
        const def = CARD_FIELD_DEFS[field];
        if (!def) {
            continue;
        }
        const primaryFieldPath = def.paths[0].join('.');
        const fieldChanged = def.array
            ? replaceCardArrayField(cardPayload, field, def, primaryFieldPath, matcher, excluded, matches)
            : replaceCardScalarField(cardPayload, field, def, primaryFieldPath, matcher, excluded, matches);
        if (fieldChanged) {
            changed = true;
        }
    }

    return { changed, matches };
}
