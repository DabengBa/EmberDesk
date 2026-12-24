import toastr from '../notifications.ts';
import { validateStoryString } from './power-user-story-validation.ts';
import { stripRetiredPowerUserKeys } from './power-user-retired-settings.ts';
import { performFuzzySearch, fuzzySearchWorldInfo } from './power-user-fuzzy.ts';
export { performFuzzySearch, fuzzySearchWorldInfo };
import { DOMPurify } from '../shared-libs.ts';
import { markCharacterSortChanged } from '../characters/sort-save-guard.ts';

import { chat } from '../../stores/chat-store.ts';
import { getFirstDisplayedMessageId } from '../chat/chat-ops-service.ts';
import { ANIMATION_DURATION_DEFAULT, setAnimationDuration } from '../workspace-motion.ts';
import { requestSettingsSave } from './workspace-settings.ts';
import {
    extension_prompt_types,
    reloadMarkdownProcessor,
    substituteParams as substituteWorkspaceParams,
    scrollChatToBottom,
    messageFormatting,
} from '../generation/runtime.ts';
import {
    entitiesFilter,
    FILTER_TYPES,
    requireCharacterTagsShellContext,
    tag_sort_mode,
} from '../characters/workspace-characters.ts';
import { favsToHotswap } from '../dom/RossAscends-mods.ts';

import { debounce, shuffle, sortMoments, timestampToMoment } from '../utils/utils.ts';
import { fixToastrForDialogs } from '../dialogs/popup.ts';
import { DEFAULT_FRONTEND_FRAME_SETTINGS, normalizeFrontendFramesSettings, type FrontendFrameSettings } from '../frontend-frames/frontend-frame.ts';

const substituteParams = (...args: any[]) => (substituteWorkspaceParams as (...a: any[]) => any)(...args);

const printCharactersDebounced = () => requireCharacterTagsShellContext().printCharactersDebounced();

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

export interface PowerUserSettings {
    frontend_frames: FrontendFrameSettings;
    sort_field: string;
    sort_order: string;
    sort_rule: string | null;
    tag_sort_mode: string;
    servers: any[];
    show_tag_filters: boolean;
    auto_connect: boolean;
    [key: string]: any;
}

