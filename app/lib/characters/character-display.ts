/**
 * Pure character display helpers shared by the classic shell compatibility
 * facade. These are app-owned domain functions, not shell-backed ports.
 */

export const default_user_avatar = 'img/user-default.png';

/**
 * Gets the URL for a thumbnail of a specific type and file.
 */
export function getThumbnailUrl(type: string, file: string, t = false): string {
    return `/thumbnail?type=${type}&file=${encodeURIComponent(file)}${t ? `&t=${Date.now()}` : ''}`;
}

/**
 * Derives the public source link recorded in a character card.
 */
export function getCharacterSource(characters: Array<Record<string, any>>, chId: number | string | undefined): string {
    if (chId === undefined) return '';
    const character = characters[chId as number];

    if (!character) {
        return '';
    }

    const chubId = character?.data?.extensions?.chub?.full_path;

    if (chubId) {
        return `https://chub.ai/characters/${chubId}`;
    }

    const pygmalionId = character?.data?.extensions?.pygmalion_id;

    if (pygmalionId) {
        return `https://pygmalion.chat/${pygmalionId}`;
    }

    const githubRepo = character?.data?.extensions?.github_repo;

    if (githubRepo) {
        return `https://github.com/${githubRepo}`;
    }

    const sourceUrl = character?.data?.extensions?.source_url;

    if (sourceUrl) {
        return sourceUrl;
    }

    const risuId = character?.data?.extensions?.risuai?.source;

    if (Array.isArray(risuId) && risuId.length && typeof risuId[0] === 'string' && risuId[0].startsWith('risurealm:')) {
        const realmId = risuId[0].split(':')[1];
        return `https://realm.risuai.net/character/${realmId}`;
    }

    const perchanceSlug = character?.data?.extensions?.perchance_data?.slug;

    if (perchanceSlug) {
        return `https://perchance.org/ai-character-chat?data=${perchanceSlug}`;
    }

    return '';
}

/**
 * Classic entity representation used by the character list and hotswap.
 */
export function characterToEntity<T>(character: T, id: number | string) {
    return { item: character, id, type: 'character' as const };
}

/**
 * Classic tag-folder entity representation.
 */
export function tagToEntity<T extends { id: string | number }>(tag: T) {
    return { item: structuredClone(tag), id: tag.id, type: 'tag' as const, entities: [] as unknown[] };
}
