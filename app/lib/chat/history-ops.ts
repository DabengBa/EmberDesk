const noop = () => {};
import { IGNORE_SYMBOL } from '../constants.ts';
import { createHistoryPanelController, type HistoryExportFormat, type projectHistoryChats } from '../history-panel-service';
import type { RecoveryDraft } from '../chat-recovery-drafts';
import { toSafeString } from '../utils/string.ts';

export type ProjectedHistoryChatItem = ReturnType<typeof projectHistoryChats>[number];

export interface HistoryPanelPresentation {
    open?: () => void;
    focusSearch: () => void;
    close: () => void;
}

export interface HistoryPanelListState {
    currentChat: string;
    avatarImg: string;
    characterName: string;
}

export interface HistoryPanelRuntimePorts {
    load: (query: string) => Promise<ProjectedHistoryChatItem[]>;
    command: (command: string, ...args: unknown[]) => unknown;
    save: () => Promise<unknown>;
    search: (query: string) => void;
    highlight: (row: HTMLElement) => void;
    afterClose: () => void;
}

type InstalledHistoryPanelRuntime = ReturnType<typeof createHistoryPanelRuntime> & {
    props: ReturnType<typeof createHistoryPanelRuntime>['props'] & {
        backupCommands: { restoreChatBackup: (...args: any[]) => Promise<string[] | null> };
        recovery: ReturnType<typeof createHistoryRecoveryOperations>;
    };
};

let historyPanelRuntime: InstalledHistoryPanelRuntime | undefined;

export function installHistoryPanelRuntime(
    ports: HistoryPanelRuntimePorts,
    { restoreChatBackup, recovery }: {
        restoreChatBackup: (...args: any[]) => Promise<string[] | null>;
        recovery: ReturnType<typeof createHistoryRecoveryOperations>;
    },
): void {
    const runtime = createHistoryPanelRuntime(ports);
    historyPanelRuntime = {
        ...runtime,
        props: { ...runtime.props, backupCommands: { restoreChatBackup }, recovery },
    };
}

export function getHistoryPanelRuntime(): InstalledHistoryPanelRuntime {
    if (!historyPanelRuntime) throw new Error('History panel runtime is not installed.');
    return historyPanelRuntime;
}

export function getWorkspaceHistoryProps(): InstalledHistoryPanelRuntime['props'] {
    return getHistoryPanelRuntime().props;
}

export function createHistoryPanelRuntime({ load, command, save, search, highlight, afterClose }: HistoryPanelRuntimePorts) {
    let presentation: HistoryPanelPresentation | null = null;
    const controller = createHistoryPanelController({
        load,
        focusSearch: () => presentation?.focusSearch(),
        restoreFocus: () => presentation?.close(),
        openChat: async (fileName: string) => { await command('openChat', fileName, false); },
        renameChat: async (fileName: string) => { await command('renameChat', fileName); },
        deleteChat: async (fileName: string) => { await command('deleteChat', fileName); },
        saveChat: async () => { await save(); },
        exportChat: async (fileName: string, format: HistoryExportFormat) => { await command('exportChat', fileName, format, true); },
    });
    const listState: HistoryPanelListState = { currentChat: '', avatarImg: '', characterName: '' };
    return {
        controller,
        listState,
        setListState(value: Partial<HistoryPanelListState>) { Object.assign(listState, value); },
        presentation: () => presentation,
        props: {
            controller,
            listState,
            listBridge: {
                clearSearch() { search(''); presentation?.focusSearch(); },
                highlightRow: highlight,
                openChat: (fileName: string) => controller.openChat(fileName),
                renameChat: (fileName: string) => controller.renameChat(fileName),
                exportChat: (fileName: string, format: HistoryExportFormat) => controller.exportChat(fileName, format),
                deleteChat: (fileName: string) => controller.deleteChat(fileName),
            },
            onSearch: search,
            onClose: () => command('close'),
            onNewChat: () => command('newChat'),
            onImportFile: (input: unknown) => command('importFiles', input),
            registerPresentation: (value: HistoryPanelPresentation | null) => { presentation = value; },
            onClosed() {
                afterClose();
                controller.endSession();
            },
        },
    };
}


export function formatMessageHistoryItem(chatItem: Record<string, any>, narratorType: string): string {
    if (chatItem.extra?.[IGNORE_SYMBOL]) return '';
    return chatItem?.name && chatItem?.extra?.type !== narratorType
        ? `${chatItem.name}: ${chatItem.mes}\n`
        : `${chatItem.mes}\n`;
}

