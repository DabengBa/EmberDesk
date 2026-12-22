import { seedrandom } from '../../shared-libs.ts';
import { rollDice, validateDiceFormula } from '../../utils/dice.ts';
import { chat_metadata } from '../../../stores/chat-store.ts';
import { getCharactersOwner } from '../../../stores/characters-store.ts';
import { getCurrentChatId as _selectChatId } from '../../chat/chat-operations.js';
function getCurrentChatId() { const o = getCharactersOwner(); return _selectChatId(o.getCharacters(), o.getCharacterId()); }
import { getStringHash } from '../../utils/primitives.ts';
import { MacroRegistry, MacroCategory, MacroValueType } from '../engine/MacroRegistry.js';

/**
 * Registers the randomized core macros.
 */
export function registerRandomMacros() {
    registerDiceMacros();
    registerChoiceMacros();
    registerDeterministicMacros();
}

function registerDiceMacros() {
    // Dice roll macro: {{roll 1d6}} or {{roll: 1d6}}
    MacroRegistry.registerMacro('roll', {
        category: MacroCategory.RANDOM,
        unnamedArgs: [
            {
                name: 'formula',
                sampleValue: '1d20',
                description: 'Dice roll formula using droll syntax (e.g. 1d20).',
                type: 'string',
            },
        ],
        description: 'Rolls dice using droll syntax (e.g. {{roll 1d20}}).',
        returns: 'Dice roll result.',
        returnType: MacroValueType.INTEGER,
        exampleUsage: [
            '{{roll::1d20}}',
            '{{roll::6}}',
            '{{roll::3d6+4}}',
        ],
        handler: ({ unnamedArgs: [formula], warn }) => {
            if (/^\d+$/.test(formula)) {
                formula = `1d${formula}`;
            }

            const isValid = validateDiceFormula(formula);
            if (!isValid) {
                warn(`Invalid roll formula: ${formula}`);
                return '';
            }

            const result = rollDice(formula);
            if (result === false) return '';
            return String(result.total);
        },
    });
}

function registerChoiceMacros() {
    // Random choice macro: {{random::a::b}} or {{random a,b}}
    MacroRegistry.registerMacro('random', {
        category: MacroCategory.RANDOM,
        list: true,
        description: 'Picks a random item from a list. Will be re-rolled every time macros are resolved.',
        returns: 'Randomly selected item from the list.',
        exampleUsage: ['{{random::blonde::brown::red::black::blue}}'],
        handler: ({ list }) => {
            list = expandLegacyList(list);
            if (list.length === 0) {
                return '';
            }

            const rng = seedrandom('added entropy.', { entropy: true });
            const randomIndex = Math.floor(rng() * list.length);
            return list[randomIndex];
        },
    });

    // Random subset macro: {{sample:3::a::b::c::d}} — picks N distinct items in random order.
    MacroRegistry.registerMacro('sample', {
        category: MacroCategory.RANDOM,
        list: true,
        description: 'Picks N random distinct items from a list and joins them with commas, in random order. Will be re-rolled every time macros are resolved.',
        returns: 'Comma-separated random subset of the list.',
        exampleUsage: ['{{sample:3::A::B::C::D::E::F}}'],
        handler: ({ list }) => {
            list = expandLegacyList(list);

            const count = Number.parseInt(String(list[0] ?? '').trim(), 10);
            const items = list.slice(1);
            if (!Number.isInteger(count) || count <= 0 || items.length === 0) {
                return '';
            }

            const rng = seedrandom('added entropy.', { entropy: true });
            const shuffled = [...items];
            for (let i = shuffled.length - 1; i > 0; i--) {
                const j = Math.floor(rng() * (i + 1));
                [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
            }
            return shuffled.slice(0, count).join(',');
        },
    });
}

function registerDeterministicMacros() {
    // Deterministic choice macro: {{pick::a::b}} or {{pick a,b}}
    MacroRegistry.registerMacro('pick', {
        category: MacroCategory.RANDOM,
        list: true,
        description: 'Picks a random item from a list, but keeps the choice stable for a given chat and macro position.',
        returns: 'Stable randomly selected item from the list.',
        exampleUsage: ['{{pick::blonde::brown::red::black::blue}}'],
        handler: ({ list, globalOffset, env }) => {
            list = expandLegacyList(list);
            if (!list.length) {
                return '';
            }

            // NOTE:
            // When changing the hashing logic, make sure to update unit test functionality
            // in registerTestablePick() to be identical.

            const chatIdHash = getChatIdHash();
            const rawContentHash = env.contentHash;
            const offset = globalOffset;
            const rerollSeed = chat_metadata.pick_reroll_seed || null;

            const combinedSeedString = [chatIdHash, rawContentHash, offset, rerollSeed].filter(it => it !== null).join('-');
            const finalSeed = getStringHash(combinedSeedString);
            const rng = seedrandom(String(finalSeed));
            const randomIndex = Math.floor(rng() * list.length);
            return list[randomIndex];
        },
    });
}

/**
 * Expands a single legacy list argument into its items.
 *
 * @param {string[]} list
 * @returns {string[]}
 */
function expandLegacyList(list) {
    if (list.length !== 1) {
        return list;
    }

    const listString = list[0];
    if (listString.includes('::')) {
        return listString.split('::').map((/** @type {string} */ item) => item.trim());
    }

    return listString
        .replace(/\\,/g, '##\uFFFDCOMMA\uFFFD##')
        .split(',')
        .map((/** @type {string} */ item) => item.trim().replace(/##\uFFFDCOMMA\uFFFD##/g, ','));
}

function getChatIdHash() {
    const metadata = chat_metadata;
    const cachedIdHash = metadata.chat_id_hash;
    if (typeof cachedIdHash === 'number') {
        return cachedIdHash;
    }

    const chatId = metadata.main_chat ?? getCurrentChatId();
    const chatIdHash = getStringHash(chatId);
    metadata.chat_id_hash = chatIdHash;
    return chatIdHash;
}
