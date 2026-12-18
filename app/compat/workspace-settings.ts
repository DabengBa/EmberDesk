// Native entry for the classic browser shell. Owns settings/connection state;
// `public/script.js` composes it with the existing classic side-effect modules.
import { createBackgroundSettingsController } from '../lib/settings/background';
import { createWorkspaceSettingsLifecycle, type SettingsLifecyclePorts } from '../lib/settings/lifecycle';
import { installSharedSettingsSave } from '../lib/settings/save-entry';
import { createWorkspaceShellPanelResult, getInstalledWorkspaceDrawerService, workspaceChildSlotHostIds } from '../lib/workspace-drawer-domain';
import { chat_metadata } from '../stores/chat-store';
import type { RuntimePort } from './runtime-port';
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
export { changeMainApi, publishOnlineStatus } from '../lib/settings/connection';
export { createGenerationParamsController } from '../lib/settings/generation-params';
export { createSettingsWriteOwner } from '../lib/settings-write-owner';
export { installSharedSettingsSave, requestSettingsSave, resetSharedSettingsSave } from '../lib/settings/save-entry';
export { accountStorage } from '../lib/account-storage';
export { createRuntimeSettingsPersistence, withStrictSettingsSaveFailureHandler } from '../lib/settings/runtime-settings-persistence';

let lifecycle: ReturnType<typeof createWorkspaceSettingsLifecycle> | undefined;

export function installWorkspaceSettingsLifecycle(ports: SettingsLifecyclePorts) {
    lifecycle ??= createWorkspaceSettingsLifecycle(ports);
    installSharedSettingsSave(lifecycle.saveSettingsDebounced);
    return lifecycle;
}

export function getInstalledWorkspaceSettingsLifecycle() {
    if (!lifecycle) throw new Error('Workspace settings lifecycle has not been installed');
    return lifecycle;
}

let drawerSnapshot: { runtime: RuntimePort; initialTab: string | null } | null = null;
let settingsDrawerRuntime: RuntimePort | undefined;
const drawerListeners = new Set<() => void>();

export function installWorkspaceSettingsDrawerRuntime(runtime: RuntimePort) {
    settingsDrawerRuntime = runtime;
}

export function getWorkspaceSettingsDrawerSnapshot() {
    return drawerSnapshot;
}

export function subscribeWorkspaceSettingsDrawer(listener: () => void) {
    drawerListeners.add(listener);
    return () => { drawerListeners.delete(listener); };
}

export async function openWorkspaceSettingsDrawer({ preserveOpenDrawers = false, initialTab = null }: { preserveOpenDrawers?: boolean; initialTab?: string | null } = {}) {
    const runtime = settingsDrawerRuntime;
    if (!runtime) throw new Error('Workspace settings drawer runtime is not installed');
    const drawer = getInstalledWorkspaceDrawerService();
    if (!drawer) throw new Error('Workspace drawer service is not installed');
    await drawer.waitForOpen();
    await drawer.open(workspaceChildSlotHostIds.settings, { preserveOpenDrawers });
    await drawer.waitForOpen();
    drawerSnapshot = { runtime, initialTab: typeof initialTab === 'string' ? initialTab : null };
    drawerListeners.forEach(listener => listener());
    return createWorkspaceShellPanelResult('settings', { kind: 'settings', mounted: true, status: 'success' });
}

const background = createBackgroundSettingsController();
export const getBackgroundSettings = background.getSettings;

export function refreshWorkspaceBackground(): void {
    background.apply(chat_metadata);
}

export function loadBackgroundSettings(settings: { background?: unknown } | undefined) {
    const value = background.load(settings?.background);
    refreshWorkspaceBackground();
    return value;
}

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
