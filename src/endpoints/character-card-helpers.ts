import { getPath, isPlainObject, setPath, unsetPath } from '../object-utils.ts';

/**
 * The marker value used by merge-attributes payloads to remove a key from the character card.
 * @type {string}
 */
export const UNSET_SENTINEL = '__@@UNSET@@__';

// Calculate the total string length of the data object
export const calculateDataSize = (data: unknown) => {
    return typeof data === 'object' ? Object.values(data as object).reduce<number>((acc, val) => acc + String(val).length, 0) : 0;
};

/**
 * Normalize the legacy talkativeness card field without turning an explicit zero into the default.
 * @param {unknown} value
 * @returns {number}
 */
export function normalizeTalkativeness(value: unknown) {
    if (value === null || value === undefined || value === '') {
        return 0.5;
    }

    const normalized = typeof value === 'number'
        ? value
        : typeof value === 'string' && value.trim() !== ''
            ? Number(value)
            : Number.NaN;
    return Number.isFinite(normalized) ? normalized : 0.5;
}

/**
 * Only get fields that are used to display the character list.
 * @param {object} character Character object
 * @returns {{shallow: true, [key: string]: any}} Shallow character
 */
export const toShallow = (character: Record<string, unknown>) => {
    const talkativeness = normalizeTalkativeness(getPath(character, 'talkativeness', getPath(character, 'data.extensions.talkativeness')));

    return {
        shallow: true,
        name: character.name,
        avatar: character.avatar,
        chat: character.chat,
        fav: character.fav,
        date_added: character.date_added,
        create_date: character.create_date,
        date_last_chat: character.date_last_chat,
        chat_size: character.chat_size,
        data_size: character.data_size,
        tags: character.tags,
        description: getPath(character, 'description', getPath(character, 'data.description', '')),
        scenario: getPath(character, 'scenario', getPath(character, 'data.scenario', '')),
        first_mes: getPath(character, 'first_mes', getPath(character, 'data.first_mes', '')),
        mes_example: getPath(character, 'mes_example', getPath(character, 'data.mes_example', '')),
        creatorcomment: getPath(character, 'creatorcomment', getPath(character, 'data.creator_notes', '')),
        talkativeness,
        data: {
            name: getPath(character, 'data.name', ''),
            character_version: getPath(character, 'data.character_version', ''),
            creator: getPath(character, 'data.creator', ''),
            creator_notes: getPath(character, 'data.creator_notes', ''),
            description: getPath(character, 'data.description', ''),
            mes_example: getPath(character, 'data.mes_example', ''),
            scenario: getPath(character, 'data.scenario', ''),
            first_mes: getPath(character, 'data.first_mes', ''),
            alternate_greetings: getPath(character, 'data.alternate_greetings', []),
            tags: getPath(character, 'data.tags', []),
            extensions: {
                fav: getPath(character, 'data.extensions.fav', false),
                world: getPath(character, 'data.extensions.world', ''),
                talkativeness,
            },
        },
    };
};

/**
 * Removes fields that are not meant to be shared.
 */
export function unsetPrivateFields(char: object) {
    setPath(char, 'fav', false);
    setPath(char, 'data.extensions.fav', false);
    unsetPath(char, 'data.extensions.risuai.additionalAssets');
    unsetPath(char, 'data.extensions.risuai.emotions');
    unsetPath(char, 'chat');
}

/**
 * Recursively walks `source` and removes any key from `target` whose
 * corresponding value in `source` equals the {@link UNSET_SENTINEL}.
 * Called after {@link deepMerge} so that the sentinel gets replaced by
 * an actual key deletion.
 * @param {object} target The merged character object to clean up
 * @param {object} source The original update payload (pre-merge clone)
 */
export function processUnsetSentinels(target: object, source: object) {
    for (const key of Object.keys(source)) {
        if ((source as Record<string, unknown>)[key] === UNSET_SENTINEL) {
            unsetPath(target, [key]);
        } else if (isPlainObject((source as Record<string, unknown>)[key]) && isPlainObject((target as Record<string, unknown>)[key])) {
            processUnsetSentinels((target as Record<string, object>)[key], (source as Record<string, object>)[key]);
        }
    }
}
