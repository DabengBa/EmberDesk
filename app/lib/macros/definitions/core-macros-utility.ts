import { MacroRegistry, MacroCategory, MacroValueType } from '../engine/MacroRegistry.ts';
import { extension_prompts } from '../../generation/facade.ts';
import { inject_ids } from '../../constants.ts';

/**
 * Registers the whitespace macros that repeat a character a given number of times.
 */
export function registerWhitespaceMacros() {
    registerRepeatMacro('space', ' ', {
        argDescription: 'Number of spaces to insert.',
        description: 'Returns one or more spaces. One space by default, more if the count argument is specified.',
        returns: 'One or more spaces.',
        exampleUsage: ['{{space}}', '{{space::4}}'],
    });

    registerRepeatMacro('newline', '\n', {
        argDescription: 'Number of newlines to insert.',
        description: 'Inserts one or more newlines. One newline by default, more if the count argument is specified.',
        returns: 'One or more \\n.',
        exampleUsage: ['{{newline}}', '{{newline::2}}'],
    });

    // {{noop}} -> ''
    MacroRegistry.registerMacro('noop', {
        category: MacroCategory.UTILITY,
        description: 'Does nothing and produces an empty string.',
        returns: '',
        handler: () => '',
    });

    // {{trim}} -> macro will currently replace itself with itself. Trimming is handled in post-processing.
    // Scoped: {{trim}}content{{/trim}} -> trims whitespace from content (handled by engine auto-trim)
    MacroRegistry.registerMacro('trim', {
        category: MacroCategory.UTILITY,
        description: 'Trims whitespace. Non-scoped: trims newlines around the macro (post-processing). Scoped: returns the content (auto-trimmed by the engine).',
        unnamedArgs: [
            {
                name: 'content',
                description: 'Content to trim (when used as scoped macro)',
                optional: true,
            },
        ],
        returns: '',
        handler: ({ unnamedArgs: [content], isScoped }: any) => {
            if (isScoped) return content ?? '';
            return '{{trim}}';
        },
    });
}

/**
 * @param {string} name
 * @param {string} character
 * @param {{ argDescription: string, description: string, returns: string, exampleUsage: string[] }} definition
 */
function registerRepeatMacro(name: any, character: any, definition: any) {
    MacroRegistry.registerMacro(name, {
        category: MacroCategory.UTILITY,
        unnamedArgs: [
            {
                name: 'count',
                optional: true,
                defaultValue: '1',
                type: MacroValueType.INTEGER,
                description: definition.argDescription,
            },
        ],
        description: definition.description,
        returns: definition.returns,
        exampleUsage: definition.exampleUsage,
        handler: ({ unnamedArgs: [count] }: any) => character.repeat(Number(count ?? 1)),
    });
}

/**
 * Registers the string utility macros.
 */
export function registerTextUtilityMacros() {
    MacroRegistry.registerMacro('reverse', {
        category: MacroCategory.UTILITY,
        unnamedArgs: [
            {
                name: 'value',
                type: MacroValueType.STRING,
                description: 'The string to reverse.',
            },
        ],
        description: 'Reverses the characters of the argument provided.',
        returns: 'Reversed string.',
        exampleUsage: ['{{reverse::I am Lana}}'],
        handler: ({ unnamedArgs: [value] }: any) => Array.from(value).reverse().join(''),
    });

    MacroRegistry.registerMacro('//', {
        aliases: [{ alias: 'comment', visible: false }],
        category: MacroCategory.UTILITY,
        unnamedArgs: [
            {
                name: 'comment',
                type: MacroValueType.STRING,
                description: 'Any kind of text as comment. If you want multiline comments, consider using a scoped macro like {{//}}First\nSecond{{///}}.',
            },
        ],
        list: true,
        strictArgs: false,
        description: 'Comment macro that produces an empty string. Can be used for writing into prompt definitions, without being passed to the context.',
        returns: '',
        displayOverride: '{{// ...}}',
        exampleUsage: ['{{// This is a comment}}'],
        handler: () => '',
    });
}

/**
 * Registers the retired compatibility macros that still resolve to empty values.
 */
export function registerLegacyCompatMacros() {
    // Banned words macro: {{banned "word"}}
    MacroRegistry.registerMacro('banned', {
        category: MacroCategory.UTILITY,
        unnamedArgs: singleStringArg('word', 'word', 'Word to ban for Text Completion backend.'),
        description: 'Bans a word. (Strips quotes surrounding the banned word, if present)',
        returns: '',
        exampleUsage: ['{{banned::delve}}'],
        handler: ({ unnamedArgs: [_bannedWord] }: any) => {
            _bannedWord = _bannedWord.replace(/^"|"$/g, '');
            return '';
        },
    });

    // Outlet macro: {{outlet::key}}
    MacroRegistry.registerMacro('outlet', {
        category: MacroCategory.UTILITY,
        unnamedArgs: singleStringArg('key', 'my-outlet-key', 'Outlet key.'),
        description: 'Retired compatibility macro: world info outlets are gone, so this always resolves to an empty string.',
        returns: 'Empty string.',
        exampleUsage: ['{{outlet::character-achievements}}'],
        handler: ({ unnamedArgs: [outlet], env }: any) => {
            if (!outlet) return '';
            const value = (env?.extra?.promptMap ?? extension_prompts)[inject_ids.CUSTOM_WI_OUTLET(outlet)]?.value;
            return value || '';
        },
    });
}

/**
 * @param {string} name
 * @param {string} sampleValue
 * @param {string} description
 */
function singleStringArg(name: any, sampleValue: any, description: any) {
    return [{ name, sampleValue, description, type: 'string' }];
}