export interface HistoryOperationsPorts {
    getCharacterState: () => { characters: Array<Record<string, any>>; thisChid: number | string | undefined };
    getRequestHeaders: () => Record<string, string>;
    getThumbnailUrl: (type: string, file: string) => string;
}

export function createHistoryOperations(ports: HistoryOperationsPorts) {
    const {
        getCharacterState,
        getRequestHeaders,
        getThumbnailUrl,
    } = ports;

    /**
     * The group argument remains for extension compatibility, but retired group
     * callers must not issue requests to the retired endpoint.
     */
    async function getChatsFromFiles(
        data: Record<string, { file_name: string }>,
        isGroupChat?: boolean,
        characterId?: number | string,
    ): Promise<Record<string, Array<Record<string, any>>>> {
        if (isGroupChat || characterId === undefined) {
            return {};
        }

        const { characters } = getCharacterState();
        const character = characters[Number(characterId)];
        if (!character) {
            return {};
        }
        const chatDict: Record<string, Array<Record<string, any>>> = {};
        const chatList = Object.values(data).sort((a, b) => a.file_name.localeCompare(b.file_name)).reverse();
        await Promise.all(chatList.map(async ({ file_name }) => {
            try {
                const chatResponse = await fetch('/api/chats/get', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({
                        ch_name: character.name,
                        file_name: file_name.replace('.jsonl', ''),
                        avatar_url: character.avatar,
                    }),
                    cache: 'no-cache',
                });
                if (!chatResponse.ok) {
                    return;
                }
                const currentChat = await chatResponse.json();
                currentChat.shift();
                chatDict[file_name] = currentChat;
            } catch (error) {
                console.error(error);
            }
        }));
        return chatDict;
    }

    function getCurrentChatDetails(): {
        sessionName: string;
        group: null;
        characterName: string;
        avatarImgURL: string;
    } {
        const { characters, thisChid } = getCharacterState();
        const character = thisChid !== undefined ? characters[Number(thisChid)] : undefined;
        if (!character) {
            return { sessionName: '', group: null, characterName: '', avatarImgURL: '' };
        }

        return {
            sessionName: character.chat,
            group: null,
            characterName: character.name,
            avatarImgURL: getThumbnailUrl('avatar', character.avatar),
        };
    }

    return { getChatsFromFiles, getCurrentChatDetails };
}

export interface HistoryRecoveryOperationsPorts {
    getAccount: () => string;
    getSelectedIdentity: () => { avatar?: string; chat?: string } | null | undefined;
    getDrafts: () => { list: (account: string) => Promise<RecoveryDraft[]> } | null | undefined;
    getConditionalDelete: () => { listPending: (account: string) => Promise<Array<{ avatar: string; chat: string; [key: string]: any }>> } | null | undefined;
    delChat: (fileName: string) => Promise<unknown>;
    deleteHistoryChatConditional: (identity: { avatar: string; chat: string }) => Promise<unknown>;
    restoreDraft: (draft: RecoveryDraft, account: string, send: (request: unknown) => Promise<Response>) => Promise<string>;
    fetch: typeof fetch;
    getRequestHeaders: () => Record<string, string>;
    writeDraftDownload: (fileName: string, content: string) => void;
}

export function createHistoryRecoveryOperations(ports: HistoryRecoveryOperationsPorts) {
    const {
        getAccount,
        getSelectedIdentity,
        getDrafts,
        getConditionalDelete,
        delChat,
        deleteHistoryChatConditional,
        restoreDraft: restoreDraftPort,
        fetch: fetchJson,
        getRequestHeaders,
        writeDraftDownload,
    } = ports;

    async function list(): Promise<RecoveryDraft[]> {
        const account = getAccount();
        const drafts = getDrafts();
        const entries = drafts ? await drafts.list(account) : [];
        if (account !== getAccount()) throw new Error('Account changed');
        return entries;
    }

    async function listPendingDeletes(): Promise<Array<{ avatar: string; chat: string; account: string; [key: string]: any }>> {
        const account = getAccount();
        const conditionalDelete = getConditionalDelete();
        const entries = conditionalDelete ? await conditionalDelete.listPending(account) : [];
        if (account !== getAccount()) throw new Error('Account changed');
        return entries.map(identity => ({ ...identity, account }));
    }

    async function retryDelete(item: { account: string; avatar: string; chat: string }): Promise<void> {
        const account = getAccount();
        if (item.account !== account) throw new Error('Account changed');
        const current = getSelectedIdentity();
        if (current?.avatar === item.avatar && current?.chat === item.chat) await delChat(`${item.chat}.jsonl`);
        else await deleteHistoryChatConditional({ avatar: item.avatar, chat: item.chat });
        if (account !== getAccount()) throw new Error('Account changed');
    }

    function restoreDraftFile(draft: RecoveryDraft): Promise<string> {
        const account = getAccount();
        return restoreDraftPort(draft, account, request => fetchJson('/api/chats/save', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(request),
        }));
    }

    function exportDraft(draft: RecoveryDraft): void {
        writeDraftDownload(`chat-recovery-${draft.id}.json`, JSON.stringify(draft, null, 2));
    }

    return { list, listPendingDeletes, retryDelete, restoreDraft: restoreDraftFile, exportDraft };
}

