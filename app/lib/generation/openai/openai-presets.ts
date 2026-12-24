import toastr from '../../notifications.ts';
import { eventSource, event_types } from '../../events.ts';
import { getRequestHeaders } from '../../request-context.ts';
import { removeRetiredExamplePrompts } from '../presets/PromptManager.ts';
import { forceCharacterEditorTokenize } from '../ui-ports.ts';
import { SECRET_KEYS } from '../secrets.ts';
import { download, getFileText, getSanitizedFilename } from '../../utils/index.ts';
import { t } from '../../i18n/runtime.ts';
import { isLegacyOpenAICompletionSource } from './openai-provider-capabilities.ts';
import { saveSettingsDebounced, presetDialogs, chat_completion_sources, character_names_behavior, normalizeReasoningEffort, sensitiveFields, settingsToUpdate, default_settings, oai_settings } from './openai-context.ts';
import { reconnectOpenAi } from './openai-connection.ts';

export let openai_setting_names: any;

export let openai_settings: any;

let openai_setting_revisions: Record<string, any> = {};

// Installed once from the cached workspace bundle when the prompt panel mounts.
// The state objects remain owned here and can be replaced during settings load.
let presetService: any;

export function installOpenAIPresetService(factory: any) {
    if (presetService) return presetService;
    presetService = factory({
        read: () => ({ settings: oai_settings, presets: openai_settings ?? [], names: openai_setting_names ?? {} }),
        fields: Object.fromEntries(Object.entries(settingsToUpdate).map(([key, [, field]]) => [key, field])),
        secretKeys: Object.values(SECRET_KEYS),
        defaults: default_settings,
        sanitizeName: getSanitizedFilename,
        persist: async (name: any, preset: any) => {
            const response = await fetch('/api/presets/save', {
                method: 'POST', headers: getRequestHeaders(),
                body: JSON.stringify({ apiId: 'openai', name, preset, expectedRevision: openai_setting_revisions[name] ?? (Object.hasOwn(openai_setting_names ?? {}, name) ? undefined : 0) }),
            });
            if (!response.ok) {
                if (response.status === 409) throw new Error('预设保存冲突（HTTP 409）：此预设已在其他会话中修改，请重新加载后再保存。');
                throw new Error(`Failed to save preset (HTTP ${response.status})`);
            }
            const result = await response.json();
            openai_setting_revisions[result.name] = result.revision;
            return result.name;
        },
        remove: async (name: any) => {
            const response = await fetch('/api/presets/delete', {
                method: 'POST', headers: getRequestHeaders(),
                body: JSON.stringify({ apiId: 'openai', name, expectedRevision: openai_setting_revisions[name] }),
            });
            if (response.status === 409) throw new Error('预设删除冲突（HTTP 409）：此预设已在其他会话中修改，请重新加载后再删除。');
            if (!response.ok) throw new Error('Failed to delete preset');
            delete openai_setting_revisions[name];
        },
        emit: async (event: any, payload: any) => {
            if (event === 'before') {
                await eventSource.emit(event_types.OAI_PRESET_CHANGED_BEFORE, {
                    ...payload, settingsToUpdate, settings: oai_settings, savePreset: saveOpenAIPreset,
                });
            } else if (event === 'after') {
                await eventSource.emit(event_types.OAI_PRESET_CHANGED_AFTER);
            } else if (event === 'saveAfter') {
                await eventSource.emit(event_types.OAI_PRESET_CHANGED_AFTER);
            } else if (event === 'renameBefore' || event === 'renamed') {
                await eventSource.emit(event === 'renameBefore' ? event_types.PRESET_RENAMED_BEFORE : event_types.PRESET_RENAMED, { apiId: 'openai', ...payload });
            } else if (event === 'deleted') {
                await eventSource.emit(event_types.PRESET_DELETED, { apiId: 'openai', name: payload });
            } else {
                await eventSource.emit(event_types.PRESET_CHANGED, { apiId: 'openai', name: payload });
            }
        },
        changed: () => { saveSettingsDebounced(); },
        normalize: (value: any) => { migrateChatCompletionSettings(value); return value; },
        afterApply: () => {
            void eventSource.emit(event_types.CHATCOMPLETION_MODEL_CHANGED, oai_settings.openai_model);
            reconnectOpenAi();
        },
        confirmSwitch: async () => {
            if (!isOpenAIPresetDirty()) return 'discard';
            return presetDialogs.confirmSwitch();
        },
        askName: presetDialogs.askName,
        confirmDelete: presetDialogs.confirmDelete,
        restorePreset: async (name: any) => {
            const response = await fetch('/api/presets/restore', { method: 'POST', headers: getRequestHeaders(), body: JSON.stringify({ name, apiId: 'openai' }) });
            if (!response.ok) throw new Error('Failed to restore default preset');
            return response.json();
        },
        confirmRestore: presetDialogs.confirmRestore,
        importFile: (file: any) => importOpenAIPreset(file),
        exportFile: () => onExportPresetClick(),
    });
    return presetService;
}

