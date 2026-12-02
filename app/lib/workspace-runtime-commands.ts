import { createStore, type StoreApi } from 'zustand/vanilla';

export interface WorkspaceRuntimeCommands {
    saveSettingsDebounced: (loopCounter?: number) => unknown;
    stopGeneration: () => boolean;
}

export interface WorkspaceRuntimeAccessors {
    getChat: () => unknown[];
    getChatMetadata: () => Record<string, unknown>;
    getCharacters: () => unknown[];
    getCharacterIndex: () => number | string | undefined;
    displayPastChats: (highlightNames?: string[]) => unknown;
    importCharacterChat: (formData: FormData, options?: Record<string, unknown>) => Promise<string[]>;
    renderMarkdown: (text: string) => string;
    substituteParams: (text: string) => string;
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
let installedAccessors: Partial<WorkspaceRuntimeAccessors> = {};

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

/**
 * Registers shell data accessors and adapters until state owners fully relocate to app/.
 */
export function installWorkspaceRuntimeAccessors(accessors: Partial<WorkspaceRuntimeAccessors>): () => void {
    const previous = { ...installedAccessors };
    installedAccessors = {
        ...installedAccessors,
        ...(accessors.getChat !== undefined ? { getChat: accessors.getChat } : {}),
        ...(accessors.getChatMetadata !== undefined ? { getChatMetadata: accessors.getChatMetadata } : {}),
        ...(accessors.getCharacters !== undefined ? { getCharacters: accessors.getCharacters } : {}),
        ...(accessors.getCharacterIndex !== undefined ? { getCharacterIndex: accessors.getCharacterIndex } : {}),
        ...(accessors.displayPastChats !== undefined ? { displayPastChats: accessors.displayPastChats } : {}),
        ...(accessors.importCharacterChat !== undefined ? { importCharacterChat: accessors.importCharacterChat } : {}),
        ...(accessors.renderMarkdown !== undefined ? { renderMarkdown: accessors.renderMarkdown } : {}),
        ...(accessors.substituteParams !== undefined ? { substituteParams: accessors.substituteParams } : {}),
    };
    return () => {
        installedAccessors = previous;
    };
}

export function resetWorkspaceRuntimeAccessors(): void {
    installedAccessors = {};
}

export function getWorkspaceChat(): unknown[] {
    return installedAccessors.getChat?.() ?? [];
}

export function getWorkspaceChatMetadata(): Record<string, unknown> {
    return installedAccessors.getChatMetadata?.() ?? {};
}

export function getWorkspaceCharacters(): unknown[] {
    return installedAccessors.getCharacters?.() ?? [];
}

export function getWorkspaceCharacterIndex(): number | string | undefined {
    return installedAccessors.getCharacterIndex?.();
}

export function requestDisplayPastChats(highlightNames?: string[]): unknown {
    return installedAccessors.displayPastChats?.(highlightNames);
}

export function requestImportCharacterChat(formData: FormData, options?: Record<string, unknown>): Promise<string[]> {
    return installedAccessors.importCharacterChat
        ? installedAccessors.importCharacterChat(formData, options)
        : Promise.resolve([]);
}

export function renderWorkspaceMarkdown(text: string): string {
    return installedAccessors.renderMarkdown ? installedAccessors.renderMarkdown(text) : text;
}

export function substituteWorkspaceParams(text: string): string {
    return installedAccessors.substituteParams ? installedAccessors.substituteParams(text) : text;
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
