import toastr from '/react/login/workspace/notifications.js';
import { validateStoryString } from './power-user-story-validation.js';
import { stripRetiredPowerUserKeys } from './power-user-retired-settings.js';
import { performFuzzySearch, fuzzySearchWorldInfo } from './power-user-fuzzy.js';
export { performFuzzySearch, fuzzySearchWorldInfo };
import { DOMPurify, Handlebars, lodash } from '/react/login/workspace/foundation.js';
import { markCharacterSortChanged } from '/react/login/workspace/foundation.js';


import { chat } from '/react/login/workspace/chat-state.js';
import { getFirstDisplayedMessageId } from '/react/login/workspace/chat-ops.js';
import { ANIMATION_DURATION_DEFAULT, setAnimationDuration } from '/react/login/workspace/motion.js';
import { requestSettingsSave } from '/react/login/workspace/settings.js';
import { extension_prompt_types, reloadMarkdownProcessor, substituteParams as substituteWorkspaceParams } from '/react/login/workspace/generation-runtime.js';
import { scrollChatToBottom, messageFormatting } from '/react/login/workspace/generation-runtime.js';
import { entitiesFilter, FILTER_TYPES } from '/react/login/workspace/characters.js';
import { requireCharacterTagsShellContext } from '/react/login/workspace/characters.js';
import { favsToHotswap } from './RossAscends-mods.js';

import { tag_sort_mode } from '/react/login/workspace/characters.js';

import { debounce, shuffle, sortMoments, timestampToMoment } from './utils.js';
import { fixToastrForDialogs } from './popup.js';
import { DEFAULT_FRONTEND_FRAME_SETTINGS, normalizeFrontendFramesSettings } from './frontend-frame.js';

const substituteParams = (...args) => substituteWorkspaceParams(...args);


const printCharactersDebounced = (...args) => requireCharacterTagsShellContext().printCharactersDebounced(...args);

export const toastPositionClasses = [
    'toast-top-left',
    'toast-top-center',
    'toast-top-right',
    'toast-bottom-left',
    'toast-bottom-center',
    'toast-bottom-right',
];

// power_user.context / power_user.instruct are retired data fields. The prompt
// assembly and macro surfaces use these frozen shipped defaults instead. The
// story string keeps the seeded template so world-info before/after injections
// and the description/scenario fields keep resolving.
export const DEFAULT_CONTEXT = Object.freeze({
    story_string: '{{#if system}}{{system}}\n{{/if}}{{#if wiBefore}}{{wiBefore}}\n{{/if}}{{#if description}}{{description}}\n{{/if}}{{#if scenario}}Scenario: {{scenario}}\n{{/if}}{{#if wiAfter}}{{wiAfter}}\n{{/if}}',
    chat_start: '***',
    example_separator: '***',
    story_string_position: 0,
});
export const INERT_INSTRUCT = Object.freeze({ enabled: false });
const defaultToastPosition = 'toast-top-center';


export const power_user = {
    frontend_frames: { ...DEFAULT_FRONTEND_FRAME_SETTINGS },

    sort_field: 'name',
    sort_order: 'asc',
    sort_rule: null,

    tag_sort_mode: tag_sort_mode.MANUAL,


    servers: [],
    show_tag_filters: false,
    auto_connect: true,
};


const setHotswapsDebounced = debounce(favsToHotswap);


/**
 * Replaces consecutive newlines with a single newline.
 * @param {string} x String to be processed.
 * @returns {string} Processed string.
 * @example
 * collapseNewlines("\n\n\n"); // "\n"
 */
export function collapseNewlines(x) {
    return x.replaceAll(/\n+/g, '\n');
}

// The interface-density toggles are retired; the body classes are fixed to the
// shipped defaults (timestamps on, token count off, compact input, no blur,
// no shadows). Reduced motion still follows the OS preference.
function switchReducedMotion() {
    const osReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setAnimationDuration(osReduced ? 0 : ANIMATION_DURATION_DEFAULT);
    document.body.classList.toggle('reduced-motion', osReduced);
}

function switchFixedInterfaceClasses() {
    document.body.classList.remove('no-timestamps');
    document.getElementById('send_form')?.classList.add('compact');
    document.body.classList.add('no-blur', 'noShadows');
    scrollChatToBottom();
}

function applyChatDisplay() {
    document.body.classList.remove('bubblechat', 'documentstyle');
    document.body.removeAttribute('data-bubblechat');
}

function applyToastrPosition() {
    toastr.options.positionClass = defaultToastPosition;
    fixToastrForDialogs();
}

function applyFontScale() {
    document.documentElement.style.setProperty('--fontScale', '1');
}

// The Debug Menu surface is retired; keep the registration hook as a no-op
// so call sites and the st-context compat bridge keep resolving.
export const registerDebugFunction = lodash.noop;

export function applyPowerUserSettings() {
    applyFontScale();
    applyChatDisplay();
    switchReducedMotion();
    switchFixedInterfaceClasses();
}

