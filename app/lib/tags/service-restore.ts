import type { Tag, TagMap } from './core.ts';

export interface RestoreTagsDeps {
    getTags: () => Tag[];
    getMap: () => TagMap;
    getCharacters: () => any[];
    find: (name: string) => Tag | undefined;
    notify: (messageTagsChanged?: boolean) => void;
}

/** Merge a settings backup into the live tag arrays, preserving IDs on name collisions. */
export function restoreTagsWithWarnings(
    { getTags, getMap, getCharacters, find, notify }: RestoreTagsDeps,
    data: any,
    overwrite = false,
): { valid: boolean; warnings: string[] } {
    if (!data || !Array.isArray(data.tags) || !data.tag_map || typeof data.tag_map !== 'object' || Array.isArray(data.tag_map)) {
        return { valid: false, warnings: ['Invalid file format'] };
    }

    const warnings: string[] = [];
    const remapped = new Map<string, string>();
    for (const tag of data.tags) {
        if (!tag?.id || !tag?.name || typeof tag.name !== 'string') {
            warnings.push(`Tag object is invalid: ${JSON.stringify(tag)}.`);
            continue;
        }
        let existing = getTags().find(item => item.id === tag.id);
        if (existing && !overwrite) {
            warnings.push(`Tag '${tag.name}' with id ${tag.id} already exists.`);
            continue;
        }
        const sameId = existing;
        existing = find(tag.name);
        if (existing && !overwrite) {
            warnings.push(`Tag with name '${tag.name}' already exists.`);
            remapped.set(tag.id, existing.id);
            continue;
        }
        for (const collision of new Set([sameId, existing].filter((c): c is Tag => Boolean(c)))) {
            getTags().splice(getTags().indexOf(collision), 1);
            if (collision.id !== tag.id) remapped.set(collision.id, tag.id);
        }
        getTags().push(tag);
    }

    const resolve = (id: string): string => {
        const seen = new Set<string>();
        while (remapped.has(id) && !seen.has(id)) {
            seen.add(id);
            id = remapped.get(id)!;
        }
        return id;
    };
    for (const key of Object.keys(getMap())) {
        const current = getMap()[key];
        if (Array.isArray(current)) getMap()[key] = [...new Set(current.map(resolve))];
    }
    for (const [key, ids] of Object.entries(data.tag_map)) {
        if (!Array.isArray(ids)) {
            warnings.push(`Tag map for key ${key} is invalid: ${JSON.stringify(ids)}.`);
            continue;
        }
        if (!getCharacters().some(character => String(character.avatar) === key)) {
            warnings.push(`Tag map key ${key} does not exist as a character.`);
            continue;
        }
        getMap()[key] = [...new Set([...(getMap()[key] || []), ...(ids as string[])].map(resolve))]
            .filter(id => getTags().some(tag => String(tag.id) === String(id)));
    }
    notify();
    return { valid: true, warnings };
}
