import type { WorkspaceSettingsOwner } from '../../stores/workspace-settings-store';
import { setSettingsValue } from './document-changes';
import { changeMainApi } from './connection';
import { toSafeString } from '../utils/string.ts';

const TAB_ACTIVE_CHARACTER_STORAGE_KEY = 'emberdesk:tab-active-character';

function readTabActiveCharacter(): unknown {
    try {
        const value = globalThis.sessionStorage?.getItem(TAB_ACTIVE_CHARACTER_STORAGE_KEY);
        return value === null ? undefined : value;
    } catch {
        return undefined;
    }
}

function writeTabActiveCharacter(value: unknown): void {
    try {
        globalThis.sessionStorage?.setItem(TAB_ACTIVE_CHARACTER_STORAGE_KEY, value ? toSafeString(value) : '');
    } catch {
        // Ignore restricted sessionStorage access.
    }
}

interface SettingsWriteOwnerPort {
    observeRevision: (value: unknown) => boolean;
    getRevision(): number | null | undefined;
    hasConflict(): boolean;
    runWrite<T>(write: () => Promise<T>): Promise<T>;
}

export interface SettingsResolvedChange {
    path: [string] | [string, string];
    value: unknown;
}

interface SettingsResolutionPorts {
    getOaiSettings(): unknown;
    getPowerUser(): unknown;
    getFeatureSettings(): unknown;
    getAccountStorageState(): unknown;
    getWorldInfoSettings(): unknown;
    getBackgroundSettings(): unknown;
    getTags(): unknown;
    getTagMap(): unknown;
    getAmountGen(): unknown;
    getMaxContext(): unknown;
    replaceAccountStorage(state: unknown): unknown;
    loadTagsSettings(document: unknown): unknown;
    loadBackgroundSettings(document: unknown): unknown;
    setSelectedWorldInfo(value: unknown): unknown;
    setWorldInfoSettings(settings: unknown, data: unknown): unknown;
    applyPowerUserSettings(): unknown;
    refreshOpenAIPresetService(): unknown;
    forceCharacterEditorTokenize: () => unknown;
    emit(event: string, value?: unknown): unknown;
    setGenerationParamsFromPreset(preset: { genamt?: unknown; max_length?: unknown }): void;
    chatCompletionModelChangedEvent: string;
    worldNames: unknown;
}

interface SettingsPersistencePort {
    initialize(document: unknown, revision: number | null | undefined): void;
    buildRuntimeSettingsPayload(): unknown;
    saveSettings(loopCounter?: number, options?: unknown): Promise<unknown>;
    syncRemoteCanonical(document: unknown, revision: number): boolean;
}

interface SettingsStartupPorts {
    getTagKeyForEntity(value: unknown): unknown;
    initAccountStorage(value: unknown): void;
    setUserControls(value: unknown): Promise<unknown>;
    dispatchRecoveryDraftsChanged(): void;
    setRequestCompressionConfig(value: unknown): void;
    emitBefore(settings: unknown): Promise<unknown>;
    setAmountGen(value: unknown): void;
    setMaxContext(value: number): void;
    loadOpenAISettings(data: unknown, settings: unknown): void;
    loadPowerUserSettings(settings: unknown): Promise<unknown>;
    applyPowerUserSettings(): void;
    loadTagsSettings(settings: unknown): void;
    loadBackgroundSettings(settings: unknown): void;
    emitAfter(settings: unknown): Promise<unknown>;
    getAmountGen(): unknown;
    getMaxContext(): unknown;
    setGenerationParamsFromPreset(preset: { max_length: unknown; genamt: unknown }): void;
    setMainApi(value: unknown): void;
    changeMainAPI(value: string): void;
    readTabActiveCharacter(): unknown;
    setActiveCharacter(value: unknown): void;
    setWorldInfoSettings(settings: unknown, data: unknown): void;
    setSelectedButton(value: unknown): void;
    initMacros(): void;
    assignFeatureSettings(value: unknown): void;
}

export interface SettingsLifecyclePorts {
    resolution: SettingsResolutionPorts;
    owner: WorkspaceSettingsOwner;
    conflict: SettingsWriteOwnerPort;
    getPersistence(): SettingsPersistencePort;
    fetchSettings(): Promise<Response>;
    resolveStartupSettingsPlan(input: { data: unknown }): { hasSettings?: boolean; settings?: unknown };
    document: Document;
    debounce<TArgs extends unknown[]>(fn: (...args: TArgs) => void, timeout: number): (...args: TArgs) => void;
    cancelDebounce?(fn: (...args: any[]) => void): void;
    measureStartupStage?: <T>(name: string, action: () => Promise<T>) => Promise<T>;
    saveEditTimeout: number;
    startup: SettingsStartupPorts;
    afterStartupSettings(): Promise<void>;
    emitSettingsLoaded(settings: unknown): unknown;

