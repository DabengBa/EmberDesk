/**
 * First-party feature runtime support.
 *
 * `feature_settings` is the settings data bag shared by built-in
 * features (note/regex/variables). The template helpers
 * render built-in feature HTML templates, and
 * `writeExtensionField*` maintains `data.extensions.*` character-card
 * metadata (spec-v2 card field, unrelated to the retired extension system).
 */

import { getRequestHeaders } from '../request-context.ts';
import { deleteValueByPath, setValueByPath } from '../utils/index.ts';
import { debounce_timeout } from '../constants.ts';
import { getCharacterPatchVersion } from '../characters/version.ts';
import { acknowledgeLegacyCharacterWrite } from '../characters/character-lifecycle-service.js';
import type { RegexScriptData } from '../characters/char-data.ts';
import type { ToolBinding } from '../tool-bindings-core.ts';

export interface FeatureSettingsContext {
    characterId?: number | string;
    characters?: Record<string | number, any> & any[];
    saveMetadata?: () => Promise<unknown> | unknown;
}

export interface FeatureSettings {
    regex: RegexScriptData[];
    regex_presets: Record<string, any>[];
    character_allowed_regex: string[];
    preset_allowed_regex: Record<string, string[]>;
    tool_bindings: ToolBinding[];
    tool_choice_required: boolean;
    variables: {
        global: Record<string, any>;
    };
    [key: string]: any;
}

export interface BulkExtensionFieldResult {
    updated: string[];
    skipped: string[];
    failed: string[];
    canonical_card_versions?: Record<string, any>;
}

let contextReader: () => FeatureSettingsContext = () => ({});

export function registerFeatureSettingsContext(reader: () => FeatureSettingsContext): void {
    contextReader = typeof reader === 'function' ? reader : () => ({});
}

function readFeatureSettingsContext(): FeatureSettingsContext {
    return contextReader();
}

let saveMetadataTimeout: ReturnType<typeof setTimeout> | null = null;

export function cancelDebouncedMetadataSave(): void {
    if (saveMetadataTimeout) {
        console.debug('Debounced metadata save cancelled');
        clearTimeout(saveMetadataTimeout);
        saveMetadataTimeout = null;
    }
}

export function saveMetadataDebounced(): void {
    const characterId = readFeatureSettingsContext().characterId;

    cancelDebouncedMetadataSave();

    saveMetadataTimeout = setTimeout(async () => {
        const newContext = readFeatureSettingsContext();

        if (characterId !== newContext.characterId) {
            console.warn('Character changed, not saving metadata');
            return;
        }

        if (!newContext?.saveMetadata) return;
        console.debug('Saving metadata...');
        await newContext.saveMetadata();
        console.debug('Saved metadata...');
    }, debounce_timeout.relaxed);
}

/**
 * Feature data bag persisted in the settings document under `feature_settings`.
 * Only keys owned by surviving first-party features are kept here.
 */
export const feature_settings: FeatureSettings = {
    regex: [],
    regex_presets: [],
    character_allowed_regex: [],
    preset_allowed_regex: {},
    tool_bindings: [],
    tool_choice_required: false,
    variables: {
        global: {},
    },
};

/**
 * Sentinel value that signals a field should be completely removed (unset)
 * from the character card rather than being set to any value. Pass this as
 * the `value` argument to {@link writeExtensionField} or
 * {@link writeExtensionFieldBulk} to delete the key entirely.
 *
 * Using `null` as a value will set the field to `null` (the key remains).
 * Using this sentinel will delete the key from the character card.
 */
export const UNSET_VALUE = '__@@UNSET@@__';

// Track overlapping writes to the same character field, including legacy
// writes, so an older rejection cannot undo a newer successful write.
const extensionFieldWrites = new WeakMap<object, Map<string, object>>();

/**
 * Writes a field to the character's data extensions object.
 */
