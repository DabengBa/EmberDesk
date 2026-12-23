import { normalizeRetiredSettings } from './settings-helpers-normalize.ts';
import { LEGACY_OWNED_SETTINGS_PATHS } from './settings-helpers-coverage.ts';
import type { RuntimeCommands, SettingsDocument } from './settings/runtime-port.ts';

/**
 * Settings tabs rendered by the React surface.
 *
 * `labelKey` is the English source string and the translation key; the tab label
 * is resolved at render time so the tab follows the live locale.
 */
export const settingsTabDefinitions: Array<{ id: string; labelKey: string }> = [
    {
        id: 'providers',
        labelKey: 'Providers',
    },
];

export const providerSecretKeyBySource: Record<string, string> = {
    openai: 'api_key_openai',
};

export interface SettingsFormValues {
    providers: {
        openaiModel: string;
        customUrl: string;
        fallbackProviderModel: string;
    };
    memory: {
        enabled: boolean;
        keepTurns: number;
        role: string;
        prompt: string;
        wrap: string;
        maxTokens: number;
    };
    rendering: {
        frontendFramesEnabled: boolean;
        frontendFramesDepth: number;
        frontendFramesAutoTurns: number;
        frontendFramesDepthIgnoreHidden: boolean;
        frontendFramesCollapseCodeBlock: string;
        frontendFramesSkipHighlight: boolean;
    };
}

export const defaultSettingsFormValues: SettingsFormValues = {
    providers: {
        openaiModel: '',
        customUrl: '',
        fallbackProviderModel: '',
    },
    memory: {
        enabled: true,
        keepTurns: 5,
        role: 'system',
        prompt: '',
        wrap: '',
        maxTokens: 400,
    },
    // Mirrors DEFAULT_FRONTEND_FRAME_SETTINGS in app/lib/frontend-frames/frontend-frame-base.js —
    // the message-rendering fields merged in from the retired user-settings drawer.
    rendering: {
        frontendFramesEnabled: true,
        frontendFramesDepth: 0,
        frontendFramesAutoTurns: 5,
        frontendFramesDepthIgnoreHidden: true,
        frontendFramesCollapseCodeBlock: 'none',
        frontendFramesSkipHighlight: true,
    },
};

const FRONTEND_FRAME_COLLAPSE_MODES = ['all', 'none'];

function boolOr(value: unknown, fallback: boolean): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

interface SettingsFieldBinding {
    tab: string;
    formPath: string;
    settingsPath: string;
    toFormWhenMissing?: boolean;
    saveWhenFormPathsChanged?: string[];
    toForm?: (value: any, settings: any) => any;
    toSettings?: (value: any, formValues: any, baseSettings: any) => any;
}

const fieldBindings: SettingsFieldBinding[] = [
    { tab: 'providers', formPath: 'providers.openaiModel', settingsPath: 'oai_settings.openai_model' },
    { tab: 'providers', formPath: 'providers.customUrl', settingsPath: 'oai_settings.custom_url' },
    {
        tab: 'providers',
        formPath: 'providers.fallbackProviderModel',
        settingsPath: 'oai_settings.fallback_provider_model',
        // Under the retired contract an unchecked fallback meant "off"; a stale model
        // value must not silently re-enable it under "non-empty model = enabled".
        toForm: (value, settings) => (getValueAtPath(settings, 'oai_settings.fallback_provider_enabled') === false ? '' : value),
    },
    // Chat memory (round summarization) — oai_settings-owned, edited here so the
    // background model + memory parameters live in one place.
    {
        tab: 'providers',
        formPath: 'memory.enabled',
        settingsPath: 'oai_settings.chat_memory_enabled',
        toForm: value => boolOr(value, true),
    },
    {
        tab: 'providers',
        formPath: 'memory.keepTurns',
        settingsPath: 'oai_settings.chat_memory_keep_turns',
        toForm: value => {
            const numeric = Number(value);
            return Number.isInteger(numeric) && numeric >= 1 ? numeric : 5;
        },
    },
    {
        tab: 'providers',
        formPath: 'memory.role',
        settingsPath: 'oai_settings.chat_memory_role',
        toForm: value => ['system', 'user', 'assistant'].includes(value) ? value : 'system',
    },
    {
        tab: 'providers',
        formPath: 'memory.prompt',
        settingsPath: 'oai_settings.chat_memory_prompt',
        toForm: value => (typeof value === 'string' ? value : ''),
    },
    {
        tab: 'providers',
        formPath: 'memory.wrap',
        settingsPath: 'oai_settings.chat_memory_wrap',
        toForm: value => (typeof value === 'string' ? value : ''),
    },
    {
        tab: 'providers',
        formPath: 'memory.maxTokens',
        settingsPath: 'oai_settings.chat_memory_max_tokens',
        toForm: value => {
            const numeric = Number(value);
            return Number.isInteger(numeric) && numeric > 0 ? numeric : 400;
        },
    },
    // Frontend Frames rendering settings — previously legacy-bound checkboxes in
    // the retired #user-settings-block drawer. toForm mirrors
    // normalizeFrontendFramesSettings so partial/garbage stored values fall back
    // to shipped defaults instead of leaking into the form.
    {
        tab: 'providers',
        formPath: 'rendering.frontendFramesEnabled',
        settingsPath: 'power_user.frontend_frames.enabled',
        toForm: value => boolOr(value, true),
    },
    {
        tab: 'providers',
        formPath: 'rendering.frontendFramesAutoTurns',
        settingsPath: 'power_user.frontend_frames.auto_turns',
        toForm: value => Number.isInteger(value) && value > 0 ? value : defaultSettingsFormValues.rendering.frontendFramesAutoTurns,
    },
    {
        tab: 'providers',
        formPath: 'rendering.frontendFramesDepth',
        settingsPath: 'power_user.frontend_frames.depth',
        toForm: value => {
            const numeric = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
            return Number.isInteger(numeric) && numeric >= 0 ? numeric : 0;
        },
    },
    {
        tab: 'providers',
        formPath: 'rendering.frontendFramesDepthIgnoreHidden',
        settingsPath: 'power_user.frontend_frames.depth_ignore_hidden',
        toForm: value => boolOr(value, true),
    },
    {
        tab: 'providers',
        formPath: 'rendering.frontendFramesCollapseCodeBlock',
        settingsPath: 'power_user.frontend_frames.collapse_code_block',
        toForm: value => (FRONTEND_FRAME_COLLAPSE_MODES.includes(value) ? value : 'none'),
    },
    {
        tab: 'providers',
        formPath: 'rendering.frontendFramesSkipHighlight',
        settingsPath: 'power_user.frontend_frames.skip_highlight',
        toForm: value => boolOr(value, true),
    },
];

