import { createStore, type StoreApi } from 'zustand/vanilla';

export interface WorkspaceRuntimeCommands {
    saveSettingsDebounced: (loopCounter?: number) => unknown;
    stopGeneration: () => boolean;
}

export const systemUserName = 'EmberDesk System';
export const system_avatar = 'img/five.png';

export interface WorkspaceRuntimeAccessors {
    getChat: () => unknown[];
    getChatMetadata: () => Record<string, unknown>;
    getCharacters: () => unknown[];
    getCharacterIndex: () => number | string | undefined;
    displayPastChats: (highlightNames?: string[]) => unknown;
    importCharacterChat: (formData: FormData, options?: Record<string, unknown>) => Promise<string[]>;
    renderMarkdown: (text: string) => string;
    substituteParams: (text: string, options?: Record<string, unknown>) => string;
    getCurrentChatId: () => string | undefined;
    formatMessage: (...args: unknown[]) => string;
    reloadCurrentChat: () => Promise<unknown>;
    getMaxPromptTokens: (overrideResponseLength?: number | null) => number;
    getMaxContextTokens: () => number;
    getMaxResponseTokens: () => number;
    getUserName: () => string | undefined;
    getCharacterName: () => string | undefined;
    getCharacterCardFieldsLazy: (options?: Record<string, unknown>) => Record<string, unknown> | undefined;
    getGeneratingApi: () => string;
    getGeneratingModel: (mes?: unknown) => string;
    getMainApi: () => string;
    processDroppedFiles: (files: unknown[], data?: Map<string, unknown>) => Promise<unknown[]>;
    addOneMessage: (mes: unknown, options?: Record<string, unknown>) => unknown;
    setSendButtonState: (value: boolean) => unknown;
    saveChatConditional: (predicate?: () => boolean) => Promise<boolean>;
    saveChat: (options?: Record<string, unknown>) => Promise<unknown>;
    openCharacterChat: (fileName: string, isCurrent?: () => boolean) => Promise<unknown>;
    closeCurrentChat: () => Promise<boolean>;
    selectCharacterById: (id: number | string, options?: { switchMenu?: boolean }) => Promise<unknown>;
    getPastCharacterChats: (characterId?: number | string | null) => Promise<Array<{ file_id?: string; file_name?: string }>>;
    printMessages: () => unknown;
    clearChat: (options?: Record<string, unknown>) => unknown;
    getCurrentChatDetails: () => { sessionName: string; group: unknown; characterName: string; avatarImgURL: string };
    updateChatMetadata: (newValues: Record<string, unknown>, reset?: boolean) => unknown;
    getFirstDisplayedMessageId: () => number;
    reloadMarkdownProcessor: () => unknown;
    setAnimationDuration: (ms: number) => unknown;
    getAnimationDurationDefault: () => number;
    openWorkspaceChildSlotHost: (...args: unknown[]) => unknown;
    openWorkspaceShellPromptManager: (...args: unknown[]) => unknown;
    openWorkspaceShellWorldInfo: (...args: unknown[]) => unknown;
    getExtensionPromptTypes: () => Record<string, number>;
    isSendPress: () => boolean;
    getMenuType: () => string;
    setActiveCharacter: (entityOrKey: unknown) => unknown;
    getEntitiesList: (options?: Record<string, unknown>) => unknown[];
    buildAvatarList: (...args: unknown[]) => unknown;
    getOnlineStatus: () => string;
    getMaxContext: () => number;
    setOptionsMenuBranchVisibility: (show: boolean) => boolean;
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

const ACCESSOR_KEYS = [
    'getChat',
    'getChatMetadata',
    'getCharacters',
    'getCharacterIndex',
    'displayPastChats',
    'importCharacterChat',
    'renderMarkdown',
    'substituteParams',
    'getCurrentChatId',
    'formatMessage',
    'reloadCurrentChat',
    'getMaxPromptTokens',
    'getMaxContextTokens',
    'getMaxResponseTokens',
    'getUserName',
    'getCharacterName',
    'getCharacterCardFieldsLazy',
    'getGeneratingApi',
    'getGeneratingModel',
    'getMainApi',
    'processDroppedFiles',
    'addOneMessage',
    'setSendButtonState',
    'saveChatConditional',
    'saveChat',
    'openCharacterChat',
    'closeCurrentChat',
    'selectCharacterById',
    'getPastCharacterChats',
    'printMessages',
    'clearChat',
    'getCurrentChatDetails',
    'updateChatMetadata',
    'getFirstDisplayedMessageId',
    'reloadMarkdownProcessor',
    'setAnimationDuration',
    'getAnimationDurationDefault',
    'openWorkspaceChildSlotHost',
    'openWorkspaceShellPromptManager',
    'openWorkspaceShellWorldInfo',
    'getExtensionPromptTypes',
    'isSendPress',
    'getMenuType',
    'setActiveCharacter',
    'getEntitiesList',
    'buildAvatarList',
    'getOnlineStatus',
    'getMaxContext',
    'setOptionsMenuBranchVisibility',
] as const;

/**
 * Registers shell data accessors and adapters until state owners fully relocate to app/.
 */
export function installWorkspaceRuntimeAccessors(accessors: Partial<WorkspaceRuntimeAccessors>): () => void {
    const previous = { ...installedAccessors };
    const next: Partial<WorkspaceRuntimeAccessors> = { ...installedAccessors };
    for (const key of ACCESSOR_KEYS) {
        if (accessors[key] !== undefined) {
            (next as Record<string, unknown>)[key] = accessors[key];
        }
    }
    installedAccessors = next;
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

export function substituteWorkspaceParams(text: string, options?: Record<string, unknown>): string {
    if (!installedAccessors.substituteParams) {
        return text;
    }
    return options !== undefined
        ? installedAccessors.substituteParams(text, options)
        : installedAccessors.substituteParams(text);
}

export function substituteWorkspaceParamsExtended(
    content: string,
    additionalMacro: Record<string, unknown> = {},
    postProcessFn: (value: string) => string = x => x,
): string {
    return substituteWorkspaceParams(content, { dynamicMacros: additionalMacro, postProcessFn });
}

export function getWorkspaceCurrentChatId(): string | undefined {
    return installedAccessors.getCurrentChatId?.();
}

export function formatWorkspaceMessage(...args: unknown[]): string {
    return installedAccessors.formatMessage
        ? installedAccessors.formatMessage(...args)
        : String(args[0] ?? '');
}

export function requestReloadCurrentChat(): Promise<unknown> {
    return installedAccessors.reloadCurrentChat
        ? installedAccessors.reloadCurrentChat()
        : Promise.resolve(undefined);
}

export function getWorkspaceMaxPromptTokens(overrideResponseLength?: number | null): number {
    if (!installedAccessors.getMaxPromptTokens) {
        return 0;
    }
    return overrideResponseLength !== undefined
        ? installedAccessors.getMaxPromptTokens(overrideResponseLength)
        : installedAccessors.getMaxPromptTokens();
}

export function getWorkspaceMaxContextTokens(): number {
    return installedAccessors.getMaxContextTokens?.() ?? 0;
}

export function getWorkspaceMaxResponseTokens(): number {
    return installedAccessors.getMaxResponseTokens?.() ?? 0;
}

export function getWorkspaceUserName(): string | undefined {
    return installedAccessors.getUserName?.();
}

export function getWorkspaceCharacterName(): string | undefined {
    return installedAccessors.getCharacterName?.();
}

export function getWorkspaceCharacterCardFieldsLazy(options?: Record<string, unknown>): Record<string, unknown> | undefined {
    if (!installedAccessors.getCharacterCardFieldsLazy) {
        return undefined;
    }
    return options !== undefined
        ? installedAccessors.getCharacterCardFieldsLazy(options)
        : installedAccessors.getCharacterCardFieldsLazy();
}

export function getWorkspaceGeneratingApi(): string {
    return installedAccessors.getGeneratingApi?.() ?? '';
}

export function getWorkspaceGeneratingModel(mes?: unknown): string {
    if (!installedAccessors.getGeneratingModel) {
        return '';
    }
    return mes !== undefined
        ? installedAccessors.getGeneratingModel(mes)
        : installedAccessors.getGeneratingModel();
}

export function getWorkspaceMainApi(): string {
    return installedAccessors.getMainApi
        ? installedAccessors.getMainApi()
        : getWorkspaceRuntimeStateStore().getState().mainApi;
}

export function requestProcessDroppedFiles(files: unknown[], data?: Map<string, unknown>): Promise<unknown[]> {
    if (!installedAccessors.processDroppedFiles) {
        return Promise.resolve([]);
    }
    return data !== undefined
        ? installedAccessors.processDroppedFiles(files, data)
        : installedAccessors.processDroppedFiles(files);
}

export function requestAddOneMessage(mes: unknown, options?: Record<string, unknown>): unknown {
    return options !== undefined
        ? installedAccessors.addOneMessage?.(mes, options)
        : installedAccessors.addOneMessage?.(mes);
}

export function requestSetSendButtonState(value: boolean): unknown {
    return installedAccessors.setSendButtonState?.(value);
}

export function requestSaveChatConditional(predicate?: () => boolean): Promise<boolean> {
    if (!installedAccessors.saveChatConditional) {
        return Promise.resolve(false);
    }
    return predicate !== undefined
        ? installedAccessors.saveChatConditional(predicate)
        : installedAccessors.saveChatConditional();
}

export async function requestWorkspaceSaveChat(options?: Record<string, unknown>): Promise<unknown> {
    return options !== undefined
        ? installedAccessors.saveChat?.(options)
        : installedAccessors.saveChat?.();
}

export async function requestWorkspaceOpenCharacterChat(fileName: string, isCurrent?: () => boolean): Promise<unknown> {
    return isCurrent !== undefined
        ? installedAccessors.openCharacterChat?.(fileName, isCurrent)
        : installedAccessors.openCharacterChat?.(fileName);
}

export async function requestWorkspaceCloseCurrentChat(): Promise<boolean> {
    return Boolean(await installedAccessors.closeCurrentChat?.());
}

export async function requestWorkspaceSelectCharacterById(
    id: number | string,
    options?: { switchMenu?: boolean },
): Promise<unknown> {
    return options !== undefined
        ? installedAccessors.selectCharacterById?.(id, options)
        : installedAccessors.selectCharacterById?.(id);
}

export async function getWorkspacePastCharacterChats(
    characterId?: number | string | null,
): Promise<Array<{ file_id?: string; file_name?: string }>> {
    return characterId !== undefined
        ? installedAccessors.getPastCharacterChats?.(characterId) ?? []
        : installedAccessors.getPastCharacterChats?.() ?? [];
}

export function requestWorkspacePrintMessages(): unknown {
    return installedAccessors.printMessages?.();
}

export function requestWorkspaceClearChat(options?: Record<string, unknown>): unknown {
    return options !== undefined
        ? installedAccessors.clearChat?.(options)
        : installedAccessors.clearChat?.();
}

export function getWorkspaceCurrentChatDetails(): { sessionName: string; group: unknown; characterName: string; avatarImgURL: string } {
    return installedAccessors.getCurrentChatDetails?.() ?? { sessionName: '', group: null, characterName: '', avatarImgURL: '' };
}

export function requestWorkspaceUpdateChatMetadata(newValues: Record<string, unknown>, reset = false): unknown {
    return installedAccessors.updateChatMetadata?.(newValues, reset);
}

export function getWorkspaceFirstDisplayedMessageId(): number {
    return installedAccessors.getFirstDisplayedMessageId?.() ?? Number.POSITIVE_INFINITY;
}

export function requestWorkspaceReloadMarkdownProcessor(): unknown {
    return installedAccessors.reloadMarkdownProcessor?.();
}

export function requestWorkspaceSetAnimationDuration(ms: number): unknown {
    return installedAccessors.setAnimationDuration?.(ms);
}

export function getWorkspaceAnimationDurationDefault(): number {
    return installedAccessors.getAnimationDurationDefault?.() ?? 125;
}

export function requestWorkspaceOpenChildSlotHost(...args: unknown[]): unknown {
    return installedAccessors.openWorkspaceChildSlotHost?.(...args);
}

export function requestWorkspaceOpenPromptManager(...args: unknown[]): unknown {
    return installedAccessors.openWorkspaceShellPromptManager?.(...args);
}

export function requestWorkspaceOpenWorldInfo(...args: unknown[]): unknown {
    return installedAccessors.openWorkspaceShellWorldInfo?.(...args);
}

export function getWorkspaceExtensionPromptTypes(): Record<string, number> {
    return installedAccessors.getExtensionPromptTypes?.() ?? { NONE: -1, IN_PROMPT: 0, IN_CHAT: 1, BEFORE_PROMPT: 2 };
}

export function isWorkspaceSendPress(): boolean {
    return Boolean(installedAccessors.isSendPress?.());
}

export function getWorkspaceMenuType(): string {
    return installedAccessors.getMenuType?.() ?? '';
}

export function requestWorkspaceSetActiveCharacter(entityOrKey: unknown): unknown {
    return installedAccessors.setActiveCharacter?.(entityOrKey);
}

export function getWorkspaceEntitiesList(options?: Record<string, unknown>): unknown[] {
    return options !== undefined
        ? installedAccessors.getEntitiesList?.(options) ?? []
        : installedAccessors.getEntitiesList?.() ?? [];
}

export function buildWorkspaceAvatarList(...args: unknown[]): unknown {
    return installedAccessors.buildAvatarList?.(...args);
}

export function getWorkspaceOnlineStatus(): string {
    return installedAccessors.getOnlineStatus?.() ?? getWorkspaceRuntimeStateStore().getState().onlineStatus;
}

export function getWorkspaceMaxContext(): number {
    return installedAccessors.getMaxContext?.() ?? 2048;
}

export function requestWorkspaceSetOptionsMenuBranchVisibility(show: boolean): boolean {
    return Boolean(installedAccessors.setOptionsMenuBranchVisibility?.(show));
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