export function refreshOpenAIPresetService() {
    presetService?.refresh();
}

export function getOpenAIPresetService() {
    if (!presetService) throw new Error('Preset service is not installed');
    return presetService;
}

/**
 * Migrate old Chat Completion settings to new format.
 * @param {ChatCompletionSettings} settings Settings to migrate
 */
function migrateChatCompletionSettings(settings: any) {
    removeRetiredExamplePrompts(settings);
    delete settings.max_context_unlocked;
    delete settings.custom_prompt_post_processing;
    delete settings.function_calling;
    delete settings.tool_call_recurse_limit;

    const migrateMap = [
        { oldKey: 'names_in_completion', oldValue: true, newKey: 'names_behavior', newValue: character_names_behavior.COMPLETION },

        { oldKey: 'image_inlining', oldValue: false, newKey: 'media_inlining', newValue: false },
        { oldKey: 'image_inlining', oldValue: true, newKey: 'media_inlining', newValue: true },
        { oldKey: 'video_inlining', oldValue: true, newKey: 'media_inlining', newValue: true },
        { oldKey: 'audio_inlining', oldValue: true, newKey: 'media_inlining', newValue: true },

    ];

    for (const migration of migrateMap) {
        if (Object.hasOwn(settings, migration.oldKey)) {
            const shouldMigrate = (migration.oldValue as any) instanceof RegExp
                ? ((migration.oldValue as unknown) as RegExp).test(settings[migration.oldKey])
                : settings[migration.oldKey] === migration.oldValue;
            if (shouldMigrate) {
                settings[migration.newKey] = migration.newValue;
            }
            if (migration.oldKey !== migration.newKey) {
                delete settings[migration.oldKey];
            }
        }
    }

    if (isLegacyOpenAICompletionSource(settings.chat_completion_source)) {
        settings.chat_completion_source = chat_completion_sources.OPENAI;
    }

    // Migrate custom_model to openai_model when custom source was merged into openai
    if (Object.hasOwn(settings, 'custom_model') && settings.custom_model && (!settings.openai_model || settings.openai_model === default_settings.openai_model)) {
        settings.openai_model = settings.custom_model;
    }

    // Provider contract cleanup: one URL, one key, one model, one fallback model.
    // Fold the retired reverse-proxy endpoint into the sole URL field when it is empty.
    if (settings.reverse_proxy && !settings.custom_url) {
        settings.custom_url = settings.reverse_proxy;
    }
    // A fallback explicitly switched off must not resurrect under
    // "model set = enabled" semantics; a missing flag means the new contract.
    if (settings.fallback_provider_enabled === false) {
        delete settings.fallback_provider_model;
    }
    for (const key of [
        'reverse_proxy',
        'proxy_password',
        'custom_include_body',
        'custom_exclude_body',
        'custom_include_headers',
        'fallback_provider_enabled',
        'fallback_provider_base_url',
        'bind_preset_to_connection',
        'new_example_chat_prompt',
    ]) {
        delete settings[key];
    }

    settings.reasoning_effort = normalizeReasoningEffort(settings.reasoning_effort);
}

/**
 * Load OpenAI settings from backend data
 * @param {any} data Settings data from backend
 * @param {ChatCompletionSettings} settings Saved settings from backend
 */
export function loadOpenAISettings(data: any, settings: any) {
    const previousModel = oai_settings.openai_model;
    openai_setting_names = data.openai_setting_names;
    openai_setting_revisions = { ...data.openai_setting_revisions };
    openai_settings = data.openai_settings;
    openai_settings.forEach(function (item: any, i: any) {
        openai_settings[i] = JSON.parse(item);
        migrateChatCompletionSettings(openai_settings[i]);
    });

    const settingNames: Record<string, any> = {};
    openai_setting_names.forEach(function (item: any, i: any) {
        settingNames[item] = i;
    });
    openai_setting_names = settingNames;

    migrateChatCompletionSettings(settings);

    for (const key of Object.keys(default_settings)) {
        oai_settings[key] = settings[key] ?? (default_settings as Record<string, any>)[key];
    }

    // Provider form is React-owned; loading settings still needs the side
    // effects the retired #chat_completion_source change handler produced.
    if (oai_settings.openai_model !== previousModel) {
        void eventSource.emit(event_types.CHATCOMPLETION_MODEL_CHANGED, oai_settings.openai_model);
    }
    forceCharacterEditorTokenize();
    reconnectOpenAi();
    refreshOpenAIPresetService();
}

/**
 * Get OpenAI preset body from settings
 * @param {ChatCompletionSettings} settings The settings object
 * @returns {Object} The preset body object
 */
export function getChatCompletionPreset(settings = oai_settings) {
    const presetBody: Record<string, any> = {};
    for (const [presetKey, [, settingsKey]] of Object.entries(settingsToUpdate)) {
        presetBody[presetKey] = settings[settingsKey];
    }
    return structuredClone(presetBody);
}

