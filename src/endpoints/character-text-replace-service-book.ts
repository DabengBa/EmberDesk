import { getCharacterBookEntryIds } from '../../app/lib/characters/book-entry-ids.ts';
import { replaceInString } from './character-text-replace-service-matcher.ts';
import { EMBEDDED_BOOK_FIELD_MAP, WORLD_BOOK_FIELD_MAP } from './character-text-replace-service-fields.ts';
import type { convertWorldInfoToCharacterBook } from './character-card-v2.ts';
import type { BookFieldDefinition, EmbeddedBook, JsonObject, Match, Matcher, WorldBook } from './character-text-replace-service-types.ts';
import { toSafeString } from '../object-utils.ts';

type BookEntryContext = {
    entry: JsonObject;
    fieldMap: Readonly<Record<string, BookFieldDefinition>>;
    fieldIds: string[];
    matcher: Matcher;
    excluded: Set<string>;
    pathPrefix: string;
    matches: Match[];
};

function getEntryTitle(entry: JsonObject) {
    return toSafeString(entry?.comment ?? '')
        || (Array.isArray(entry?.key) ? entry.key.join(', ') : '')
        || (Array.isArray(entry?.keys) ? entry.keys.join(', ') : '')
        || '(unnamed)';
}

function replaceBookArrayField(context: BookEntryContext, fieldId: string, fieldName: string, value: unknown[]) {
    let changed = false;
    value.forEach((item, index) => {
        const itemPath = `${context.pathPrefix}.${fieldName}[${index}]`;
        if (context.excluded.has(itemPath)) {
            return;
        }
        const result = replaceInString(item, context.matcher);
        if (!result.occurrences) {
            return;
        }
        value[index] = result.value;
        changed = true;
        context.matches.push({
            field: fieldId,
            label: context.fieldMap[fieldId].label,
            path: itemPath,
            occurrences: result.occurrences,
            samples: result.samples,
        });
    });
    return changed;
}

function transformBookEntryFields(context: BookEntryContext) {
    const { entry, fieldMap, fieldIds, matcher, excluded, pathPrefix, matches } = context;
    let changed = false;
    for (const fieldId of fieldIds) {
        const def = fieldMap[fieldId];
        if (!def) {
            continue;
        }
        for (const fieldName of def.fields) {
            const value = entry?.[fieldName];
            if (def.array && Array.isArray(value)) {
                if (replaceBookArrayField(context, fieldId, fieldName, value)) {
                    changed = true;
                }
                continue;
            }
            const fieldPath = `${pathPrefix}.${fieldName}`;
            if (excluded.has(fieldPath)) {
                continue;
            }
            const result = replaceInString(value, matcher);
            if (!result.occurrences) {
                continue;
            }
            entry[fieldName] = result.value;
            changed = true;
            matches.push({
                field: fieldId,
                label: def.label,
                path: fieldPath,
                occurrences: result.occurrences,
                samples: result.samples,
            });
        }
    }
    return changed;
}

/**
 * Applies the matcher to a standalone World Info book (entries object keyed
 * by uid). Mutates the entries.
 * @returns {{ changed: boolean, matches: object[] }}
 */
export function transformWorldBookEntries(entries: Record<string, JsonObject>, worldFields: string[], matcher: Matcher, excluded = new Set<string>()): { changed: boolean; matches: Match[] } {
    const matches: Match[] = [];
    let changed = false;

    for (const [entryKey, entry] of Object.entries(entries ?? {})) {
        const entryMatchesBefore = matches.length;
        const entryChanged = transformBookEntryFields({
            entry,
            fieldMap: WORLD_BOOK_FIELD_MAP,
            fieldIds: worldFields,
            matcher,
            excluded,
            pathPrefix: `entries[${entryKey}]`,
            matches,
        });
        if (entryChanged) {
            changed = true;
            const title = getEntryTitle(entry);
            for (let index = entryMatchesBefore; index < matches.length; index++) {
                matches[index].entryUid = entryKey;
                matches[index].entryTitle = title;
            }
        }
    }

    return { changed, matches };
}

export function refreshImportedWorldBook(book: WorldBook, matches: Match[], name: string, convert: typeof convertWorldInfoToCharacterBook) {
    const entries = book.originalData?.entries;
    if (!Array.isArray(entries)) return;
    const ids = getCharacterBookEntryIds(entries);
    const byUid = new Map(entries.map((entry, index) => [String(ids[index]), entry]));
    for (const { entryUid, path } of matches) {
        if (entryUid == null) continue;
        const source = byUid.get(entryUid);
        if (!source) {
            const [converted] = convert(name, { [entryUid]: book.entries[entryUid] }).entries;
            if (converted) {
                const newEntry = { ...converted, id: book.entries[entryUid].uid ?? Number(entryUid) };
                entries.push(newEntry);
                byUid.set(entryUid, newEntry);
            }
            continue;
        }
        const fieldPath = path.slice(`entries[${entryUid}].`.length);
        const [field, item] = fieldPath.split('[');
        const sourceField = field === 'key' ? 'keys' : field === 'keysecondary' ? 'secondary_keys' : field;
        const value = book.entries[entryUid][field];
        if (item !== undefined && Array.isArray(value)) {
            const index = Number(item.slice(0, -1));
            const originalKeys = source[sourceField];
            if (Array.isArray(originalKeys) && index < originalKeys.length) {
                originalKeys[index] = value[index];
            } else {
                source[sourceField] = [...value];
            }
        } else {
            source[sourceField] = value;
        }
    }
}

/**
 * Applies the matcher to an embedded `data.character_book` (entries array,
 * `keys`/`secondary_keys` field names). Mutates the book.
 * @returns {{ changed: boolean, matches: object[] }}
 */
export function transformEmbeddedBook(book: EmbeddedBook, worldFields: string[], matcher: Matcher, excluded = new Set<string>()): { changed: boolean; matches: Match[] } {
    const matches: Match[] = [];
    let changed = false;
    const entries = Array.isArray(book?.entries) ? book.entries : [];

    entries.forEach((entry, index) => {
        const entryMatchesBefore = matches.length;
        const entryChanged = transformBookEntryFields({
            entry,
            fieldMap: EMBEDDED_BOOK_FIELD_MAP,
            fieldIds: worldFields,
            matcher,
            excluded,
            pathPrefix: `character_book.entries[${index}]`,
            matches,
        });
        if (entryChanged) {
            changed = true;
            const title = getEntryTitle(entry);
            for (let i = entryMatchesBefore; i < matches.length; i++) {
                matches[i].entryUid = String(index);
                matches[i].entryTitle = title;
            }
        }
    });

    return { changed, matches };
}
