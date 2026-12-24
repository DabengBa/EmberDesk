import { getPath, setPath, toSafeString, unsetPath } from '../object-utils.ts';

import { deepMerge, humanizedDateTime, tryParse } from '../util.ts';
import { normalizeTalkativeness } from './character-card-helpers.ts';
import { readWorldInfoFile } from './worldinfo-routes.ts';
import type { UserDirectoryList } from '../user-types.ts';

type Card = Record<string, unknown> & { name: string; world?: string };
type CardForm = Record<string, unknown> & { ch_name: string; json_data?: string; world?: string; extensions?: string };
type WorldEntry = Record<string, unknown>;
// A type-only view of the unvalidated JSON returned by readWorldInfoFile.
type WorldInfo = { originalData?: unknown; entries?: Record<string, WorldEntry> };

/**
 * Convert a character object to Spec V2 format.
 * @param {object} jsonObject Character object
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @param {boolean} hoistDate Will set the chat and create_date fields to the current date if they are missing
 * @returns {object} Character object in Spec V2 format
 */
export function getCharaCardV2(jsonObject: Card, directories: UserDirectoryList, hoistDate = true) {
    if (jsonObject.spec === undefined) {
        jsonObject = convertToV2(jsonObject, directories);

        if (hoistDate && !jsonObject.create_date) {
            jsonObject.create_date = new Date().toISOString();
        }
    } else {
        jsonObject = readFromV2(jsonObject);
    }
    return jsonObject;
}

/**
 * Convert a character object to Spec V2 format.
 * @param {object} char Character object
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns {object} Character object in Spec V2 format
 */
export function convertToV2(char: Card, directories: UserDirectoryList) {
    // Simulate incoming data from frontend form
    const result = charaFormatData({
        json_data: JSON.stringify(char),
        ch_name: char.name,
        description: char.description,
        scenario: char.scenario,
        first_mes: char.first_mes,
        mes_example: char.mes_example,
        creator_notes: char.creatorcomment,
        talkativeness: char.talkativeness,
        fav: char.fav,
        creator: char.creator,
        tags: char.tags,
        world: char.world,
        depth_prompt_prompt: char.depth_prompt_prompt,
        depth_prompt_depth: char.depth_prompt_depth,
        depth_prompt_role: char.depth_prompt_role,
    }, directories);

    result.chat = char.chat ?? `${char.name} - ${humanizedDateTime()}`;
    result.create_date = char.create_date;

    return result;
}

export function readFromV2(char: Card) {
    if (char.data === undefined) {
        console.warn(`Char ${char.name} has Spec v2 data missing`);
        return char;
    }

    // If 'json_data' was already saved, don't let it propagate
    unsetPath(char, 'json_data');

    // The personality field is retired in EmberDesk; imported cards keep working
    // because foreign `personality` payloads are simply dropped below.
    unsetPath(char, 'personality');
    unsetPath(char, 'data.personality');
    for (const path of [
        'mes_example',
        'data.mes_example',
        'data.system_prompt',
        'data.post_history_instructions',
        'data.extensions.depth_prompt',
    ]) {
        unsetPath(char, path);
    }

    const fieldMappings = {
        name: 'name',
        description: 'description',
        scenario: 'scenario',
        first_mes: 'first_mes',
        mes_example: 'mes_example',
        talkativeness: 'extensions.talkativeness',
        fav: 'extensions.fav',
        tags: 'tags',
    };

    for (const [charField, v2Path] of Object.entries(fieldMappings)) {
        //console.info(`Migrating field: ${charField} from ${v2Path}`);
        const v2Value = getPath(char.data, v2Path);
        let normalizedValue = v2Value;
        if (v2Value === undefined) {
            let defaultValue: number | boolean | undefined = undefined;

            // Backfill default values for missing ST extension fields
            if (v2Path === 'extensions.talkativeness') {
                defaultValue = normalizeTalkativeness(char[charField]);
            }

            if (v2Path === 'extensions.fav') {
                defaultValue = false;
            }

            if (defaultValue !== undefined) {
                //console.info(`Spec v2 extension data missing for field: ${charField}, using default value: ${defaultValue}`);
                normalizedValue = defaultValue;
            } else {
                console.warn(`Char ${char.name} has Spec v2 data missing for unknown field: ${charField}`);
                continue;
            }
        }

        if (v2Path === 'extensions.talkativeness') {
            normalizedValue = normalizeTalkativeness(normalizedValue);
        }

        if (char[charField] !== undefined && toSafeString(char[charField]) !== toSafeString(normalizedValue)) {
            console.warn(`Char ${char.name} has Spec v2 data mismatch with Spec v1 for field: ${charField}`, char[charField], v2Value);
        }
        char[charField] = normalizedValue;
    }

    char.chat = char.chat ?? `${char.name} - ${humanizedDateTime()}`;

    return char;
}

/**
 * Format character data to Spec V2 format.
 * @param {object} data Character data
 * @param {import('../user-types.ts').UserDirectoryList} directories User directories
 * @returns
 */
