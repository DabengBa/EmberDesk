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

export function createPastChatsPresenter(ports) {
    const {
        getCurrentChatDetails,
        loadWorkspacePanelsModule,
        getSelectChatListBridge,
        renderSelectChatList,
        debounce,
        addChatBackupsBrowser,
        focusSelectChatSearch,
    } = ports;

    let selectChatSearchCommand = () => {};

    async function displayPastChats(hightlightNames = []) {
        const chatDetails = getCurrentChatDetails();
        const currentChat = chatDetails.sessionName;

        const avatarImg = chatDetails.avatarImgURL;
        const module = await loadWorkspacePanelsModule();
        const controller = getSelectChatListBridge(module).controller;
        controller.setSearchQuery('');
        const initial = controller.getSnapshot();
        const listState = { searchQuery: initial.searchQuery, currentChat: String(currentChat ?? ''), avatarImg: String(avatarImg ?? ''), items: initial.items };
        const mounted = await renderSelectChatList(listState, initial);
        const showHistory = async (searchQuery, highlightNames) => {
            if (!await controller.displayChats(String(searchQuery ?? ''), highlightNames)) {
                const snapshot = controller.getSnapshot();
                if (snapshot.open && snapshot.error && snapshot.searchQuery === searchQuery) {
                    console.error('Error loading chats:', snapshot.error);
                    toastr.error('Could not load chat data. Try reloading the page.');
                }
                return;
            }
        };
        const debouncedDisplay = debounce((searchQuery) => {
            if (controller.getSnapshot().open) void showHistory(searchQuery, []);
        });
        selectChatSearchCommand = searchQuery => {
            controller.setSearchQuery(String(searchQuery ?? ''));
            debouncedDisplay(String(searchQuery ?? ''));
        };
        await showHistory('', hightlightNames);


        addChatBackupsBrowser();
        const snapshot = controller.getSnapshot();
        if (!mounted || !snapshot.open || !await renderSelectChatList(listState, snapshot)) return null;
        focusSelectChatSearch(module);
        return controller.getRenderedSelection();
    }

    return { displayPastChats, getSelectChatSearchCommand: () => selectChatSearchCommand };
}