    setOnlineStatus: (value: string) => void;
    validateDisabledSamplers: () => void;
    setupChatCompletionPromptManager: (settings: unknown) => void;
    forceCharacterEditorTokenize: () => void;
    oaiSettings: unknown;

}

/**
 * Resolves and persists the active character tag for the current tab. The
 * caller supplies the legacy tag resolver because that shell surface still
 * owns tag/character lookup; lifecycle owns the session state and writer.
 */
function setActiveCharacter(entityOrKey: unknown, getTagKeyForEntity: (value: unknown) => unknown, update: (value: unknown) => void): void {
    const hasEntity = entityOrKey !== undefined && entityOrKey !== null && entityOrKey !== '';
    const activeCharacter = hasEntity ? getTagKeyForEntity(entityOrKey) : null;
    update(activeCharacter);
    writeTabActiveCharacter(activeCharacter);
}

/**
 * Owns the settings lifecycle: startup fetch/apply, guarded saves, debounced
 * saves, remote revision sync and the connection command surfaces.
 * Classic side effects remain injected ports so ownership stays unambiguous.
 */
function setActiveCharacterInLifecycle(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, entityOrKey: unknown): void  {
    setActiveCharacter(entityOrKey, value => ports.startup.getTagKeyForEntity(value), value => ports.startup.setActiveCharacter(value));
}

function cancelStatusCheck(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, reason: unknown = 'Manually cancelled status check'): void  {
    owner.replaceStatusCheck(reason);
    ports.setOnlineStatus('no_connection');
}

async function fetchStartupSettings(ports: SettingsLifecyclePorts, _owner: WorkspaceSettingsOwner, _conflict: SettingsWriteOwnerPort): Promise<unknown>  {
    const response = await ports.fetchSettings();
    if (!response.ok) throw new Error(`Error getting settings: HTTP ${response.status}`);
    return response.json();
}

async function applyStartupSettingsCore(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, data: unknown): Promise<unknown>  {
    const plan = ports.resolveStartupSettingsPlan({ data });
    const canonical = structuredClone(plan.settings ?? {});
    if (plan.hasSettings && plan.settings) {
        owner.setSettings(plan.settings);
        const record = data && typeof data === 'object' ? data as Record<string, unknown> : {};
        conflict.observeRevision(record.settings_revision);
        await applyStartupSettingsSideEffects(ports, owner, conflict, plan.settings, data);
    }
    await ports.afterStartupSettings();
    ports.getPersistence().initialize(canonical, conflict.getRevision());
    owner.setSettingsReady(true);
    await ports.emitSettingsLoaded(plan.settings);
    return plan;
}

async function applyStartupSettingsSideEffects(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, settingsValue: unknown, data: unknown): Promise<void>  {
    const settings = settingsValue as Record<string, unknown>;
    const response = data as Record<string, unknown>;
    const startup = ports.startup;
    startup.initAccountStorage(settings?.accountStorage);
    await startup.setUserControls(response.enable_accounts);
    startup.dispatchRecoveryDraftsChanged();
    startup.setRequestCompressionConfig(response.request_compression);
    await startup.emitBefore(settings);
    startup.setAmountGen(settings.amount_gen);
    if (settings.max_context !== undefined) startup.setMaxContext(parseInt(settings.max_context as string));
    startup.loadOpenAISettings(data, settings.oai_settings ?? settings);
    await startup.loadPowerUserSettings(settings);
    startup.applyPowerUserSettings();
    startup.loadTagsSettings(settings);
    startup.loadBackgroundSettings(settings);
    await startup.emitAfter(settings);
    startup.setGenerationParamsFromPreset({ max_length: startup.getMaxContext(), genamt: startup.getAmountGen() });
    if (settings.main_api == undefined || ['poe', 'kobold', 'koboldhorde', 'novel', 'textgenerationwebui'].includes(settings.main_api as string)) {
        settings.main_api = 'openai';
    }
    startup.setMainApi(settings.main_api);
    startup.changeMainAPI('openai');
    const tabActiveCharacter = startup.readTabActiveCharacter();
    startup.setActiveCharacter(tabActiveCharacter !== undefined ? (tabActiveCharacter || null) : settings.active_character);

    startup.setWorldInfoSettings(settings.world_info_settings ?? settings, data);
    startup.setSelectedButton(settings.selected_button);
    startup.initMacros();
    startup.assignFeatureSettings(settings.feature_settings ?? settings.extension_settings ?? {});
}

async function getSettings(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort): Promise<unknown>  {
    const measure = ports.measureStartupStage ?? ((_name, action) => action());
    const data = await measure('getSettings.fetch', () => fetchStartupSettings(ports, owner, conflict));
    return measure('getSettings.applyCore', () => applyStartupSettingsCore(ports, owner, conflict, data));
}

