import noop from 'lodash/noop.js';
import { IGNORE_SYMBOL } from '../../../public/scripts/constants.js';
import { createHistoryPanelController } from '../history-panel-service';

let historyPanelRuntime;

export function installHistoryPanelRuntime(ports, { restoreChatBackup, recovery }) {
    const runtime = createHistoryPanelRuntime(ports);
    historyPanelRuntime = {
        ...runtime,
        props: { ...runtime.props, backupCommands: { restoreChatBackup }, recovery },
    };
}

export function getHistoryPanelRuntime() {
    if (!historyPanelRuntime) throw new Error('History panel runtime is not installed.');
    return historyPanelRuntime;
}

export function getWorkspaceHistoryProps() {
    return getHistoryPanelRuntime().props;
}

export function createHistoryPanelRuntime({ load, command, save, search, highlight, afterClose }) {
    let presentation = null;
    const controller = createHistoryPanelController({
        load,
        focusSearch: () => presentation?.focusSearch(),
        restoreFocus: () => presentation?.close(),
        openChat: fileName => command('openChat', fileName, false),
        renameChat: fileName => command('renameChat', fileName),
        deleteChat: fileName => command('deleteChat', fileName),
        saveChat: save,
        exportChat: (fileName, format) => command('exportChat', fileName, format, true),
    });
    const listState = { currentChat: '', avatarImg: '', characterName: '' };
    return {
        controller,
        listState,
        setListState(value) { Object.assign(listState, value); },
        presentation: () => presentation,
        props: {
            controller,
            listState,
            listBridge: {
                clearSearch() { search(''); presentation?.focusSearch(); },
                highlightRow: highlight,
                openChat: fileName => controller.openChat(fileName),
                renameChat: fileName => controller.renameChat(fileName),
                exportChat: (fileName, format) => controller.exportChat(fileName, format),
                deleteChat: fileName => controller.deleteChat(fileName),
            },
            onSearch: search,
            onClose: () => command('close'),
            onNewChat: () => command('newChat'),
            onImportFile: input => command('importFiles', input),
            registerPresentation: value => { presentation = value; },
            onClosed() {
                afterClose();
                controller.endSession();
            },
        },
    };
}


export function formatMessageHistoryItem(chatItem, narratorType) {
    if (chatItem.extra?.[IGNORE_SYMBOL]) return '';
    return chatItem?.name && chatItem?.extra?.type !== narratorType
        ? `${chatItem.name}: ${chatItem.mes}\n`
        : `${chatItem.mes}\n`;
}

export function createHistoryOperations(ports) {
    const {
        getCharacterState,
        getRequestHeaders,
        getThumbnailUrl,
    } = ports;

    /**
     * The group argument remains for extension compatibility, but retired group
     * callers must not issue requests to the retired endpoint.
     */
    async function getChatsFromFiles(data, isGroupChat, characterId) {
        if (isGroupChat) {
            return {};
        }

        const { characters } = getCharacterState();
        const chatDict = {};
        const chatList = Object.values(data).sort((a, b) => a.file_name.localeCompare(b.file_name)).reverse();
        await Promise.all(chatList.map(async ({ file_name }) => {
            try {
                const chatResponse = await fetch('/api/chats/get', {
                    method: 'POST',
                    headers: getRequestHeaders(),
                    body: JSON.stringify({
                        ch_name: characters[characterId].name,
                        file_name: file_name.replace('.jsonl', ''),
                        avatar_url: characters[characterId].avatar,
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

    function getCurrentChatDetails() {
        const { characters, thisChid } = getCharacterState();
        if (!characters[thisChid]) {
            return { sessionName: '', group: null, characterName: '', avatarImgURL: '' };
        }

        return {
            sessionName: characters[thisChid].chat,
            group: null,
            characterName: characters[thisChid].name,
            avatarImgURL: getThumbnailUrl('avatar', characters[thisChid].avatar),
        };
    }

    return { getChatsFromFiles, getCurrentChatDetails };
}

export function createHistoryRecoveryOperations(ports) {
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

    async function list() {
        const account = getAccount();
        const drafts = getDrafts();
        const entries = drafts ? await drafts.list(account) : [];
        if (account !== getAccount()) throw new Error('Account changed');
        return entries;
    }

    async function listPendingDeletes() {
        const account = getAccount();
        const conditionalDelete = getConditionalDelete();
        const entries = conditionalDelete ? await conditionalDelete.listPending(account) : [];
        if (account !== getAccount()) throw new Error('Account changed');
        return entries.map(identity => ({ ...identity, account }));
    }

    async function retryDelete(item) {
        const account = getAccount();
        if (item.account !== account) throw new Error('Account changed');
        const current = getSelectedIdentity();
        if (current?.avatar === item.avatar && current?.chat === item.chat) await delChat(`${item.chat}.jsonl`);
        else await deleteHistoryChatConditional({ avatar: item.avatar, chat: item.chat });
        if (account !== getAccount()) throw new Error('Account changed');
    }

    function restoreDraftFile(draft) {
        const account = getAccount();
        return restoreDraftPort(draft, account, request => fetchJson('/api/chats/save', {
            method: 'POST', headers: getRequestHeaders(), body: JSON.stringify(request),
        }));
    }

    function exportDraft(draft) {
        writeDraftDownload(`chat-recovery-${draft.id}.json`, JSON.stringify(draft, null, 2));
    }

    return { list, listPendingDeletes, retryDelete, restoreDraft: restoreDraftFile, exportDraft };
}

export function createPastChatsPresenter(ports) {
    const {
        getCurrentChatDetails,
        getSelectChatListBridge,
        debounce,
        refreshChatBackupsBrowser,
        getSelectChatPresentation,
        notifyError,
    } = ports;

    let selectChatSearchCommand = noop;

    async function displayHistoryCompat(searchQuery, currentChat, avatarImg, highlightNames) {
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
        const avatarSource = avatarImg instanceof HTMLImageElement ? avatarImg.src : String(avatarImg ?? '');
        bridge.setListState({ currentChat: String(currentChat ?? ''), avatarImg: avatarSource });
    }

    async function displayPastChats(hightlightNames = []) {
        const chatDetails = getCurrentChatDetails();
        const bridge = getSelectChatListBridge();
        const controller = bridge.controller;
        bridge.setListState({
            currentChat: String(chatDetails?.sessionName ?? ''),
            avatarImg: String(chatDetails?.avatarImgURL ?? ''),
            characterName: String(chatDetails?.characterName ?? ''),
        });
        controller.setSearchQuery('');
        const showHistory = async (searchQuery, highlightNames) => {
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
        const debouncedDisplay = debounce((searchQuery) => {
            if (controller.getSnapshot().open) void showHistory(searchQuery, []);
        });
        selectChatSearchCommand = searchQuery => {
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
