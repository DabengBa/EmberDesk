import toastr from '../notifications.ts';
import { stopGeneration, sendTextareaMessage } from '../generation/facade.ts';
import {
    getBackgroundSettings,
    installWorkspaceSettingsDrawerRuntime,
    loadBackgroundSettings,
    createGenerationParamsController,
    installWorkspaceSettingsLifecycle,
    createSettingsWriteOwner,
    createRuntimeSettingsPersistence,
    getWorkspaceSettingsOwner,
    publishOnlineStatus,
    settings,
    settingsReady,
    main_api,
    setMainApi,
} from './workspace-settings.ts';
import { getWorldInfoSettings, setWorldInfoSettings, world_names } from '../world-info/world-info.ts';
import { loadPowerUserSettings, power_user, forceCharacterEditorTokenize, applyPowerUserSettings, DEFAULT_CONTEXT, INERT_INSTRUCT } from './power-user.ts';
import {
    setupChatCompletionPromptManager,
    loadOpenAISettings,
    oai_settings,
    connectProviderConnection,
    testProviderConnection,
    refreshOpenAIPresetService,
    amount_gen,
    max_context,
    setAmountGen,
    setMaxContext,
} from '../generation/openai/openai.ts';
import { debounce, download, cancelDebounce } from '../utils/index.ts';
import { DEFAULT_SAVE_EDIT_TIMEOUT } from '../constants.ts';
import { feature_settings } from './feature-settings.ts';
import { tag_map, tags, loadTagsSettings, getTagKeyForEntity } from '../tags/index.ts';
import { t } from '../i18n/runtime.ts';
import { resolvePersistedCurrentVersion, resolveStartupSettingsPlan } from '../startup-helpers.ts';
import { setSelectedWorldInfo } from '../world-info/world-info-state.ts';
import { beginSettingsSaveSnapshot, finishSettingsSaveSnapshot } from '../characters/sort-save-guard.ts';
import { initMacros } from '../macros/legacy-macros.ts';
import { registerMacrosShellContext } from '../macros/shell-context.ts';
import { setUserControls } from '../user.ts';
import { validateDisabledSamplers } from '../generation/presets/samplerSelect.ts';
import { AbortReason } from '../utils/AbortReason.ts';
import { getComposerSnapshot } from '../../stores/composer-store.ts';
import { characters, name2, this_chid } from '../characters/workspace-characters.ts';
import { streamingProcessor } from '../generation/shared-state-runtime.ts';
import {
    addGlobalVariable, addLocalVariable, decrementGlobalVariable, decrementLocalVariable,
    deleteGlobalVariable, deleteLocalVariable, existsGlobalVariable, existsLocalVariable,
    getGlobalVariable, getLocalVariable, incrementGlobalVariable, incrementLocalVariable,
    setGlobalVariable, setLocalVariable,
} from '../generation/variables.ts';
import { accountStorage } from '../account-storage.ts';
import { event_types, eventSource } from '../events.ts';
import { compressRequest, setRequestCompressionConfig } from '../generation/request-compression.ts';
import { loadEarlierChatMessages } from '../chat/chat-ops-service.ts';
import { withWorkspaceTabHeader } from '../realtime/workspace-realtime.ts';
import { fetchWithCsrfRecovery, getRequestHeaders } from '../request-context.ts';
import { createReactRuntimeProvider, type RuntimeContextLike } from './react-runtime-provider.ts';
import type { SaveSettingsOptions } from './runtime-settings-persistence.ts';
import { mountReactMainChatMessageListPanel } from '../../components/main-chat/main-chat-runtime.ts';
import { measureStartupStage } from '../workspace-perf-hooks.ts';
import { deferredStartup } from '../workspace-startup-state.ts';
import { writeSelectedButton, active_character, writeActiveCharacter } from '../characters/lifecycle-ports.ts';
import { generationCaller } from '../generation/runtime.ts';
import { toSafeString } from '../utils/string.ts';

const macroVariables = {
    local: {
        get: getLocalVariable,
        set: setLocalVariable,
        del: deleteLocalVariable,
        add: addLocalVariable,
        inc: incrementLocalVariable,
        dec: decrementLocalVariable,
        has: existsLocalVariable,
    },
    global: {
        get: getGlobalVariable,
        set: setGlobalVariable,
        del: deleteGlobalVariable,
        add: addGlobalVariable,
        inc: incrementGlobalVariable,
        dec: decrementGlobalVariable,
        has: existsGlobalVariable,
    },
};

registerMacrosShellContext({ DEFAULT_CONTEXT, INERT_INSTRUCT, getContext: () => ({ variables: macroVariables }), feature_settings });

const settingsOwner = getWorkspaceSettingsOwner();

const runtimeSettingsConflict = createSettingsWriteOwner();

