import type { WorkspaceSettingsOwner } from '../../stores/workspace-settings-store';
import { changeMainApi } from './connection';

export interface SettingsWriteOwnerPort {
    observeRevision(value: unknown): boolean;
    getRevision(): number | null | undefined;
    hasConflict(): boolean;
    runWrite<T>(write: () => Promise<T>): Promise<T>;
}

export interface SettingsPersistencePort {
    initialize(document: unknown, revision: number | null | undefined): void;
    buildRuntimeSettingsPayload(): unknown;
    saveSettings(loopCounter?: number, options?: unknown): Promise<unknown>;
    syncRemoteCanonical(document: unknown, revision: number): boolean;
}

export interface SettingsLifecyclePorts {
    owner: WorkspaceSettingsOwner;
    conflict: SettingsWriteOwnerPort;
    getPersistence(): SettingsPersistencePort;
    fetchSettings(): Promise<Response>;
    resolveStartupSettingsPlan(input: { data: unknown }): { hasSettings?: boolean; settings?: unknown };
    document: Document;
    debounce<TArgs extends unknown[]>(fn: (...args: TArgs) => void, timeout: number): (...args: TArgs) => void;
    measureStartupStage?<T>(name: string, action: () => Promise<T>): Promise<T>;
    saveEditTimeout: number;
    applyStartupSettings(settings: unknown, data: unknown): Promise<void>;
    afterStartupSettings(): Promise<void>;
    emitSettingsLoaded(settings: unknown): Promise<unknown> | unknown;

    setOnlineStatus(value: string): void;
    validateDisabledSamplers(): void;
    setupChatCompletionPromptManager(settings: unknown): void;
    forceCharacterEditorTokenize(): void;
    oaiSettings: unknown;

}

/**
 * Owns the settings lifecycle: startup fetch/apply, guarded saves, debounced
 * saves, remote revision sync and the connection command surfaces.
 * Classic side effects remain injected ports so ownership stays unambiguous.
 */
export function createWorkspaceSettingsLifecycle(ports: SettingsLifecyclePorts) {
    const { owner, conflict } = ports;
    let remoteSettingsSyncInFlight = false;

    function cancelStatusCheck(reason: unknown = 'Manually cancelled status check'): void {
        owner.replaceStatusCheck(reason);
        ports.setOnlineStatus('no_connection');
    }

    async function fetchStartupSettings(): Promise<unknown> {
        const response = await ports.fetchSettings();
        if (!response.ok) throw new Error(`Error getting settings: HTTP ${response.status}`);
        return response.json();
    }

    async function applyStartupSettingsCore(data: unknown): Promise<unknown> {
        const plan = ports.resolveStartupSettingsPlan({ data });
        const canonical = structuredClone(plan.settings ?? {});
        if (plan.hasSettings && plan.settings) {
            owner.setSettings(plan.settings);
            const record = data && typeof data === 'object' ? data as Record<string, unknown> : {};
            conflict.observeRevision(record.settings_revision);
            await ports.applyStartupSettings(plan.settings, data);
        }
        await ports.afterStartupSettings();
        ports.getPersistence().initialize(canonical, conflict.getRevision());
        owner.setSettingsReady(true);
        await ports.emitSettingsLoaded(plan.settings);
        return plan;
    }

    async function getSettings(): Promise<unknown> {
        const measure = ports.measureStartupStage ?? ((_name, action) => action());
        const data = await measure('getSettings.fetch', fetchStartupSettings);
        return measure('getSettings.applyCore', () => applyStartupSettingsCore(data));
    }

    function buildRuntimeSettingsPayload(): unknown {
        return ports.getPersistence().buildRuntimeSettingsPayload();
    }

    function saveSettings(loopCounter = 0, options?: unknown): Promise<unknown> {
        return ports.getPersistence().saveSettings(loopCounter, options);
    }

    const saveSettingsDebounced = ports.debounce((loopCounter?: number) => {
        void saveSettings(loopCounter ?? 0);
    }, ports.saveEditTimeout);

    async function syncRemoteSettingsRevision(targetRevision: unknown): Promise<void> {
        if (remoteSettingsSyncInFlight || conflict.hasConflict()) return;

        remoteSettingsSyncInFlight = true;
        try {
            await conflict.runWrite(async () => {
                if (conflict.hasConflict()) return;
                const now = conflict.getRevision();
                if (typeof targetRevision === 'number' && targetRevision <= (now ?? 0)) return;
                const response = await ports.fetchSettings();
                if (!response.ok) return;
                const data = await response.json();
                const revision = data && typeof data === 'object' ? (data as Record<string, unknown>).settings_revision : undefined;
                if (typeof revision !== 'number' || !Number.isSafeInteger(revision)) return;
                const plan = ports.resolveStartupSettingsPlan({ data });
                if (!plan.settings) return;
                ports.getPersistence().syncRemoteCanonical(plan.settings, revision);
            });
        } catch {
            // Remote settings sync is best-effort.
        } finally {
            remoteSettingsSyncInFlight = false;
        }
    }

    function changeMainAPI(api: string | null = null): void {
        changeMainApi({
            document: ports.document,
            getMainApi: owner.getMainApi,
            setMainApi: owner.setMainApi,
            setOnlineStatus: ports.setOnlineStatus,
            validateDisabledSamplers: ports.validateDisabledSamplers,
            setupChatCompletionPromptManager: ports.setupChatCompletionPromptManager,
            forceCharacterEditorTokenize: ports.forceCharacterEditorTokenize,
            oaiSettings: ports.oaiSettings,
        }, api);
    }

    return {
        getSettings,
        fetchStartupSettings,
        applyStartupSettingsCore,
        buildRuntimeSettingsPayload,
        saveSettings,
        saveSettingsDebounced,
        syncRemoteSettingsRevision,
        changeMainAPI,
        cancelStatusCheck,

    };
}