export function charaFormatData(data: CardForm, directories: UserDirectoryList) {
    // This is supposed to save all the foreign keys that ST doesn't care about
    const char = tryParse(data.json_data) || {};

    // Prevent erroneous 'json_data' recursive saving
    unsetPath(char, 'json_data');

    // The personality field is retired; drop any foreign payload that piggybacks
    // on imported json_data instead of re-homing it onto the character.
    unsetPath(char, 'personality');
    unsetPath(char, 'data.personality');

    // Checks if data.alternate_greetings is an array, a string, or neither, and acts accordingly. (expected to be an array of strings)
    const getAlternateGreetings = (data: CardForm) => {
        if (Array.isArray(data.alternate_greetings)) return data.alternate_greetings;
        if (typeof data.alternate_greetings === 'string') return [data.alternate_greetings];
        return [];
    };

    // Spec V1 fields
    setPath(char, 'name', data.ch_name);
    setPath(char, 'description', data.description || '');
    setPath(char, 'scenario', data.scenario || '');
    setPath(char, 'first_mes', data.first_mes || '');


    // Old ST extension fields (for backward compatibility, will be deprecated)
    const talkativeness = normalizeTalkativeness(data.talkativeness);
    setPath(char, 'creatorcomment', data.creator_notes || '');
    setPath(char, 'avatar', 'none');
    setPath(char, 'chat', data.ch_name + ' - ' + humanizedDateTime());
    setPath(char, 'talkativeness', talkativeness);
    setPath(char, 'fav', data.fav == 'true');
    setPath(char, 'tags', typeof data.tags == 'string' ? (data.tags.split(',').map(x => x.trim()).filter(x => x)) : data.tags || []);

    // Spec V2 fields
    setPath(char, 'spec', 'chara_card_v2');
    setPath(char, 'spec_version', '2.0');
    setPath(char, 'data.name', data.ch_name);
    setPath(char, 'data.description', data.description || '');
    setPath(char, 'data.scenario', data.scenario || '');
    setPath(char, 'data.first_mes', data.first_mes || '');


    // New V2 fields
    setPath(char, 'data.creator_notes', data.creator_notes || '');

    setPath(char, 'data.tags', typeof data.tags == 'string' ? (data.tags.split(',').map(x => x.trim()).filter(x => x)) : data.tags || []);
    setPath(char, 'data.creator', data.creator || '');
    setPath(char, 'data.character_version', data.character_version || '');
    setPath(char, 'data.alternate_greetings', getAlternateGreetings(data));

    // ST extension fields to V2 object
    setPath(char, 'data.extensions.talkativeness', talkativeness);
    setPath(char, 'data.extensions.fav', data.fav == 'true');
    setPath(char, 'data.extensions.world', data.world || '');


    if (data.world) {
        try {
            const file = readWorldInfoFile(directories, data.world, false) as WorldInfo | null;

            // File was imported - save it to the character book
            if (file && file.originalData) {
                setPath(char, 'data.character_book', file.originalData);
            }

            // File was not imported - convert the world info to the character book
            if (file && file.entries) {
                setPath(char, 'data.character_book', convertWorldInfoToCharacterBook(data.world, file.entries));
            }
        } catch (error) {
            console.warn(`Failed to read world info file: ${data.world}. Character book will not be available.`, error);
        }
    }

    if (data.extensions) {
        try {
            const extensions = JSON.parse(data.extensions);
            // Deep merge the extensions object
            setPath(char, 'data.extensions', deepMerge(char.data.extensions, extensions));
        } catch (error) {
            console.warn(`Failed to parse extensions JSON: ${data.extensions}`, error);
        }
    }

    return char;
}

/**
 * @param {string} name Name of World Info file
 * @param {object} entries Entries object
 */
export function convertWorldInfoToCharacterBook(name: string, entries: Record<string, WorldEntry>) {
    /** @type {{ entries: object[]; name: string; extensions: object }} */
    const result: { entries: object[]; name: string; extensions: object } = { entries: [], name, extensions: {} };

    for (const index in entries) {
        const entry = entries[index];

        const originalEntry = {
            id: entry.uid,
            keys: entry.key,
            secondary_keys: entry.keysecondary,
            comment: entry.comment,
            content: entry.content,
            constant: entry.constant,
            selective: entry.selective,
            insertion_order: entry.order,
            enabled: !entry.disable,
            position: entry.position == 0 ? 'before_char' : 'after_char',
            use_regex: true, // ST keys are always regex
            extensions: {
                // Unchecked persisted JSON: retain JavaScript's existing spread behavior.
                ...(entry.extensions as object),
                position: entry.position,
                exclude_recursion: entry.excludeRecursion,
                display_index: entry.displayIndex,
                probability: entry.probability ?? null,
                useProbability: entry.useProbability ?? false,
                depth: entry.depth ?? 4,
                selectiveLogic: entry.selectiveLogic ?? 0,
                outlet_name: entry.outletName ?? '',
                group: entry.group ?? '',
                group_override: entry.groupOverride ?? false,
                group_weight: entry.groupWeight ?? null,
                prevent_recursion: entry.preventRecursion ?? false,
                delay_until_recursion: entry.delayUntilRecursion ?? false,
                scan_depth: entry.scanDepth ?? null,
                match_whole_words: entry.matchWholeWords ?? null,
                use_group_scoring: entry.useGroupScoring ?? false,
                case_sensitive: entry.caseSensitive ?? null,
                automation_id: entry.automationId ?? '',
                role: entry.role ?? 0,
                vectorized: entry.vectorized ?? false,
                sticky: entry.sticky ?? null,
                cooldown: entry.cooldown ?? null,
                delay: entry.delay ?? null,
                match_character_description: entry.matchCharacterDescription ?? false,
                match_character_depth_prompt: entry.matchCharacterDepthPrompt ?? false,
                match_scenario: entry.matchScenario ?? false,
                match_creator_notes: entry.matchCreatorNotes ?? false,
                triggers: entry.triggers ?? [],
                ignore_budget: entry.ignoreBudget ?? false,
            },
        };

        result.entries.push(originalEntry);
    }

    return result;
}
