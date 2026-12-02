import { createStore, type StoreApi } from 'zustand/vanilla';

export interface WorkspaceSettingsState {
    readonly settings: unknown;
    readonly settingsReady: boolean;
    readonly mainApi: string | undefined;
    readonly onlineStatus: string;
    readonly abortStatusCheck: AbortController;
    setSettings(value: unknown): void;
    setSettingsReady(value: boolean): void;
    setMainApi(value: string): void;
    setOnlineStatus(value: string): void;
    setAbortStatusCheck(value: AbortController): void;
    reset(): void;
}

function createAbortStatusCheck(): AbortController {
    return new AbortController();
}

const INITIAL_STATE = Object.freeze({
    settings: undefined,
    settingsReady: false,
    mainApi: undefined,
    onlineStatus: 'no_connection',
});

export function createWorkspaceSettingsStore(): StoreApi<WorkspaceSettingsState> {
    return createStore<WorkspaceSettingsState>(set => ({
        ...INITIAL_STATE,
        abortStatusCheck: createAbortStatusCheck(),
        setSettings: value => set({ settings: value }),
        setSettingsReady: value => set({ settingsReady: Boolean(value) }),
        setMainApi: value => set({ mainApi: value }),
        setOnlineStatus: value => set({ onlineStatus: String(value ?? 'no_connection') }),
        setAbortStatusCheck: value => set({ abortStatusCheck: value }),
        reset: () => set({ ...INITIAL_STATE, abortStatusCheck: createAbortStatusCheck() }),
    }));
}

let sharedSettingsStore: StoreApi<WorkspaceSettingsState> | undefined;

export function getWorkspaceSettingsStore(): StoreApi<WorkspaceSettingsState> {
    return sharedSettingsStore ??= createWorkspaceSettingsStore();
}

export function resetWorkspaceSettingsStore(): void {
    sharedSettingsStore?.getState().reset();
}

export type WorkspaceSettingsOwner = ReturnType<typeof createWorkspaceSettingsOwner>;

let sharedSettingsOwner: WorkspaceSettingsOwner | undefined;

/**
 * Single app-side owner for settings, connection and status-check lifecycle.
 * The shell composes this owner with its persistence service; no parallel
 * state is kept in the composition root.
 */
export function createWorkspaceSettingsOwner(store = createWorkspaceSettingsStore()) {
    const read = <K extends keyof WorkspaceSettingsState>(key: K) => store.getState()[key] as WorkspaceSettingsState[K];
    return {
        store,
        subscribe: store.subscribe,
        getState: () => store.getState(),
        getSettings: () => read('settings'),
        setSettings: (value: unknown) => store.getState().setSettings(value),
        isSettingsReady: () => read('settingsReady'),
        setSettingsReady: (value: boolean) => store.getState().setSettingsReady(value),
        getMainApi: () => read('mainApi'),
        setMainApi: (value: string) => store.getState().setMainApi(value),
        getOnlineStatus: () => read('onlineStatus'),
        setOnlineStatus: (value: string) => store.getState().setOnlineStatus(value),
        getAbortStatusCheck: () => read('abortStatusCheck'),
        replaceStatusCheck(reason: unknown): void {
            read('abortStatusCheck').abort(reason);
            store.getState().setAbortStatusCheck(createAbortStatusCheck());
        },
        reset: () => store.getState().reset(),
    };
}

/**
 * The one app-side owner used by the composition root. Callers must use this
 * instance (or injected ports backed by it) rather than creating another.
 */
export function getWorkspaceSettingsOwner(): WorkspaceSettingsOwner {
    return sharedSettingsOwner ??= createWorkspaceSettingsOwner(getWorkspaceSettingsStore());
}

export function resetWorkspaceSettingsOwner(): void {
    sharedSettingsOwner?.reset();
}

export const DEFAULT_BACKGROUND_SETTINGS = Object.freeze({
    name: '__transparent.png',
    url: 'url("img/__transparent.png")',
    fitting: 'classic',
    animation: false,
});

export interface BackgroundSettings {
    name: string;
    url: string;
    fitting: string;
    animation: boolean;
}

export function normalizeBackgroundSettings(backgroundSettings: unknown): BackgroundSettings {
    const source = backgroundSettings && typeof backgroundSettings === 'object' ? backgroundSettings as Record<string, unknown> : null;
    if (!source || typeof source.name !== 'string' || !source.name || typeof source.url !== 'string' || !source.url) {
        return { ...DEFAULT_BACKGROUND_SETTINGS };
    }

    return {
        name: source.name,
        // '__transparent.png' is a reserved pseudo-entry; stored URLs from old
        // installs point at a per-user path that fresh installs never have.
        url: source.name === '__transparent.png' ? DEFAULT_BACKGROUND_SETTINGS.url : source.url,
        fitting: typeof source.fitting === 'string' && source.fitting ? source.fitting : 'classic',
        animation: typeof source.animation === 'boolean' ? source.animation : false,
    };
}

export function resolveActiveBackgroundUrl(
    metadata: { custom_background?: unknown } | null | undefined,
    globalUrl: unknown,
): string {
    const url = typeof metadata?.custom_background === 'string' && metadata.custom_background
        ? metadata.custom_background
        : (typeof globalUrl === 'string' && globalUrl ? globalUrl : DEFAULT_BACKGROUND_SETTINGS.url);
    return url === 'url("backgrounds/__transparent.png")' ? DEFAULT_BACKGROUND_SETTINGS.url : url;
}
