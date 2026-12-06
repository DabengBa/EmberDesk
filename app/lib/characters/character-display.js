/**
 * Pure character display helpers shared by the classic shell compatibility
 * facade. These are app-owned domain functions, not shell-backed ports.
 */

export const default_user_avatar = 'img/user-default.png';

/**
 * Gets the URL for a thumbnail of a specific type and file.
 * @param {string} type The type of the thumbnail to get
 * @param {string} file The file name or path for which to get the thumbnail URL
 * @param {boolean} [t=false] Whether to add a cache-busting timestamp to the URL
 * @returns {string} The URL for the thumbnail
 */
export function getThumbnailUrl(type, file, t = false) {
    return `/thumbnail?type=${type}&file=${encodeURIComponent(file)}${t ? `&t=${Date.now()}` : ''}`;
}

/**
 * Derives the public source link recorded in a character card.
 * @param {Array<unknown>} characters Live character list
 * @param {number|string|undefined} chId Character index
 * @returns {string} Source URL, or an empty string when unavailable
 */
export function getCharacterSource(characters, chId) {
    const character = characters[chId];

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
 * @param {unknown} character Character record
 * @param {number|string} id Entity id
 */
export function characterToEntity(character, id) {
    return { item: character, id, type: 'character' };
}

/**
 * Classic tag-folder entity representation.
 * @param {{id: string|number}} tag Tag record
 */
export function tagToEntity(tag) {
    return { item: structuredClone(tag), id: tag.id, type: 'tag', entities: [] };
}