export const power_user: PowerUserSettings = {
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
 */
export function collapseNewlines(x: string): string {
    return x.replaceAll(/\n+/g, '\n');
}

// The interface-density toggles are retired; the body classes are fixed to the
// shipped defaults (timestamps on, token count off, compact input, no blur,
// no shadows). Reduced motion still follows the OS preference.
function switchReducedMotion(): void {
    const osReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setAnimationDuration(osReduced ? 0 : ANIMATION_DURATION_DEFAULT);
    document.body.classList.toggle('reduced-motion', osReduced);
}

function switchFixedInterfaceClasses(): void {
    document.body.classList.remove('no-timestamps');
    document.getElementById('send_form')?.classList.add('compact');
    document.body.classList.add('no-blur', 'noShadows');
    scrollChatToBottom();
}

function applyChatDisplay(): void {
    document.body.classList.remove('bubblechat', 'documentstyle');
    document.body.removeAttribute('data-bubblechat');
}

function applyToastrPosition(): void {
    (toastr.options as Record<string, any>).positionClass = defaultToastPosition;
    fixToastrForDialogs();
}

function applyFontScale(): void {
    document.documentElement.style.setProperty('--fontScale', '1');
}

// The Debug Menu surface is retired; keep the registration hook as a no-op
// so remaining call sites keep resolving without runtime errors.
export const registerDebugFunction = (..._args: any[]): void => {};

export function applyPowerUserSettings(): void {
    applyFontScale();
    applyChatDisplay();
    switchReducedMotion();
    switchFixedInterfaceClasses();
}

export function applyStylePins(): void {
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
        if (!fragment) {
            return;
        }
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
export async function loadPowerUserSettings(settings: Record<string, any>): Promise<void> {
    // Load from the settings payload
    if (settings.power_user && typeof settings.power_user === 'object') {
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

export interface RenderStoryStringOptions {
    customStoryString?: string | null;
    customContextSettings?: Record<string, any> | null;
    promptMap?: any;
}

/**
 * Renders a story string template with the given parameters.
 */
export function renderStoryString(
    params: Record<string, any>,
    { customStoryString = null, customContextSettings = null, promptMap = undefined }: RenderStoryStringOptions = {},
): string {
    try {
        const contextSettings = structuredClone({ ...DEFAULT_CONTEXT, ...customContextSettings });
        const storyString = customStoryString ?? contextSettings.story_string;
        const extensionPromptTypes = extension_prompt_types;
        const storyStringPosition = contextSettings.story_string_position ?? extensionPromptTypes.IN_PROMPT;

        // Validate and log possible warnings/errors
        validateStoryString(storyString, params);

        // render the story string template and substitute macros using the native macro engine
        let output: string = substituteParams(storyString, {
            name1Override: params.user,
            name2Override: params.char,
            replaceCharacterCard: true,
            dynamicMacros: params,
            promptMap,
        });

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

const sortFunc = (a: Record<string, any>, b: Record<string, any>): number => (
    power_user.sort_order === 'asc' ? compareFunc(a, b) : compareFunc(b, a)
);

const compareFunc = (first: Record<string, any>, second: Record<string, any>): number => {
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
            return typeof a === 'string'
                ? a.localeCompare(b)
                : a - b;
    }
};

export function applyCharacterSortSelection({ field, order, rule }: { field: string; order: string; rule: string | null }): void {
    if (field !== 'search') {
        power_user.sort_field = String(field);
        power_user.sort_order = order;
        power_user.sort_rule = rule;
        markCharacterSortChanged();
    }
    printCharactersDebounced();
    requestSettingsSave();
}

/**
 * Sorts an array of entities based on the current sort settings
 */
export function sortEntitiesList(entities: any[], forceSearch?: boolean, filterHelper: any = null): void {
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

const EPHEMERAL_STOPPING_STRINGS: string[] = [];

/**
 * Adds a stopping string to the list of stopping strings that are only used for the next generation.
 */
export function addEphemeralStoppingString(value: string): void {
    if (!EPHEMERAL_STOPPING_STRINGS.includes(value)) {
        console.debug('Adding ephemeral stopping string:', value);
        EPHEMERAL_STOPPING_STRINGS.push(value);
    }
}

export function flushEphemeralStoppingStrings(): void {
    if (EPHEMERAL_STOPPING_STRINGS.length === 0) {
        return;
    }

    console.debug('Flushing ephemeral stopping strings:', EPHEMERAL_STOPPING_STRINGS);
    EPHEMERAL_STOPPING_STRINGS.splice(0, EPHEMERAL_STOPPING_STRINGS.length);
}

/**
 * Gets the custom stopping strings from the power user settings.
 */
export function getCustomStoppingStrings(limit: number | undefined = undefined): string[] {
    // Only ephemeral (command-injected) stopping strings remain; the
    // persistent custom stopping strings setting was retired.
    const strings = [...EPHEMERAL_STOPPING_STRINGS];

    // Apply the limit. If limit is 0, return all strings.
    if (limit !== undefined && limit > 0) {
        return strings.slice(0, limit);
    }

    return strings;
}

export function forceCharacterEditorTokenize(): void {
    document.querySelectorAll<HTMLElement>('[data-token-counter]').forEach(counter => {
        const targetId = counter.dataset.tokenCounter;
        const input = targetId ? document.getElementById(targetId) : null;
        if (input) delete input.dataset.lastValueHash;
    });
    document.getElementById('rm_ch_create_block')?.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('character_popup')?.dispatchEvent(new Event('input', { bubbles: true }));
}

window.addEventListener('resize', () => setHotswapsDebounced());