const reactRuntimePort = createReactRuntimeProvider({
    getContext: () => ({
        chatId: this_chid !== undefined ? characters[Number(this_chid)]?.chat : undefined,
        characterId: this_chid,
        name2,
        streamingProcessor: streamingProcessor as RuntimeContextLike['streamingProcessor'],
        providerStatus: settingsOwner.getOnlineStatus(),
        chatCompletionSettings: oai_settings,
        powerUserSettings: power_user,
        featureSettings: feature_settings,
    }),
    eventSource,
    eventTypes: event_types,
    commands: {
        settingsWriteOwner: runtimeSettingsConflict,
        submitMessage: input => sendTextareaMessage({ ...getComposerSnapshot(), value: String(input ?? '') }),
        stopGeneration: () => stopGeneration(),
        loadEarlier: anchorId => {
            const numericAnchorId = Number(anchorId);
            return loadEarlierChatMessages(
                Number.isInteger(numericAnchorId) && numericAnchorId >= 0 ? numericAnchorId : null,
            );
        },
        saveSettings: (savedDoc, baseline, revision, editedPaths) => runtimeSettingsPersistence.publishForm(savedDoc, revision, editedPaths, canApply => {
            // A response already in flight may arrive after a runtime conflict.
            // Do not let it replace any of the still-unreconciled local values.
            if (runtimeSettingsConflict.hasConflict()) return;
            const runtimeTargets: Record<string, Record<string, any>> = {
                chatCompletionSettings: oai_settings,
                powerUserSettings: power_user,
                featureSettings: feature_settings,
            };
            const mappings: Array<[string, string]> = [
                ['chatCompletionSettings', 'oai_settings'],
                ['powerUserSettings', 'power_user'],
                ['featureSettings', 'feature_settings'],
            ];

            for (const [runtimeKey, settingsKey] of mappings) {
                const runtimeSettings = runtimeTargets[runtimeKey];
                const savedSettings = savedDoc?.[settingsKey];
                if (
                    runtimeSettings
                    && typeof runtimeSettings === 'object'
                    && savedSettings
                    && typeof savedSettings === 'object'
                ) {
                    const previousModel = runtimeKey === 'chatCompletionSettings'
                        ? runtimeSettings.openai_model
                        : undefined;
                    // React-owned power_user fields carry legacy DOM-change side
                    // effects (the retired Advanced Formatting drawer used to run
                    // them on input). Diff them here so a React save applies the
                    // same live behavior.
                    const previousTokenizer = runtimeKey === 'powerUserSettings'
                        ? runtimeSettings.tokenizer
                        : undefined;
                    if (runtimeKey === 'powerUserSettings') {
                        // These lists are owned by the character editor, not the
                        // Settings form. Its saved snapshot may predate a revoke.
                        const otherSettings = { ...savedSettings };
                        delete otherSettings.external_media_allowed_overrides;
                        delete otherSettings.external_media_forbidden_overrides;
                        delete otherSettings.external_media_authorization_canonical_ids;
                        for (const [key, value] of Object.entries(otherSettings)) {
                            if (canApply([settingsKey, key]) && (!baseline || JSON.stringify(runtimeSettings[key]) === JSON.stringify(baseline[settingsKey]?.[key]))) runtimeSettings[key] = value;
                        }
                    } else {
                        for (const [key, value] of Object.entries(savedSettings)) {
                            if (canApply([settingsKey, key]) && (!baseline || JSON.stringify(runtimeSettings[key]) === JSON.stringify(baseline[settingsKey]?.[key]))) runtimeSettings[key] = value;
                        }
                    }
                    if (runtimeKey === 'chatCompletionSettings'
                        && previousModel !== undefined
                        && runtimeSettings.openai_model !== previousModel) {
                        void eventSource.emit(event_types.CHATCOMPLETION_MODEL_CHANGED, runtimeSettings.openai_model);
                    }
                    if (previousTokenizer !== undefined && runtimeSettings.tokenizer !== previousTokenizer) {
                        forceCharacterEditorTokenize();
                    }
                }
            }
            refreshOpenAIPresetService();
        }),
        hasSettingsConflict: () => runtimeSettingsConflict.hasConflict(),
        getSettingsConflictRows: () => runtimeSettingsPersistence.conflictRows(),
        resolveSettingsConflict: choices => runtimeSettingsPersistence.resolveConflict(choices),
        downloadSettingsRecovery: () => {
            const snapshot = runtimeSettingsPersistence.recoveryDocument();
            download(JSON.stringify(snapshot, null, 2), 'emberdesk-unsaved-settings.json', 'application/json');
        },
        connectProvider: input => connectProviderConnection(input),
        testProviderConnection: input => testProviderConnection(input),
    },
});