export function applyStylePins() {
    try {
        const existingPins = document.querySelector('#chat > .style-pins');
        if (existingPins) {
            existingPins.remove();
        }

        const firstDisplayed = getFirstDisplayedMessageId();
        if (firstDisplayed === 0 || !isFinite(firstDisplayed)) {
            return;
        }

        const chatElement = document.getElementById('chat');
        if (!chatElement) {
            return;
        }

        const firstMessage = chat[0];
        if (!firstMessage) {
            return;
        }

        const formattedMessage = messageFormatting(firstMessage.mes, firstMessage.name, firstMessage.is_system, firstMessage.is_user, 0, {}, false);
        const fragment = DOMPurify.sanitize(formattedMessage, { ADD_TAGS: ['style'], RETURN_DOM_FRAGMENT: true });
        const styleTags = fragment.querySelectorAll('style');
        if (styleTags.length === 0) {
            return;
        }

        const pinsElement = document.createElement('div');
        pinsElement.classList.add('style-pins');
        pinsElement.append(...Array.from(styleTags));
        chatElement.prepend(pinsElement);
    } catch (error) {
        console.error('Error applying style pins:', error);
    }
}

//MARK: loadPowerUser
export async function loadPowerUserSettings(settings) {
    // Load from the settings payload
    if (settings.power_user !== undefined) {
        if (Object.hasOwn(settings.power_user, 'auto_sort_tags') && !Object.hasOwn(settings.power_user, 'tag_sort_mode')) {
            settings.power_user.tag_sort_mode = settings.power_user.auto_sort_tags ? tag_sort_mode.ALPHABETICAL : tag_sort_mode.MANUAL;
            delete settings.power_user.auto_sort_tags;
        }
        stripRetiredPowerUserKeys(settings.power_user);
        Object.assign(power_user, settings.power_user);
    }

    // settings.power_user is shallow-merged, so rebuild nested objects against defaults
    power_user.frontend_frames = normalizeFrontendFramesSettings(power_user.frontend_frames);

    // Clean up old/legacy settings
    if (power_user.import_card_tags !== undefined) {
        delete power_user.import_card_tags;
    }


    // Persona system was retired; drop legacy per-persona settings.
    for (const key of ['personas', 'default_persona', 'persona_descriptions', 'persona_description',
        'persona_description_position', 'persona_description_role', 'persona_description_depth',
        'persona_description_lorebook', 'persona_show_notifications', 'persona_sort_order',
        'persona_allow_multi_connections', 'persona_auto_lock']) {
        delete power_user[key];
    }

    // Global system prompt and configurable reasoning template were retired;
    // runtime uses fixed reasoning markers and card/Prompt Manager prompts.
    delete power_user.sysprompt;
    delete power_user.reasoning;

    // Retired controls/data fields are fixed at runtime: tokenizer always
    // best-match, padding 64, name2/trim always on, no bias/stop-string fields,
    // story string/context/instruct templates frozen at shipped defaults, and
    // custom CSS / truncation window are fixed constants.
    for (const key of ['tokenizer', 'token_padding', 'always_force_name2',
        'user_prompt_bias', 'smooth_streaming', 'trim_spaces',
        'custom_stopping_strings', 'stscript', 'instruct', 'context',
        'chat_truncation', 'custom_css', 'pin_examples', 'strip_examples',
        'movingUI', 'movingUIState', 'movingUIPreset', 'max_context_unlocked',
        'ui_mode', 'charListGrid']) {
        delete power_user[key];
    }


    switchReducedMotion();
    reloadMarkdownProcessor();
    applyToastrPosition();
}

export function loadMovingUIState() {
    // movingUI is retired; kept as a no-op for extensions importing it.
}


/**
 * Renders a story string template with the given parameters.
 * @param {object} params Template parameters.
 * @param {object} [options] Additional options.
 * @param {string} [options.customStoryString] Custom story string template.
 * @param {Object<string, *>} [options.customContextSettings] Custom context settings.
 * @returns {string} The rendered story string.
 */
export function renderStoryString(params, { customStoryString = null, customContextSettings = null, promptMap = undefined } = {}) {
    try {
        const contextSettings = structuredClone({ ...DEFAULT_CONTEXT, ...customContextSettings });
        const storyString = customStoryString ?? contextSettings.story_string;
        const extensionPromptTypes = extension_prompt_types;
        const storyStringPosition = contextSettings.story_string_position ?? extensionPromptTypes.IN_PROMPT;

        // Validate and log possible warnings/errors
        validateStoryString(storyString, params);

        // compile the story string template into a function, with no HTML escaping
        const compiledTemplate = Handlebars.compile(storyString, { noEscape: true });

        // render the story string template with the given params
        let output = compiledTemplate(params);

        // substitute {{macro}} params that are not defined in the story string
        output = substituteParams(output, { name1Override: params.user, name2Override: params.char, promptMap });

        // remove leading newlines
        output = output.replace(/^\n+/, '');

        // add a newline to the end of the story string if it doesn't have one
        if (output.length > 0 && !output.endsWith('\n') && storyStringPosition !== extensionPromptTypes.IN_CHAT) {
            output += '\n';
        }

        return output;
    } catch (e) {
        toastr.error('Check the story string template for validity', 'Error rendering story string');
        console.error('Error rendering story string', e);
        throw e; // rethrow the error
    }
}

