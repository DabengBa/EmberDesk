import { getCharactersOwner } from '../../stores/characters-store.ts';
import { feature_settings, writeExtensionField, getPresetManager, saveSettingsStrict } from './shell-context.ts';
import { setPath } from '../utils/object-path.ts';
import { requestSettingsSave } from '../settings/save-entry.ts';
import { withStrictSettingsSaveFailureHandler } from '../settings/runtime-settings-persistence.ts';
import type { RegexScriptData } from '../characters/char-data.ts';

const charactersOwner = getCharactersOwner();
let characters = charactersOwner.getCharacters();
let this_chid = charactersOwner.getCharacterId();
charactersOwner.subscribe(state => {
    characters = state.characters;
    this_chid = state.characterId;
});

/**
 * Regex scripts types
 */
export const SCRIPT_TYPES = {
    // ORDER MATTERS: defines the regex script priority
    GLOBAL: 0,
    PRESET: 2,
    SCOPED: 1,
} as const;

export type ScriptType = (typeof SCRIPT_TYPES)[keyof typeof SCRIPT_TYPES];

/**
 * Special type for unknown/invalid script types.
 */
const SCRIPT_TYPE_UNKNOWN = -1;

export type RegexScript = RegexScriptData;

export interface GetRegexScriptsOptions {
    allowedOnly?: boolean;
}

const DEFAULT_GET_REGEX_SCRIPTS_OPTIONS: Readonly<GetRegexScriptsOptions> = Object.freeze({ allowedOnly: false });

export type RegexTarget =
    | { type: typeof SCRIPT_TYPES.GLOBAL }
    | { type: typeof SCRIPT_TYPES.SCOPED; avatar: string; character: any; index?: number }
    | { type: typeof SCRIPT_TYPES.PRESET; manager: any; apiId: string; name: string; preset: any };

interface PendingRegexAuthorizationToken {
    list: string[];
    allowed: boolean;
    beforeIndex: number;
    failed: boolean;
    committed: boolean;
    previous: PendingRegexAuthorizationToken | null;
}

/**
 * Retrieves the list of regex scripts by combining the scripts from the extension settings and the character data
 */
export function getRegexScripts(options: GetRegexScriptsOptions = DEFAULT_GET_REGEX_SCRIPTS_OPTIONS): RegexScript[] {
    return Object.values(SCRIPT_TYPES).flatMap(type => getScriptsByType(type, options));
}

/**
 * Retrieves the regex scripts for a specific type.
 */
export function getScriptsByType(scriptType: number, { allowedOnly }: GetRegexScriptsOptions = DEFAULT_GET_REGEX_SCRIPTS_OPTIONS): RegexScript[] {
    switch (scriptType) {
        case SCRIPT_TYPE_UNKNOWN:
            return [];
        case SCRIPT_TYPES.GLOBAL:
            if (allowedOnly && feature_settings?.regex_global_disabled === true) return [];
            return feature_settings.regex ?? [];
        case SCRIPT_TYPES.SCOPED: {
            const currentChar = this_chid != null && this_chid !== '' ? characters?.[Number(this_chid)] : undefined;
            if (allowedOnly && !feature_settings?.character_allowed_regex?.includes(currentChar?.avatar)) {
                return [];
            }
            const scopedScripts = currentChar?.data?.extensions?.regex_scripts;
            return Array.isArray(scopedScripts) ? scopedScripts : [];
        }
        case SCRIPT_TYPES.PRESET: {
            const presetApi = getCurrentPresetAPI();
            const presetName = getCurrentPresetName();
            if (allowedOnly && (!presetApi || !presetName || !feature_settings?.preset_allowed_regex?.[presetApi]?.includes(presetName))) {
                return [];
            }
            const presetManager = getPresetManager();
            const presetScripts = presetManager?.readPresetExtensionField({ path: 'regex_scripts' });
            return Array.isArray(presetScripts) ? presetScripts : [];
        }
        default:
            console.warn(`getScriptsByType: Invalid script type ${scriptType}`);
            return [];
    }
}