/**
 * Owner inventory for settings retirement.
 * reactOwned paths come from fieldBindings; specializedSurfaces stay out of /settings.
 */
export const settingsOwnerInventory = {
    // No legacy-owned settings drawers remain: the former user-settings-block
    // Frontend Frames surface is bound into the providers tab above.
    drawers: {} as Record<string, unknown>,
    specializedSurfaces: [
        'world_info_settings',
        'feature_settings',
        'tags',
        'tag_map',
    ],
    complexManagers: [
        'oai_settings.prompts',
        'oai_settings.prompt_order',
        'oai_settings.extensions',
        'power_user.servers',
    ],
    textGenRoots: [
        'preset_settings',
        'main_api',
        'max_context',
        'amount_gen',
    ],
};

export const settingsFormFieldPaths: string[] = fieldBindings.map(binding => binding.formPath);

export const settingsCoverage: { reactOwned: Record<string, string[]>; legacyOwned: readonly string[] } = {
    reactOwned: settingsTabDefinitions.reduce<Record<string, string[]>>((accumulator, tab) => {
        accumulator[tab.id] = fieldBindings
            .filter(binding => binding.tab === tab.id)
            .map(binding => binding.settingsPath);
        return accumulator;
    }, {}),
    legacyOwned: LEGACY_OWNED_SETTINGS_PATHS,
};

export function getValueAtPath(source: unknown, path: string, fallbackValue: any = undefined): any {
    if (!source || typeof source !== 'object') {
        return fallbackValue;
    }

    const segments = path.split('.');
    let currentValue: any = source;

    for (const segment of segments) {
        if (!currentValue || typeof currentValue !== 'object' || !(segment in currentValue)) {
            return fallbackValue;
        }

        currentValue = currentValue[segment];
    }

    return currentValue ?? fallbackValue;
}

function setValueAtPath(target: Record<string, any>, path: string, value: unknown): void {
    const segments = path.split('.');
    let currentValue: Record<string, any> = target;

    for (let index = 0; index < segments.length - 1; index += 1) {
        const segment = segments[index];
        if (!currentValue[segment] || typeof currentValue[segment] !== 'object') {
            currentValue[segment] = {};
        }

        currentValue = currentValue[segment];
    }

    currentValue[segments[segments.length - 1]] = value;
}

export interface ParsedSettingsPayload {
    rawSettings: string;
    settings: SettingsDocument;
    settingsRevision: number | null;
    payload: any;
}

export function parseSettingsPayload(payload: any): ParsedSettingsPayload {
    const rawSettings = typeof payload?.settings === 'string' ? payload.settings : '{}';
    let settings: SettingsDocument = {};

    try {
        settings = JSON.parse(rawSettings);
    } catch {
        settings = {};
    }

    const revisionRaw = payload?.settings_revision;
    const settingsRevision = Number.isFinite(Number(revisionRaw)) ? Number(revisionRaw) : null;

    return {
        rawSettings,
        settings,
        settingsRevision,
        payload,
    };
}

export function buildSettingsFormDefaults(settings: SettingsDocument | Record<string, any> | null | undefined): SettingsFormValues {
    const defaults = globalThis.structuredClone(defaultSettingsFormValues);

    for (const binding of fieldBindings) {
        const currentValue = getValueAtPath(settings, binding.settingsPath, undefined);
        if (currentValue === undefined && binding.toFormWhenMissing !== true) {
            continue;
        }

        let nextValue = typeof binding.toForm === 'function'
            ? binding.toForm(currentValue, settings)
            : currentValue;

        // Legacy settings files often store numeric enums as strings. Coerce when the form
        // default for that path is a number so Zod/select number fields stay valid.
        const defaultValue = getValueAtPath(defaults, binding.formPath);
        if (typeof defaultValue === 'number' && typeof nextValue === 'string' && nextValue.trim() !== '' && Number.isFinite(Number(nextValue))) {
            nextValue = Number(nextValue);
        }

        setValueAtPath(defaults, binding.formPath, nextValue);
    }

    return defaults;
}