const sortFunc = (a, b) => power_user.sort_order == 'asc' ? compareFunc(a, b) : compareFunc(b, a);
const compareFunc = (first, second) => {
    const a = first[power_user.sort_field];
    const b = second[power_user.sort_field];

    if (power_user.sort_field === 'create_date') {
        return sortMoments(timestampToMoment(b), timestampToMoment(a));
    }

    switch (power_user.sort_rule) {
        case 'boolean':
            if (a === true || a === 'true') return 1;  // Prioritize 'true' or true
            if (b === true || b === 'true') return -1; // Prioritize 'true' or true
            if (a && !b) return -1;        // Move truthy values to the end
            if (!a && b) return 1;         // Move falsy values to the beginning
            if (a === b) return 0;         // Sort equal values normally
            return a < b ? -1 : 1;         // Sort non-boolean values normally
        default:
            return typeof a == 'string'
                ? a.localeCompare(b)
                : a - b;
    }
};

/**
 * Sorts an array of entities based on the current sort settings
 * @param {any[]} entities An array of objects with an `item` property
 * @param {boolean} forceSearch Whether to force search sorting
 * @param {import('../../app/lib/characters/filters.js').FilterHelper} [filterHelper=null] Filter helper to use
 */
export function applyCharacterSortSelection({ field, order, rule }) {
    if (field !== 'search') {
        power_user.sort_field = String(field);
        power_user.sort_order = order;
        power_user.sort_rule = rule;
        markCharacterSortChanged();
    }
    printCharactersDebounced();
    requestSettingsSave();
}

export function sortEntitiesList(entities, forceSearch, filterHelper = null) {
    filterHelper = filterHelper ?? entitiesFilter;
    if (power_user.sort_field == undefined || entities.length === 0) {
        return;
    }

    const isSearch = forceSearch
        || !!document.querySelector('#emberdesk-react-character-sort option[data-field="search"]:checked');

    if (!isSearch && power_user.sort_order === 'random') {
        shuffle(entities);
        return;
    }

    entities.sort((a, b) => {
        // Sort tags/folders will always be at the top. Their original sorting will be kept, to respect manual tag sorting.
        if (a.type === 'tag' || b.type === 'tag') {
            // The one that is a tag will be at the top
            return (a.type === 'tag' ? -1 : 1) - (b.type === 'tag' ? -1 : 1);
        }

        // If we have search sorting, we take scores and use those
        if (isSearch) {
            const aScore = filterHelper.getScore(FILTER_TYPES.SEARCH, `${a.type}.${a.id}`);
            const bScore = filterHelper.getScore(FILTER_TYPES.SEARCH, `${b.type}.${b.id}`);
            return (aScore - bScore);
        }

        return sortFunc(a.item, b.item);
    });
}

/**
 * Resets the movable styles of the given element to their unset values.
 * @param {string} id Element ID
 */
export function resetMovableStyles(id) {
    const panelStyles = ['top', 'left', 'right', 'bottom', 'height', 'width', 'margin'];

    const panel = document.getElementById(id);

    if (panel) {
        panelStyles.forEach((style) => {
            panel.style[style] = '';
        });
    }
}


const EPHEMERAL_STOPPING_STRINGS = [];

/**
 * Adds a stopping string to the list of stopping strings that are only used for the next generation.
 * @param {string} value The stopping string to add
 */
export function addEphemeralStoppingString(value) {
    if (!EPHEMERAL_STOPPING_STRINGS.includes(value)) {
        console.debug('Adding ephemeral stopping string:', value);
        EPHEMERAL_STOPPING_STRINGS.push(value);
    }
}

export function flushEphemeralStoppingStrings() {
    if (EPHEMERAL_STOPPING_STRINGS.length === 0) {
        return;
    }

    console.debug('Flushing ephemeral stopping strings:', EPHEMERAL_STOPPING_STRINGS);
    EPHEMERAL_STOPPING_STRINGS.splice(0, EPHEMERAL_STOPPING_STRINGS.length);
}


/**
 * Gets the custom stopping strings from the power user settings.
 * @param {number | undefined} limit Number of strings to return. If 0 or undefined, returns all strings.
 * @returns {string[]} An array of custom stopping strings
 */
export function getCustomStoppingStrings(limit = undefined) {
    // Only ephemeral (command-injected) stopping strings remain; the
    // persistent custom stopping strings setting was retired.
    const strings = [...EPHEMERAL_STOPPING_STRINGS];

    // Apply the limit. If limit is 0, return all strings.
    if (limit > 0) {
        return strings.slice(0, limit);
    }

    return strings;
}

export function forceCharacterEditorTokenize() {
    document.querySelectorAll('[data-token-counter]').forEach(counter => {
        const input = document.getElementById(counter.dataset.tokenCounter);
        if (input) delete input.dataset.lastValueHash;
    });
    document.getElementById('rm_ch_create_block')?.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('character_popup')?.dispatchEvent(new Event('input', { bubbles: true }));
}

window.addEventListener('resize', () => setHotswapsDebounced());