let globalRegexWriteRevision = 0;
let globalRegexScopeWriteRevision = 0;

/**
 * Capture the identity, not the current list, before any asynchronous work.
 */
export function captureRegexTarget(scriptType: number): RegexTarget {
    if (scriptType === SCRIPT_TYPES.GLOBAL) return { type: scriptType };
    if (scriptType === SCRIPT_TYPES.SCOPED) {
        const character = this_chid != null && this_chid !== '' ? characters[Number(this_chid)] : undefined;
        if (!character?.avatar) throw new Error('Character not available');
        return { type: scriptType, avatar: character.avatar, character };
    }
    if (scriptType === SCRIPT_TYPES.PRESET) {
        const manager = getPresetManager();
        const apiId = manager?.apiId;
        const name = manager?.getSelectedPresetName();
        const preset = name && manager.getCompletionPresetByName(name);
        if (!apiId || !name || !preset) throw new Error('Preset not available');
        return { type: scriptType, manager, apiId, name, preset };
    }
    throw new Error('Invalid regex script type');
}

function resolveRegexTarget(target: RegexTarget | null | undefined): RegexTarget {
    if (target?.type === SCRIPT_TYPES.GLOBAL) return target;
    if (target?.type === SCRIPT_TYPES.SCOPED) {
        const index = characters.indexOf(target.character);
        if (index < 0 || target.character.avatar !== target.avatar) throw new Error('Character no longer exists');
        return { ...target, index };
    }
    if (target?.type === SCRIPT_TYPES.PRESET) {
        if (target.manager.apiId !== target.apiId || target.manager.getCompletionPresetByName(target.name) !== target.preset) {
            throw new Error('Preset no longer exists');
        }
        return target;
    }
    throw new Error('Invalid regex target');
}

export function getScriptsForTarget(target: RegexTarget): RegexScript[] {
    const resolved = resolveRegexTarget(target);
    let scripts: unknown;
    if (resolved.type === SCRIPT_TYPES.GLOBAL) scripts = feature_settings.regex;
    if (resolved.type === SCRIPT_TYPES.SCOPED) scripts = resolved.character.data?.extensions?.regex_scripts;
    if (resolved.type === SCRIPT_TYPES.PRESET) scripts = resolved.manager.readPresetExtensionField({ name: resolved.name, path: 'regex_scripts' });
    return Array.isArray(scripts) ? scripts : [];
}

// Pending authorizations are tracked per target, not per settings document.
const pendingRegexAuthorizations = new Map<string, PendingRegexAuthorizationToken>();