function applyResolvedRuntimeSettings(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, changes: SettingsResolvedChange[]): void  {
    const resolution = ports.resolution;
    const document = {
        oai_settings: resolution.getOaiSettings(),
        power_user: resolution.getPowerUser(),
        feature_settings: resolution.getFeatureSettings(),
        accountStorage: resolution.getAccountStorageState(),
        world_info_settings: resolution.getWorldInfoSettings(),
        background: structuredClone(resolution.getBackgroundSettings()),
        tags: resolution.getTags(),
        tag_map: structuredClone(resolution.getTagMap()),
        amount_gen: resolution.getAmountGen(),
        max_context: resolution.getMaxContext(),
    };
    const oaiSettings = document.oai_settings as Record<string, unknown> | undefined;
    const powerUser = document.power_user as Record<string, unknown> | undefined;
    const previousModel = oaiSettings?.openai_model;
    const previousTokenizer = powerUser?.tokenizer;
    const sections = new Set<string>();
    for (const { path, value } of changes) {
        sections.add(path[0]);
        setSettingsValue(document, path, value);
    }
    if (sections.has('accountStorage')) resolution.replaceAccountStorage(document.accountStorage);
    if (sections.has('tags') || sections.has('tag_map')) resolution.loadTagsSettings(document);
    if (sections.has('background')) resolution.loadBackgroundSettings(document);
    if (sections.has('world_info_settings')) {
        resolution.setSelectedWorldInfo([]);
        resolution.setWorldInfoSettings(document.world_info_settings, { world_names: resolution.worldNames });
    }
    if (sections.has('amount_gen') || sections.has('max_context')) {
        resolution.setGenerationParamsFromPreset({ genamt: document.amount_gen, max_length: document.max_context });
    }
    if (sections.has('power_user')) resolution.applyPowerUserSettings();
    if (oaiSettings?.openai_model !== previousModel) {
        void resolution.emit(resolution.chatCompletionModelChangedEvent, oaiSettings?.openai_model);
    }
    if (powerUser?.tokenizer !== previousTokenizer) resolution.forceCharacterEditorTokenize();
    if (sections.has('oai_settings')) resolution.refreshOpenAIPresetService();
}

function lifecycleSaveSettings(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, loopCounter = 0, options?: unknown): Promise<unknown>  {
    return ports.getPersistence().saveSettings(loopCounter, options);
}

async function syncRemoteSettingsRevision(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, state: { remoteSettingsSyncInFlight: boolean }, targetRevision: unknown): Promise<void>  {
    if (state.remoteSettingsSyncInFlight || conflict.hasConflict()) return;

    state.remoteSettingsSyncInFlight = true;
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
        state.remoteSettingsSyncInFlight = false;
    }
}

function changeMainAPI(ports: SettingsLifecyclePorts, owner: WorkspaceSettingsOwner, conflict: SettingsWriteOwnerPort, api: string | null = null): void  {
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


export function createWorkspaceSettingsLifecycle(ports: SettingsLifecyclePorts) {
    const { owner, conflict } = ports;
    const state = { remoteSettingsSyncInFlight: false };
    const saveSettings = (loopCounter = 0, options?: unknown) => lifecycleSaveSettings(ports, owner, conflict, loopCounter, options);
    const saveSettingsDebounced = ports.debounce((loopCounter?: number) => {
        void saveSettings(loopCounter ?? 0);
    }, ports.saveEditTimeout);
    return {
        getSettings: () => getSettings(ports, owner, conflict),
        fetchStartupSettings: () => fetchStartupSettings(ports, owner, conflict),
        applyStartupSettingsCore: (data: unknown) => applyStartupSettingsCore(ports, owner, conflict, data),
        applyStartupSettingsSideEffects: (settingsValue: unknown, data: unknown) => applyStartupSettingsSideEffects(ports, owner, conflict, settingsValue, data),
        buildRuntimeSettingsPayload: () => ports.getPersistence().buildRuntimeSettingsPayload(),
        applyResolvedRuntimeSettings: (changes: SettingsResolvedChange[]) => applyResolvedRuntimeSettings(ports, owner, conflict, changes),
        saveSettings,
        saveSettingsDebounced,
        flushSettings: () => {
            ports.cancelDebounce!(saveSettingsDebounced);
            return ports.getPersistence().saveSettings(0, { strict: true });
        },
        syncRemoteSettingsRevision: (revision: unknown) => syncRemoteSettingsRevision(ports, owner, conflict, state, revision),
        changeMainAPI: (api: string | null = null) => changeMainAPI(ports, owner, conflict, api),
        cancelStatusCheck: (reason?: unknown) => cancelStatusCheck(ports, owner, conflict, reason),
        setActiveCharacter: (entityOrKey: unknown) => setActiveCharacterInLifecycle(ports, owner, conflict, entityOrKey),
        readTabActiveCharacter,
    };
}