export function installSettingsDrawer(): void {
    installWorkspaceSettingsDrawerRuntime(reactRuntimePort);
}

export { DEFAULT_SAVE_EDIT_TIMEOUT } from '../constants.ts';

export let saveSettingsDebounced: (...args: any[]) => void;

/**
 * Pings the STserver to check if it is reachable.
 */
export async function pingServer(): Promise<boolean> {
    try {
        const result = await fetch('api/ping', {
            method: 'POST',
            headers: getRequestHeaders({ omitContentType: true }),
        });

        if (!result.ok) {
            return false;
        }

        return true;
    } catch (error) {
        console.error('Error pinging server', error);
        return false;
    }
}

export function cancelStatusCheck(reason = 'Manually cancelled status check'): void {
    settingsLifecycle.cancelStatusCheck(new AbortReason(reason));
}

/**
 * Sets the currently active character
 */
export function setActiveCharacter(entityOrKey?: unknown): void {
    settingsLifecycle.setActiveCharacter(entityOrKey);
}

/**
 * Sets the API connection status of the application
 */
export function setOnlineStatus(value: string): void {
    publishOnlineStatus(value, () => { void mountReactMainChatMessageListPanel(); }, status => {
        eventSource.emitAndWait(event_types.ONLINE_STATUS_CHANGED, status);
    });
}

export function changeMainAPI(api: string | null = null) {
    return settingsLifecycle.changeMainAPI(api);
}

function requestSettings(): Promise<Response> {
    return fetch('/api/settings/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({}),
        cache: 'no-cache',
    });
}

const runtimeSettingsPersistence = createRuntimeSettingsPersistence({
    conflict: runtimeSettingsConflict,
    isReady: () => settingsReady,
    schedule: (...args) => saveSettingsDebounced(...args),
    isResponseCustomized: () => generationCaller.TempResponseLength.isCustomized(),
    restoreResponse: () => generationCaller.TempResponseLength.restore(null),
    version: () => deferredStartup.version(),
    ensureVersion: () => deferredStartup.ensureVersion(),
    persistedCurrentVersion: () => resolvePersistedCurrentVersion({ currentVersion: deferredStartup.version(), settingsVersion: (settings as Record<string, any>)?.currentVersion ?? null }),
    accountStorage: () => accountStorage.getState(), activeCharacter: () => active_character,
    amountGen: () => amount_gen, maxContext: () => max_context, mainApi: () => main_api,
    worldInfoSettings: () => getWorldInfoSettings(), powerUser: () => power_user,
    featureSettings: () => feature_settings, tags: () => tags, tagMap: () => tag_map,
    oaiSettings: () => oai_settings, background: getBackgroundSettings,
    getRevision: runtimeSettingsConflict.getRevision,
    setRevision: runtimeSettingsConflict.observeRevision,
    setDocument: value => settingsOwner.setSettings(value),
    beginSnapshot: beginSettingsSaveSnapshot,
    finishSnapshot: finishSettingsSaveSnapshot,
    compress: compressRequest,
    headers: getRequestHeaders,
    post: request => fetchWithCsrfRecovery('/api/settings/save', {
        ...request,
        headers: withWorkspaceTabHeader(request?.headers as Record<string, string> | undefined),
    }),
    fetchLatest: async () => {
        const response = await requestSettings();
        if (!response.ok) throw new Error('Failed to load current settings');
        const data = await response.json();
        const { settings: document } = resolveStartupSettingsPlan({ data });
        if (!document || !Number.isSafeInteger(data.settings_revision)) throw new Error('Current settings response is missing its revision');
        return { document, revision: data.settings_revision };
    },
    applyResolution: changes => settingsLifecycle.applyResolvedRuntimeSettings(changes as any),
    onConflict: (() => {
        let toast: any;
        return (notify: boolean) => {
            window.dispatchEvent(new Event('emberdesk:runtime-settings-conflict'));
            if (notify) {
                toast = toastr.warning(t`Open Settings to choose which values to keep.`, t`Settings conflict`, { timeOut: 0, extendedTimeOut: 0, closeButton: true });
            } else if (!runtimeSettingsConflict.hasConflict() && toast) {
                toastr.clear(toast, { force: true });
                toast = undefined;
            }
        };
    })(),
    onError: () => toastr.error(t`Check the server connection and reload the page to prevent data loss.`, t`Settings could not be saved`),
    emitUpdated: () => eventSource.emit(event_types.SETTINGS_UPDATED),
});

function buildRuntimeSettingsPayload() {
    return runtimeSettingsPersistence.buildRuntimeSettingsPayload();
}

export async function saveSettings(loopCounter = 0, options?: SaveSettingsOptions): Promise<void> {
    return runtimeSettingsPersistence.saveSettings(loopCounter, options);
}