export async function authorizeRegexTarget(target: RegexTarget, allowed = true): Promise<void> {
    const resolved = resolveRegexTarget(target);
    if (resolved.type === SCRIPT_TYPES.GLOBAL) {
        const revision = ++globalRegexScopeWriteRevision;
        const hadPrevious = Object.hasOwn(feature_settings, 'regex_global_disabled');
        const previous = feature_settings.regex_global_disabled;
        if (allowed) delete feature_settings.regex_global_disabled;
        else feature_settings.regex_global_disabled = true;
        let failed = false;
        const rollback = () => {
            if (failed) return;
            failed = true;
            if (revision !== globalRegexScopeWriteRevision) return;
            if (Object.hasOwn(feature_settings, 'regex_global_disabled') !== !allowed) return;
            if (hadPrevious) feature_settings.regex_global_disabled = previous;
            else delete feature_settings.regex_global_disabled;
        };
        try {
            await withStrictSettingsSaveFailureHandler(() => {
                rollback();
                requestSettingsSave();
            }, saveSettingsStrict);
        } catch (error) {
            rollback();
            throw error;
        }
        resolveRegexTarget(target);
        return;
    }
    const scoped = resolved.type === SCRIPT_TYPES.SCOPED;
    const id = scoped ? resolved.avatar : resolved.name;
    const key = JSON.stringify(scoped ? [resolved.type, id] : [resolved.type, resolved.apiId, id]);
    const getList = (): string[] | undefined => scoped ? feature_settings.character_allowed_regex : feature_settings.preset_allowed_regex?.[resolved.apiId];
    const existing = getList();
    const beforeIndex = Array.isArray(existing) ? existing.indexOf(id) : -1;
    const before = beforeIndex !== -1;
    if (!Array.isArray(existing)) {
        if (scoped) feature_settings.character_allowed_regex = [];
        else setPath(feature_settings, ['preset_allowed_regex', resolved.apiId], []);
    }
    const list = getList()!;
    const previous = pendingRegexAuthorizations.get(key);
    const token: PendingRegexAuthorizationToken = {
        list, allowed, beforeIndex, failed: false, committed: false,
        previous: previous?.list === list && previous.allowed === before ? previous : null,
    };
    pendingRegexAuthorizations.set(key, token);
    if (allowed && !before) list.push(id);
    if (!allowed && before) list.splice(list.indexOf(id), 1);
    const rollback = () => {
        if (token.failed) return;
        token.failed = true;
        const current = getList();
        if (pendingRegexAuthorizations.get(key) === token) {
            // A failed optimistic change is not a confirmed rollback point.
            // Keep an older pending write responsible if it settles later.
            let rollbackToken = token;
            while (rollbackToken.previous?.failed) rollbackToken = rollbackToken.previous;
            if (current === list && current.includes(id) === allowed) {
                const restoreAllowed = rollbackToken.beforeIndex !== -1;
                if (restoreAllowed && !current.includes(id)) current.splice(Math.min(rollbackToken.beforeIndex, current.length), 0, id);
                if (!restoreAllowed && current.includes(id)) current.splice(current.indexOf(id), 1);
                if (rollbackToken.previous && !rollbackToken.previous.committed) pendingRegexAuthorizations.set(key, rollbackToken.previous);
                else pendingRegexAuthorizations.delete(key);
            } else {
                pendingRegexAuthorizations.delete(key);
            }
        }
    };
    try {
        await withStrictSettingsSaveFailureHandler(rollback, saveSettingsStrict);
    } catch (error) {
        rollback(); // Also handle failures before a save reaches the owner.
        throw error;
    }
    token.committed = true;
    if (pendingRegexAuthorizations.get(key) === token) pendingRegexAuthorizations.delete(key);
    resolveRegexTarget(target);
}

/**
 * Saves an array of regex scripts for a specific type.
 */
export async function saveScriptsByType(scripts: RegexScript[], scriptType: number, target?: RegexTarget): Promise<void> {
    if (target) {
        const resolved = resolveRegexTarget(target);
        if (resolved.type !== scriptType) throw new Error('Regex target type mismatch');
        if (resolved.type === SCRIPT_TYPES.GLOBAL) {
            const revision = ++globalRegexWriteRevision;
            const hadPrevious = Object.hasOwn(feature_settings, 'regex');
            const previous = feature_settings.regex;
            const staged = JSON.stringify(scripts);
            feature_settings.regex = scripts;
            try {
                await saveSettingsStrict();
            } catch (error) {
                // Do not overwrite a replacement or an in-place edit made while
                // this save was pending.
                if (revision === globalRegexWriteRevision && feature_settings.regex === scripts && JSON.stringify(scripts) === staged) {
                    if (hadPrevious) feature_settings.regex = previous;
                    else delete feature_settings.regex;
                }
                throw error;
            }
        } else if (resolved.type === SCRIPT_TYPES.SCOPED) {
            await writeExtensionField(resolved.index, 'regex_scripts', scripts, { strict: true });
        } else {
            await resolved.manager.writePresetExtensionField({ name: resolved.name, path: 'regex_scripts', value: scripts, strict: true, expectedPreset: resolved.preset });
        }
        resolveRegexTarget(target);
        return;
    }
    switch (scriptType) {
        case SCRIPT_TYPES.GLOBAL:
            globalRegexWriteRevision++;
            feature_settings.regex = scripts;
            requestSettingsSave();
            break;
        case SCRIPT_TYPES.SCOPED:
            await writeExtensionField(this_chid, 'regex_scripts', scripts);
            break;
        case SCRIPT_TYPES.PRESET: {
            const presetManager = getPresetManager();
            await presetManager.writePresetExtensionField({ path: 'regex_scripts', value: scripts });
            break;
        }
        default:
            console.warn(`saveScriptsByType: Invalid script type ${scriptType}`);
            break;
    }
}

