export function createReloadOperations(ports) {
    const {
        preserveNeutralChat,
        clearChat,
        getChat,
        resetChatState,
        restoreNeutralChat,
        getCharacters,
        printMessages,
        emitEvent,
        getCurrentChatId,
        eventTypes,
        state,
    } = ports;

    async function reloadCurrentChatUnsafe() {
        preserveNeutralChat();
        await clearChat({ clearData: true });

        if (state.this_chid !== undefined) {
            await getChat();
        } else {
            resetChatState();
            restoreNeutralChat();
            await getCharacters();
            await printMessages();
            await emitEvent(eventTypes.CHAT_CHANGED, getCurrentChatId());
        }
    }

    return { reloadCurrentChatUnsafe };
}

export function createChatSaveGuard(ports) {
    const { getChatSaveTimeout, setChatSaveTimeout, clearTimeout: clear = clearTimeout } = ports;

    function cancelDebouncedChatSave() {
        const timeout = getChatSaveTimeout();
        if (timeout) {
            console.debug('Debounced chat save cancelled');
            clear(timeout);
            setChatSaveTimeout(null);
        }
    }

    return { cancelDebouncedChatSave };
}
