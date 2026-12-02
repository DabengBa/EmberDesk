import { createStore, type StoreApi } from 'zustand/vanilla';

export interface WorkspaceRuntimeCommands {
    saveSettingsDebounced: (loopCounter?: number) => unknown;
    stopGeneration: () => boolean;
}

export interface WorkspaceRuntimeState {
    readonly onlineStatus: string;
    readonly mainApi: string;
    readonly generating: boolean;
    readonly chatMessageCount: number;
    sync(patch: Partial<Pick<WorkspaceRuntimeState, 'onlineStatus' | 'mainApi' | 'generating' | 'chatMessageCount'>>): void;
    reset(): void;
}

let installedCommands: Partial<WorkspaceRuntimeCommands> = {};

/**
 * Registers runtime command implementations owned by the legacy shell until fully migrated.
 */
export function installWorkspaceRuntimeCommands(commands: Partial<WorkspaceRuntimeCommands>): () => void {
    const previous = { ...installedCommands };
    installedCommands = {
        ...installedCommands,
        ...(commands.saveSettingsDebounced !== undefined ? { saveSettingsDebounced: commands.saveSettingsDebounced } : {}),
        ...(commands.stopGeneration !== undefined ? { stopGeneration: commands.stopGeneration } : {}),
    };
    return () => {
        installedCommands = previous;
    };
}

export function resetWorkspaceRuntimeCommands(): void {
    installedCommands = {};
}

export function requestWorkspaceSettingsSave(loopCounter?: number): unknown {
    return installedCommands.saveSettingsDebounced?.(loopCounter);
}

export function requestWorkspaceStopGeneration(): boolean {
    return Boolean(installedCommands.stopGeneration?.());
}

const INITIAL_RUNTIME_STATE = {
    onlineStatus: 'no_connection',
    mainApi: 'openai',
    generating: false,
    chatMessageCount: 0,
};

export function createWorkspaceRuntimeStateStore(): StoreApi<WorkspaceRuntimeState> {
    return createStore<WorkspaceRuntimeState>(set => ({
        ...INITIAL_RUNTIME_STATE,
        sync: patch => set(state => {
            const nextOnlineStatus = patch.onlineStatus !== undefined ? patch.onlineStatus : state.onlineStatus;
            const nextMainApi = patch.mainApi !== undefined ? patch.mainApi : state.mainApi;
            const nextGenerating = patch.generating !== undefined ? patch.generating : state.generating;
            const nextChatMessageCount = patch.chatMessageCount !== undefined ? patch.chatMessageCount : state.chatMessageCount;
            if (
                nextOnlineStatus === state.onlineStatus
                && nextMainApi === state.mainApi
                && nextGenerating === state.generating
                && nextChatMessageCount === state.chatMessageCount
            ) {
                return state;
            }
            return {
                onlineStatus: nextOnlineStatus,
                mainApi: nextMainApi,
                generating: nextGenerating,
                chatMessageCount: nextChatMessageCount,
            };
        }),
        reset: () => set({ ...INITIAL_RUNTIME_STATE }),
    }));
}

let sharedRuntimeStateStore: StoreApi<WorkspaceRuntimeState> | undefined;

export function getWorkspaceRuntimeStateStore(): StoreApi<WorkspaceRuntimeState> {
    return sharedRuntimeStateStore ??= createWorkspaceRuntimeStateStore();
}

export function syncWorkspaceRuntimeState(
    patch: Partial<Pick<WorkspaceRuntimeState, 'onlineStatus' | 'mainApi' | 'generating' | 'chatMessageCount'>>,
): void {
    getWorkspaceRuntimeStateStore().getState().sync(patch);
}

export function resetWorkspaceRuntimeStateStore(): void {
    sharedRuntimeStateStore?.getState().reset();
}
