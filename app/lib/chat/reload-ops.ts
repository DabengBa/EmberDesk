export interface ReloadOperationsPorts {
    preserveNeutralChat: () => void;
    clearChat: (options?: { clearData?: boolean }) => Promise<unknown>;
    getChat: () => Promise<unknown>;
    resetChatState: () => void;
    restoreNeutralChat: () => void;
    getCharacters: () => Promise<unknown>;
    printMessages: () => Promise<unknown>;
    emitEvent: (eventType: string, ...args: unknown[]) => Promise<unknown>;
    getCurrentChatId: () => string | null | undefined;
    eventTypes: { CHAT_CHANGED: string };
    state: { this_chid?: number | string };
}

export function createReloadOperations(ports: ReloadOperationsPorts) {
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

    async function reloadCurrentChatUnsafe(): Promise<void> {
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

export interface ChatSaveGuardPorts {
    getChatSaveTimeout: () => ReturnType<typeof setTimeout> | null | undefined;
    setChatSaveTimeout: (handle: ReturnType<typeof setTimeout> | null) => void;
    clearTimeout?: (handle: ReturnType<typeof setTimeout>) => void;
}

export function createChatSaveGuard(ports: ChatSaveGuardPorts) {
    const { getChatSaveTimeout, setChatSaveTimeout, clearTimeout: clear = clearTimeout } = ports;

    function cancelDebouncedChatSave(): void {
        const timeout = getChatSaveTimeout();
        if (timeout) {
            clear(timeout);
            setChatSaveTimeout(null);
        }
    }

    return { cancelDebouncedChatSave };
}