export interface PastChatsPresenterPorts {
    getCurrentChatDetails: () => { sessionName?: string; avatarImgURL?: string; characterName?: string } | null | undefined;
    getSelectChatListBridge: () => {
        controller: ReturnType<typeof createHistoryPanelController<ProjectedHistoryChatItem>>;
        setListState: (value: Partial<HistoryPanelListState>) => void;
    };
    debounce: (fn: (...args: any[]) => any, timeout?: number) => (...args: any[]) => void;
    refreshChatBackupsBrowser: () => void;
    getSelectChatPresentation: () => HistoryPanelPresentation | null | undefined;
    notifyError: (message: string) => void;
}

export function createPastChatsPresenter(ports: PastChatsPresenterPorts) {
    const {
        getCurrentChatDetails,
        getSelectChatListBridge,
        debounce,
        refreshChatBackupsBrowser,
        getSelectChatPresentation,
        notifyError,
    } = ports;

    let selectChatSearchCommand: (searchQuery?: string) => void = noop;

    async function displayHistoryCompat(
        searchQuery: string,
        currentChat: string,
        avatarImg: HTMLImageElement | string | null | undefined,
        highlightNames?: string[],
    ): Promise<void> {
        let bridge;
        try {
            bridge = getSelectChatListBridge();
        } catch (error) {
            console.error('Error loading chats:', error);
            notifyError('Could not load chat data. Try reloading the page.');
            return;
        }

        const controller = bridge.controller;
        const query = String(searchQuery ?? '');
        if (!await controller.displayChats(query, highlightNames, { rawQuery: searchQuery })) {
            const snapshot = controller.getSnapshot();
            if (snapshot.open && snapshot.error && snapshot.searchQuery === query) {
                console.error('Error loading chats:', snapshot.error);
                notifyError('Could not load chat data. Try reloading the page.');
            }
            return;
        }
        const avatarSource = typeof HTMLImageElement !== 'undefined' && avatarImg instanceof HTMLImageElement
            ? avatarImg.src
            : toSafeString(avatarImg ?? '');
        bridge.setListState({ currentChat: String(currentChat ?? ''), avatarImg: avatarSource });
    }

    async function displayPastChats(hightlightNames: string[] = []): Promise<unknown> {
        const chatDetails = getCurrentChatDetails();
        const bridge = getSelectChatListBridge();
        const controller = bridge.controller;
        bridge.setListState({
            currentChat: String(chatDetails?.sessionName ?? ''),
            avatarImg: String(chatDetails?.avatarImgURL ?? ''),
            characterName: String(chatDetails?.characterName ?? ''),
        });
        controller.setSearchQuery('');
        const showHistory = async (searchQuery: string, highlightNames: string[]) => {
            if (!await controller.displayChats(String(searchQuery ?? ''), highlightNames)) {
                const snapshot = controller.getSnapshot();
                if (snapshot.open && snapshot.error && snapshot.searchQuery === searchQuery) {
                    console.error('Error loading chats:', snapshot.error);
                    notifyError('Could not load chat data. Try reloading the page.');
                }
                return false;
            }
            return true;
        };
        const debouncedDisplay = debounce((searchQuery: string) => {
            if (controller.getSnapshot().open) void showHistory(searchQuery, []);
        });
        selectChatSearchCommand = (searchQuery?: string) => {
            controller.setSearchQuery(String(searchQuery ?? ''));
            debouncedDisplay(String(searchQuery ?? ''));
        };
        const rendered = await showHistory('', hightlightNames);
        refreshChatBackupsBrowser();
        const snapshot = controller.getSnapshot();
        if (!rendered || !snapshot.open) return null;
        const presentation = getSelectChatPresentation();
        if (!presentation) return null;
        presentation.focusSearch();
        return controller.getRenderedSelection();
    }

    return { displayHistoryCompat, displayPastChats, getSelectChatSearchCommand: () => selectChatSearchCommand };
}