function areFormValuesEqual(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) {
        return true;
    }

    if (!left || !right || typeof left !== 'object' || typeof right !== 'object') {
        return false;
    }

    return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Rebase a rejected settings save on the latest canonical provider settings.
 * Each setting (including nested prompt/extension data) is indivisible: when
 * both sessions changed it differently, keep the draft for explicit reload.
 */
export function rebaseChatCompletionSettings(
    base: SettingsDocument,
    local: SettingsDocument,
    remote: SettingsDocument,
): SettingsDocument | null {
    const merged: Record<string, any> = structuredClone(remote);
    for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
        if (areFormValuesEqual(local[key], base[key])) continue;
        if (!areFormValuesEqual(remote[key], base[key]) && !areFormValuesEqual(remote[key], local[key])) {
            return null;
        }
        if (Object.hasOwn(local, key)) merged[key] = structuredClone(local[key]);
        else delete merged[key];
    }
    return merged;
}

/** Reject a rebase when a form field and the canonical document both changed it differently. */
export function hasSettingsFormConflict(
    base: Record<string, any>,
    local: Record<string, any>,
    remote: Record<string, any>,
): boolean {
    return fieldBindings.some(({ formPath }) => {
        const original = getValueAtPath(base, formPath);
        const draft = getValueAtPath(local, formPath);
        const latest = getValueAtPath(remote, formPath);
        return !areFormValuesEqual(draft, original)
            && !areFormValuesEqual(latest, original)
            && !areFormValuesEqual(draft, latest);
    });
}

export interface BuildSettingsSavePayloadOptions {
    settingsRevision?: number | null;
    baselineFormValues?: Record<string, any> | null;
}

export function buildSettingsSavePayload(
    baseSettings: Record<string, any> | null | undefined,
    formValues: Record<string, any> | null | undefined,
    { settingsRevision = null, baselineFormValues = null }: BuildSettingsSavePayloadOptions = {},
): SettingsDocument {
    const nextSettings: Record<string, any> = globalThis.structuredClone(baseSettings && typeof baseSettings === 'object' ? baseSettings : {});

    for (const binding of fieldBindings) {
        const formValue = getValueAtPath(formValues, binding.formPath);
        const baselineValue = baselineFormValues
            ? getValueAtPath(baselineFormValues, binding.formPath)
            : undefined;
        const saveWhenDependencyChanged = baselineFormValues
            && Array.isArray(binding.saveWhenFormPathsChanged)
            && binding.saveWhenFormPathsChanged.some(path => !areFormValuesEqual(
                getValueAtPath(formValues, path),
                getValueAtPath(baselineFormValues, path),
            ));
        // Partial form objects (tests or progressive UI) must not wipe unbound paths with undefined.
        if (formValue === undefined && typeof binding.toSettings !== 'function') {
            continue;
        }

        if (baselineFormValues && areFormValuesEqual(formValue, baselineValue) && !saveWhenDependencyChanged) {
            continue;
        }

        const nextValue = typeof binding.toSettings === 'function'
            ? binding.toSettings(formValue, formValues, baseSettings)
            : formValue;

        if (nextValue === undefined) {
            continue;
        }

        setValueAtPath(nextSettings, binding.settingsPath, nextValue);
    }

    normalizeRetiredSettings(nextSettings);

    if (settingsRevision != null && Number.isFinite(Number(settingsRevision))) {
        nextSettings.settings_revision = Number(settingsRevision);
    }

    return nextSettings;
}

/**
 * Sends a saved Settings document through the injected runtime command port.
 */
export async function saveSettingsToRuntime(
    settings: SettingsDocument,
    runtime?: { commands?: { saveSettings?: RuntimeCommands['saveSettings'] } },
    baseline?: SettingsDocument,
    revision?: number,
    editedPaths?: string[][],
): Promise<boolean> {
    if (
        !runtime
        || typeof runtime !== 'object'
        || !runtime.commands
        || typeof runtime.commands.saveSettings !== 'function'
        || !settings
        || typeof settings !== 'object'
    ) {
        return false;
    }

    await runtime.commands.saveSettings(settings, baseline, revision, editedPaths);
    return true;
}

export function getFieldErrorMessage(errors: unknown): string {
    if (!Array.isArray(errors) || errors.length === 0) {
        return '';
    }

    const [firstError] = errors;

    if (typeof firstError === 'string') {
        return firstError;
    }

    if (firstError && typeof firstError === 'object' && 'message' in firstError && typeof (firstError as { message?: unknown }).message === 'string' && (firstError as { message: string }).message.length > 0) {
        return (firstError as { message: string }).message;
    }

    return String(firstError);
}
