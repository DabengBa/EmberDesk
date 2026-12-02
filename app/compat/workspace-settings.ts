// Native entry for the classic browser shell. Owns settings/connection state;
// `public/script.js` composes it with the existing classic side-effect modules.
import {
    createWorkspaceSettingsOwner,
    DEFAULT_BACKGROUND_SETTINGS,
    getWorkspaceSettingsOwner,
    normalizeBackgroundSettings,
    resolveActiveBackgroundUrl,
    resetWorkspaceSettingsStore,
    resetWorkspaceSettingsOwner,
} from '../stores/workspace-settings-store';

export {
    createWorkspaceSettingsOwner,
    DEFAULT_BACKGROUND_SETTINGS,
    getWorkspaceSettingsOwner,
    normalizeBackgroundSettings,
    resolveActiveBackgroundUrl,
    resetWorkspaceSettingsStore,
    resetWorkspaceSettingsOwner,
};

export { createBackgroundSettingsController } from '../lib/settings/background';
export { changeMainApi } from '../lib/settings/connection';
export { createGenerationParamsController } from '../lib/settings/generation-params';
export { createWorkspaceSettingsLifecycle } from '../lib/settings/lifecycle';
export { createRuntimeSettingsPersistence, withStrictSettingsSaveFailureHandler } from '../lib/settings/runtime-settings-persistence';

// Read-only live bindings for classic ES modules. Their values are projected
// from the store; all mutations go through the settings owner.
const owner = getWorkspaceSettingsOwner();
export let main_api = owner.getMainApi();
export let settings = owner.getSettings();
export let settingsReady = owner.isSettingsReady();
export let online_status = owner.getOnlineStatus();
export let abortStatusCheck = owner.getAbortStatusCheck();
export const setMainApi = owner.setMainApi;
owner.subscribe(state => {
    main_api = state.mainApi;
    settings = state.settings;
    settingsReady = state.settingsReady;
    online_status = state.onlineStatus;
    abortStatusCheck = state.abortStatusCheck;
});