/**
 * Check if character's regexes are allowed to be used; if character is undefined, returns false
 */
export function isScopedScriptsAllowed(character: { avatar?: string } | null | undefined): boolean {
    return !!feature_settings?.character_allowed_regex?.includes(character?.avatar);
}

/**
 * Allow character's regexes to be used; if character is undefined, do nothing
 */
export function allowScopedScripts(character: { avatar?: string } | null | undefined): void {
    const avatar = character?.avatar;
    if (!avatar) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.SCOPED, avatar]));
    if (!Array.isArray(feature_settings?.character_allowed_regex)) {
        feature_settings.character_allowed_regex = [];
    }
    if (!feature_settings.character_allowed_regex.includes(avatar)) {
        feature_settings.character_allowed_regex.push(avatar);
        requestSettingsSave();
    }
}

/**
 * Disallow character's regexes to be used; if character is undefined, do nothing
 */
export function disallowScopedScripts(character: { avatar?: string } | null | undefined): void {
    const avatar = character?.avatar;
    if (!avatar) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.SCOPED, avatar]));
    if (!Array.isArray(feature_settings?.character_allowed_regex)) {
        return;
    }
    const index = feature_settings.character_allowed_regex.indexOf(avatar);
    if (index !== -1) {
        feature_settings.character_allowed_regex.splice(index, 1);
        requestSettingsSave();
    }
}

/**
 * Check if preset's regexes are allowed to be used
 */
export function isPresetScriptsAllowed(apiId: string | null | undefined, presetName: string | null | undefined): boolean {
    if (!apiId || !presetName) {
        return false;
    }
    return !!feature_settings?.preset_allowed_regex?.[apiId]?.includes(presetName);
}

/**
 * Allow preset's regexes to be used
 */
export function allowPresetScripts(apiId: string | null | undefined, presetName: string | null | undefined): void {
    if (!apiId || !presetName) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.PRESET, apiId, presetName]));
    if (!Array.isArray(feature_settings?.preset_allowed_regex?.[apiId])) {
        setPath(feature_settings, ['preset_allowed_regex', apiId], []);
    }
    if (!feature_settings.preset_allowed_regex[apiId].includes(presetName)) {
        feature_settings.preset_allowed_regex[apiId].push(presetName);
        requestSettingsSave();
    }
}

/**
 * Disallow preset's regexes to be used
 */
export function disallowPresetScripts(apiId: string | null | undefined, presetName: string | null | undefined): void {
    if (!apiId || !presetName) {
        return;
    }
    pendingRegexAuthorizations.delete(JSON.stringify([SCRIPT_TYPES.PRESET, apiId, presetName]));
    if (!Array.isArray(feature_settings?.preset_allowed_regex?.[apiId])) {
        return;
    }
    const index = feature_settings.preset_allowed_regex[apiId].indexOf(presetName);
    if (index !== -1) {
        feature_settings.preset_allowed_regex[apiId].splice(index, 1);
        requestSettingsSave();
    }
}

/**
 * Gets the current API ID from the preset manager.
 */
export function getCurrentPresetAPI(): string | null {
    return getPresetManager()?.apiId ?? null;
}

/**
 * Gets the name of the currently selected preset.
 */
export function getCurrentPresetName(): string | null {
    return getPresetManager()?.getSelectedPresetName() ?? null;
}

export { RegexProvider } from './regex-provider.ts';
export { regex_placement, getRegexedString, runRegexScript } from './regex-processing.ts';