/**
 * Stable value signature for preset comparison: object key order is
 * irrelevant, array order is significant.
 * @param {*} value
 * @returns {string}
 */
function presetValueSignature(value: any) {
    return JSON.stringify(value, (_key, item) => {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
            return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)));
        }
        return item;
    });
}

/**
 * Whether the live settings differ from the stored body of the currently
 * selected preset. Keys missing from the stored preset (fields added after
 * the preset was saved) don't count as dirty — loading can no longer tell
 * them apart from untouched new defaults.
 * @returns {boolean}
 */
export function isOpenAIPresetDirty() {
    const index = openai_setting_names?.[oai_settings.preset_settings_openai];
    const preset = openai_settings?.[index];
    if (!preset) {
        return false;
    }
    const current = getChatCompletionPreset(oai_settings);
    return Object.entries(current).some(([key, value]) =>
        Object.hasOwn(preset, key) && presetValueSignature(value) !== presetValueSignature(preset[key]));
}

/**
 * Persist a settings preset with the given name
 *
 * @param {string} name - Name of the preset
 * @param {ChatCompletionSettings} settings The settings object
 * @param {boolean} triggerUi Whether the change event of preset UI element should be emitted
 * @returns {Promise<void>}
 */
export async function saveOpenAIPreset(name: any, settings: any, triggerUi = true) {
    const service = getOpenAIPresetService();
    const presetBody = { ...service.getPresetBody(), ...getChatCompletionPreset(settings) };
    const saved = await service.save(name, presetBody, { select: false });
    if (triggerUi) await service.select(saved);
}

async function importOpenAIPreset(file: any) {
    if (!file) {
        return;
    }

    const name = file.name.replace(/\.[^/.]+$/, '');
    const importedFile = await getFileText(file);
    let presetBody;


    try {
        presetBody = JSON.parse(importedFile);
    } catch {
        toastr.error(t`Invalid file`);
        return;
    }

    const fields = sensitiveFields.filter(field => presetBody[field]);
    const shouldConfirm = fields.length > 0;

    if (shouldConfirm) {
        const choice = await presetDialogs.confirmSensitiveFields('import', presetBody, fields);
        if (choice === null) return;
        if (choice === 'remove') {
            sensitiveFields.forEach(field => delete presetBody[field]);
        }
    }

    if (name in openai_setting_names) {
        const confirm = await presetDialogs.confirmOverwrite();

        if (!confirm) {
            return;
        }
    }

    await eventSource.emit(event_types.OAI_PRESET_IMPORT_READY, { data: presetBody, presetName: name });

    migrateChatCompletionSettings(presetBody);

    const service = getOpenAIPresetService();
    const saved = await service.save(name, presetBody, { select: false });
    await service.select(saved);
}

async function onExportPresetClick() {
    if (!oai_settings.preset_settings_openai) {
        toastr.error(t`No preset selected`);
        return;
    }

    const preset = structuredClone(openai_settings[openai_setting_names[oai_settings.preset_settings_openai]]);
    migrateChatCompletionSettings(preset);
    for (const key of Object.values(SECRET_KEYS)) delete preset[key];

    const fields = sensitiveFields.filter(field => preset[field]);
    if (fields.length > 0) {
        const choice = await presetDialogs.confirmSensitiveFields('export', preset, fields);
        if (choice === null) return;
        if (choice === 'remove') {
            sensitiveFields.forEach(field => delete preset[field]);
        }
    }

    const includeConnectionData = await presetDialogs.chooseConnectionData();
    if (includeConnectionData === null) return;
    if (!includeConnectionData) {
        for (const [, [, settingName, , isConnection]] of Object.entries(settingsToUpdate)) {
            if (isConnection) {
                delete preset[settingName];
            }
        }
    }

    await eventSource.emit(event_types.OAI_PRESET_EXPORT_READY, preset);
    const presetJsonString = JSON.stringify(preset, null, 4);
    const presetFileName = `${oai_settings.preset_settings_openai}.json`;
    download(presetJsonString, presetFileName, 'application/json');
}

/**
 * Deletes the currently active OpenAI preset on the server and selects the
 * first remaining preset, if any. UI-free entry point shared by the retired
 * drawer handler and the workspace prompt panel.
 * @returns {Promise<void>}
 */
export async function deleteOpenAIPreset() {
    await getOpenAIPresetService().delete();
}

/**
 * Applies a saved OpenAI preset by name. UI-free entry point: the retired
 * preset drawer read the name from a select element, while the workspace
 * prompt panel passes it explicitly.
 * @param {string} presetName Preset name to apply
 * @returns {void}
 */
export function applyOpenAIPreset(presetName: any) {
    void getOpenAIPresetService().select(presetName).catch((error: any) => { console.error(error); toastr.error(String(error)); });
}