export async function writeExtensionField(
    characterId: number | string,
    key: string,
    value: any,
    options: { strict?: boolean } = {},
): Promise<void> {
    const context = readFeatureSettingsContext();
    const character = context?.characters?.[characterId as any];
    if (!character) {
        console.warn('Character not found', characterId);
        if (options.strict) throw new Error('Character not found');
        return;
    }
    const extensionPath = `data.extensions.${key}`;
    const isUnset = value === UNSET_VALUE;
    const parts = extensionPath.split('.');
    const leaf = parts.at(-1)!;
    const parentAt = (root: any = character) => parts.slice(0, -1).reduce((object, part) => object?.[part], root);
    const previousParent = parentAt();
    const hadPrevious = previousParent != null && Object.hasOwn(previousParent, leaf);
    const previousValue = previousParent?.[leaf];
    const previousJson = character.json_data;
    const stagedValue = options.strict && !isUnset ? JSON.stringify(value) : undefined;
    let writes = extensionFieldWrites.get(character);
    if (!writes) extensionFieldWrites.set(character, writes = new Map());
    const writeToken = {};
    writes.set(extensionPath, writeToken);
    if (isUnset) deleteValueByPath(character, extensionPath);
    else setValueByPath(character, extensionPath, value);
    const stagedParent = parentAt();
    const syncField = (expected: any, next: any) => {
        const live = readFeatureSettingsContext();
        const field = live?.characters?.[live.characterId as any] === character
            ? (document.getElementById('character_json_data') as HTMLInputElement | HTMLTextAreaElement | null)
            : null;
        if (field && field.value === expected) field.value = next;
    };
    const stageJson = () => {
        if (!character.json_data) return;
        const data = JSON.parse(character.json_data);
        if (isUnset) deleteValueByPath(data, extensionPath);
        else setValueByPath(data, extensionPath, value);
        character.json_data = JSON.stringify(data);
        if (Number(characterId) === Number(context.characterId)) syncField(previousJson, character.json_data);
        return character.json_data;
    };
    const restoreJson = (stagedJson: string) => {
        try {
            const currentJson = character.json_data;
            const [current, staged, original] = [currentJson, stagedJson, previousJson].map(item => JSON.parse(item));
            const [cur, stg, org] = [current, staged, original].map(parentAt);
            if (!cur || !stg || !Object.hasOwn(cur, leaf) || JSON.stringify(cur[leaf]) !== JSON.stringify(stg[leaf])) return;
            if (org && Object.hasOwn(org, leaf)) cur[leaf] = org[leaf];
            else delete cur[leaf];
            character.json_data = currentJson === stagedJson ? previousJson : JSON.stringify(current);
            syncField(currentJson, character.json_data);
        } catch {
            // Preserve any newer malformed or otherwise unreadable draft.
        }
    };
    const rollback = (stagedJson: string | undefined) => {
        // Only undo a value we still own, including its contents: another
        // controller may have replaced or edited the array during the request.
        if (!options.strict || isUnset || writes!.get(extensionPath) !== writeToken || parentAt() !== stagedParent ||
            stagedParent?.[leaf] !== value || JSON.stringify(value) !== stagedValue) return;
        if (hadPrevious) stagedParent[leaf] = previousValue;
        else delete stagedParent[leaf];
        if (stagedJson !== undefined) restoreJson(stagedJson);
    };
    let stagedJson: string | undefined;
    try {
        stagedJson = stageJson();
        const request = { avatar: character.avatar, expected_card_json: await getCharacterPatchVersion(character), data: { extensions: { [key]: value } } };
        const response = await fetch('/api/characters/merge-attributes', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(request) });
        if (!response.ok) {
            console.error('Failed to save extension field', response.statusText);
            if (options.strict) throw new Error(`Failed to save extension field: ${response.statusText}`);
        } else {
            character.canonical_card_version = (await response.json()).canonical_card_version;
            acknowledgeLegacyCharacterWrite(request.avatar, request.expected_card_json, character.canonical_card_version);
        }
    } catch (error) {
        rollback(stagedJson);
        throw error;
    } finally {
        if (writes.get(extensionPath) === writeToken) writes.delete(extensionPath);
    }
}

/**
 * Writes (or deletes) an extension field for multiple characters in a single
 * bulk request. Unlike {@link writeExtensionField}, this sends one API call
 * for all characters, and the server processes them in parallel.
 */
