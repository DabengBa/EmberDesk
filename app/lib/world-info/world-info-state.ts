/**
 * World Info runtime state: settings values, selected worlds, caches and
 * shared constants. Leaf module with no shell or DOM dependencies so both
 * the UI module (world-info.js) and the scan service (world-info-service.js)
 * can read live bindings without creating an import cycle.
 */

import { WORLD_INFO_POSITION } from '../constants.ts';
import { StructuredCloneMap } from '../utils/StructuredCloneMap.ts';

export const world_info_insertion_strategy = {
    evenly: 0,
    character_first: 1,
    global_first: 2,
};

export const world_info_logic = {
    AND_ANY: 0,
    NOT_ALL: 1,
    NOT_ANY: 2,
    AND_ALL: 3,
};

/**
 * @enum {number} Possible states of the WI evaluation
 */
export const scan_state = {
    /**
     * The scan will be stopped.
     */
    NONE: 0,
    /**
     * Initial state.
     */
    INITIAL: 1,
};

export const METADATA_KEY = 'world_info';

export const DEFAULT_DEPTH = 4;
export const DEFAULT_WEIGHT = 100;
export const MAX_SCAN_DEPTH = 1000;

export const KNOWN_DECORATORS = ['@@activate', '@@dont_activate'];

export const world_info_position = WORLD_INFO_POSITION;

export const sortFn = (a: any, b: any) => b.order - a.order;

export let world_info = {};
export let selected_world_info: any[] = [];
/** @type {string[]} */
export let world_names: any;
export let world_info_depth = 2;
/**
 * Fixed global matching defaults. Entries may still override these via
 * their per-entry tri-state fields (`??` fallback), but the legacy global
 * toggles are retired: scans are case-insensitive and whole-word.
 */
export const world_info_case_sensitive = false;
export const world_info_match_whole_words = true;

/**
 * The cache of all world info data that was loaded from the backend.
 *
 * Calling `loadWorldInfo` will fill this cache and utilize this cache, so should be the preferred way to load any world info data.
 * Only use the cache directly if you need synchronous access.
 *
 * This will return a deep clone of the data, so no way to modify the data without actually saving it.
 * Should generally be only used for readonly access.
 *
 * @type {StructuredCloneMap<string,object>}
 * */
export const worldInfoCache = new StructuredCloneMap({ cloneOnGet: true, cloneOnSet: false });

export function getWorldInfoSettings() {
    return {
        world_info,
        world_info_depth,
    };
}

const WORLD_INFO_SETTING_SETTERS: Record<string, (value: any) => any> = {
    world_info_depth: (value: any) => world_info_depth = Number(value),
    // Unused
    world_info: (_value: any) => { },
};

/**
 * Sets a single world info runtime setting with the standard coercion.
 * @param {string} field Setting field name (e.g. 'world_info_depth')
 * @param {any} value Raw value to coerce and assign
 */
export function setWorldInfoSetting(field: any, value: any) {
    const setter = WORLD_INFO_SETTING_SETTERS[field];
    if (setter) {
        setter(value);
    }
}

/**
 * Applies all recognized fields of a settings object to the runtime state.
 * @param {object} settings Settings object
 */
export function updateWorldInfoRuntimeSettings(settings: any) {
    for (const [key, setter] of Object.entries(WORLD_INFO_SETTING_SETTERS)) {
        if (Object.hasOwn(settings, key)) {
            setter(settings[key]);
        }
    }
}

export function setWorldInfo(value: any) {
    world_info = value;
}

export function setSelectedWorldInfo(list: any) {
    selected_world_info = list;
}

export function setWorldNames(list: any) {
    world_names = list;
}

/**
 * Applies the persisted settings payload to the world info runtime state.
 * State only; UI synchronization is the caller's responsibility.
 * @param {object} settings The settings object (legacy keys are consumed and deleted)
 * @param {object} data The settings data payload containing world_names
 */
export function applyWorldInfoSettings(settings: any, data: any) {
    updateWorldInfoRuntimeSettings(settings);

    // Reset selected world from old string and delete old keys
    const existingWorldInfo = settings.world_info;
    if (typeof existingWorldInfo === 'string') {
        delete settings.world_info;
        selected_world_info = [existingWorldInfo];
    } else if (Array.isArray(existingWorldInfo)) {
        delete settings.world_info;
        selected_world_info = existingWorldInfo;
    }

    world_info = settings.world_info ?? {};

    world_names = data.world_names?.length ? data.world_names : [];

    // Add to existing selected WI if it exists
    selected_world_info = selected_world_info.concat(settings.world_info?.globalSelect?.filter((e: any) => world_names.includes(e)) ?? []);
}