export const setGenerationParamsFromPreset = createGenerationParamsController({
    document, setAmountGen, setMaxContext,
    getAmountGen: () => amount_gen,
    getMaxContext: () => max_context,
});

const settingsLifecycle = installWorkspaceSettingsLifecycle({
    resolution: {
        getOaiSettings: () => oai_settings,
        getPowerUser: () => power_user,
        getFeatureSettings: () => feature_settings,
        getAccountStorageState: () => accountStorage.getState(),
        getWorldInfoSettings: () => getWorldInfoSettings(),
        getBackgroundSettings,
        getTags: () => tags,
        getTagMap: () => structuredClone(tag_map),
        getAmountGen: () => amount_gen,
        getMaxContext: () => max_context,
        replaceAccountStorage: state => accountStorage.replaceState(state as Record<string, string> | null | undefined),
        loadTagsSettings,
        loadBackgroundSettings,
        setSelectedWorldInfo: value => setSelectedWorldInfo(value),
        setWorldInfoSettings: (settingsObj, data) => setWorldInfoSettings(settingsObj, data),
        applyPowerUserSettings,
        refreshOpenAIPresetService,
        forceCharacterEditorTokenize,
        emit: (event, value) => eventSource.emit(event, value),
        setGenerationParamsFromPreset: preset => setGenerationParamsFromPreset(preset),
        chatCompletionModelChangedEvent: event_types.CHATCOMPLETION_MODEL_CHANGED,
        worldNames: world_names,
    },
    owner: settingsOwner,
    conflict: runtimeSettingsConflict,
    getPersistence: () => runtimeSettingsPersistence,
    fetchSettings: requestSettings,
    resolveStartupSettingsPlan: input => resolveStartupSettingsPlan(input as { data?: { result?: string; settings?: unknown } | null }),
    document,
    debounce,
    cancelDebounce,
    saveEditTimeout: DEFAULT_SAVE_EDIT_TIMEOUT,
    measureStartupStage,
    startup: {
        initAccountStorage: value => accountStorage.init(value as Record<string, string> | null | undefined),
        setUserControls,
        dispatchRecoveryDraftsChanged: () => window.dispatchEvent(new Event('emberdesk:recovery-drafts-changed')),
        setRequestCompressionConfig,
        emitBefore: value => eventSource.emit(event_types.SETTINGS_LOADED_BEFORE, value),
        setAmountGen, setMaxContext, loadOpenAISettings, loadPowerUserSettings,
        applyPowerUserSettings, loadTagsSettings, loadBackgroundSettings,
        emitAfter: value => eventSource.emit(event_types.SETTINGS_LOADED_AFTER, value),
        getAmountGen: () => amount_gen,
        getMaxContext: () => max_context,
        setGenerationParamsFromPreset: preset => setGenerationParamsFromPreset(preset),
        setMainApi,
        changeMainAPI,
        getTagKeyForEntity,
        readTabActiveCharacter: () => settingsLifecycle.readTabActiveCharacter(),
        setActiveCharacter: value => { writeActiveCharacter(toSafeString(value ?? '')); },
        setWorldInfoSettings,
        setSelectedButton: value => { writeSelectedButton(toSafeString(value ?? '')); },
        initMacros,
        assignFeatureSettings: value => Object.assign(feature_settings, value),
    },
    afterStartupSettings: async () => {
        deferredStartup.configure();
        await validateDisabledSamplers();
    },
    emitSettingsLoaded: () => eventSource.emit(event_types.SETTINGS_LOADED),

    setOnlineStatus: value => setOnlineStatus(value),
    validateDisabledSamplers,
    setupChatCompletionPromptManager,
    forceCharacterEditorTokenize,
    oaiSettings: oai_settings,
});

export function installSettingsLifecycle(): void {
    saveSettingsDebounced = settingsLifecycle.saveSettingsDebounced;
}

export {
    buildRuntimeSettingsPayload,
    settingsOwner,
    runtimeSettingsConflict,
    reactRuntimePort,
    settingsLifecycle,
};

// Shared runtime re-exports consumed by workspace bootstrap.
export {
    feature_settings,
    saveMetadataDebounced,
    UNSET_VALUE,
    writeExtensionField,
    writeExtensionFieldBulk,
} from './feature-settings.ts';
export { power_user, registerDebugFunction, forceCharacterEditorTokenize } from './power-user.ts';
export { hideLoader, showLoader } from '../dom/loader.ts';
export { callGenericPopup, Popup, POPUP_RESULT, POPUP_TYPE } from '../dialogs/popup.ts';
export { humanizedDateTime, isMobile, shouldSendOnEnter } from '../dom/RossAscends-mods.ts';
export { importFromExternalUrl } from '../utils/utils.ts';