export async function writeExtensionFieldBulk(
    avatars: string[] | null,
    key: string,
    value: any,
    { filterPath }: { filterPath?: string } = {},
): Promise<BulkExtensionFieldResult> {
    const context = readFeatureSettingsContext();
    const extensionPath = `data.extensions.${key}`;
    const isUnset = value === UNSET_VALUE;

    // Build the server request
    const requestBody: {
        avatars: string[];
        expected_card_json_by_avatar: Record<string, any>;
        data: { data: { extensions: Record<string, any> } };
        filter?: { path: string };
    } = {
        avatars: Array.isArray(avatars) && avatars.length > 0 ? avatars : [],
        expected_card_json_by_avatar: {},
        data: {
            data: {
                extensions: {
                    [key]: value,
                },
            },
        },
    };

    const charactersList = Array.isArray(context?.characters) ? context.characters : [];
    const targets = requestBody.avatars.length ? charactersList.filter(character => character && requestBody.avatars.includes(character.avatar)) : charactersList.filter(Boolean);
    await Promise.all(targets.map(async character => {
        try {
            requestBody.expected_card_json_by_avatar[character.avatar] = await getCharacterPatchVersion(character);
        } catch (error) {
            console.warn(`Unable to load version for ${character.avatar}`, error);
        }
    }));

    // Default filter: when unsetting, only touch characters that have the field
    const resolvedFilterPath = filterPath ?? (isUnset ? extensionPath : undefined);
    if (resolvedFilterPath) {
        requestBody.filter = { path: resolvedFilterPath };
    }

    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify(requestBody),
    });

    if (!mergeResponse.ok) {
        console.error('Bulk extension field update failed', mergeResponse.statusText);
        return { updated: [], skipped: [], failed: [] };
    }

    const result: BulkExtensionFieldResult = await mergeResponse.json();

    // Sync in-memory character objects for successfully updated characters
    const updatedSet = new Set(result.updated);
    for (const avatar of updatedSet) {
        acknowledgeLegacyCharacterWrite(avatar, requestBody.expected_card_json_by_avatar[avatar], result.canonical_card_versions?.[avatar]);
    }
    for (const character of context.characters ?? []) {
        if (!character || !updatedSet.has(character.avatar)) continue;
        character.canonical_card_version = result.canonical_card_versions?.[character.avatar];

        if (isUnset) {
            deleteValueByPath(character, extensionPath);
        } else {
            setValueByPath(character, extensionPath, value);
        }

        // Keep json_data in sync
        if (character.json_data) {
            const jsonData = JSON.parse(character.json_data);
            if (isUnset) {
                deleteValueByPath(jsonData, extensionPath);
            } else {
                setValueByPath(jsonData, extensionPath, value);
            }
            character.json_data = JSON.stringify(jsonData);
        }
    }

    return result;
}

const coreFeatureInitPromises = new Map<string, Promise<void>>();

function initCoreFeatureOnce(key: string, loader: () => Promise<void>): Promise<void> {
    let promise = coreFeatureInitPromises.get(key);
    if (!promise) {
        promise = loader().catch((error) => {
            coreFeatureInitPromises.delete(key);
            throw error;
        });
        coreFeatureInitPromises.set(key, promise);
    }
    return promise;
}

/**
 * Initializes the built-in features. These are fixed product features, not
 * user-installable extensions; third-party extension loading has been removed.
 */
export async function initCoreFeatures(): Promise<void> {
    await initCoreFeatureOnce('regex', async () => {
        const [
            { initRegexFeature, registerRegexShellContext },
            { getPresetManager, saveSettingsStrict, getToolBindingsBridge, messageFormatting, substituteParams, substituteParamsExtended },
            { callGenericPopup, Popup, POPUP_TYPE, POPUP_RESULT },
        ] = await Promise.all([
            import('../workspace/auxiliary-panels.ts'),
            import('../generation/runtime.js'),
            import('../dialogs/popup.ts'),
        ]);
        registerRegexShellContext({
            feature_settings,
            writeExtensionField,
            getPresetManager,
            saveSettingsStrict,
            getToolBindingsBridge,
            callGenericPopup,
            Popup,
            POPUP_TYPE,
            POPUP_RESULT,
            messageFormatting,
            substituteParams,
            substituteParamsExtended,
        });
        await initRegexFeature();
    });
    // Tool bindings init mounts its behavior inside the regex drawer markup,
    // so it must run after the regex feature init has rendered the panel.
    await initCoreFeatureOnce('tool-bindings', async () => {
        const { init: initToolBindings } = await import('../generation/tools/tool-bindings.js');
        await initToolBindings();
    });
    await initCoreFeatureOnce('reply-pipeline', async () => {
        const { initReplyPipeline } = await import('../generation/pipeline/reply-pipeline.js');
        initReplyPipeline();
    });
}
