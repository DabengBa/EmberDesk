export const MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX = 12;

export interface MainChatScrollSnapshot {
    chatId: string;
    anchorMessageId: string;
    anchorViewportOffset: number;
    scrollOffset: number;
    measurements: unknown[];
    firstRenderedMessageId: string;
    lastRenderedMessageId: string;
    visibleMessageCount: number;
    wasNearBottom: boolean;
}

export interface MainChatScrollRestoreSnapshot {
    anchorMessageId: string;
    anchorViewportOffset: number;
    scrollTop: number;
    wasNearBottom: boolean;
}

export interface MainChatScrollWindowOptions {
    getCurrentChatId?: () => string | null | undefined;
    isReactPanelEnabled?: () => boolean;
    requestAnimationFrame?: (callback: FrameRequestCallback) => number;
    chatTruncation?: number;
    scrollRestoreThresholdPx?: number;
}

// Owns main-chat scroll snapshots, scroll restoration and the visible-window contract.
export function createMainChatScrollWindow({
    getCurrentChatId = () => null,
    isReactPanelEnabled = () => false,
    requestAnimationFrame: scheduleFrame = globalThis.requestAnimationFrame.bind(globalThis),
    chatTruncation = 12,
    scrollRestoreThresholdPx = MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX,
}: MainChatScrollWindowOptions = {}) {
    const snapshots = new Map<string, MainChatScrollSnapshot>();
    const mainChatVisibleStartIndices = new Map<string, number>();
    let pendingRestoreChatId: string | null = null;
    let scheduledRestoreChatId: string | null = null;

    const deleteMainChatMessageListScrollSnapshot = (chatId: unknown): void => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        if (id) snapshots.delete(id);
    };
    const queueMainChatMessageListScrollRestore = (chatId: unknown): void => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        if (!isReactPanelEnabled() || !id) {
            pendingRestoreChatId = null;
            return;
        }
        pendingRestoreChatId = snapshots.has(id) ? id : null;
    };
    const hasMainChatMessageListScrollRestore = (chatId: unknown = getCurrentChatId()): boolean => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        return id !== '' && pendingRestoreChatId === id && snapshots.has(id);
    };
    const getMainChatMessageListScrollRestoreSnapshot = (chatId: unknown = getCurrentChatId()): MainChatScrollRestoreSnapshot | null => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        if (!hasMainChatMessageListScrollRestore(id)) return null;
        const snapshot = snapshots.get(id);
        if (!snapshot || typeof snapshot !== 'object') return null;
        const anchorMessageId = typeof snapshot.anchorMessageId === 'string' ? snapshot.anchorMessageId.trim() : '';
        const anchorViewportOffset = Number(snapshot.anchorViewportOffset);
        const scrollTop = Number(snapshot.scrollOffset);
        if (!anchorMessageId || !Number.isFinite(anchorViewportOffset) || !Number.isFinite(scrollTop)) return null;
        return { anchorMessageId, anchorViewportOffset, scrollTop: Math.max(scrollTop, 0), wasNearBottom: snapshot.wasNearBottom === true };
    };
    const isChatContainer = (value: unknown): value is HTMLElement => typeof value === 'object'
        && value !== null
        && typeof (value as HTMLElement).querySelectorAll === 'function'
        && typeof (value as HTMLElement).getAttribute === 'function';
    const getMainChatRenderableMessageRows = (chatContainer: unknown): HTMLElement[] => {
        if (!isChatContainer(chatContainer)) return [];
        return Array.from(chatContainer.querySelectorAll<HTMLElement>('.mes[mesid]'))
            .filter(node => node.closest('#chat') === chatContainer);
    };
    const getMainChatDistanceFromEnd = (chatContainer: HTMLElement): number => Math.max(
        chatContainer.scrollHeight - (chatContainer.scrollTop + chatContainer.clientHeight), 0,
    );
    const scheduleMainChatMessageListScrollRestore = (chatId: unknown = getCurrentChatId(), chatContainerArg: unknown = null): void => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        const restore = getMainChatMessageListScrollRestoreSnapshot(id);
        if (!restore || scheduledRestoreChatId === id) return;
        scheduledRestoreChatId = id;
        let attempts = 0;
        const applyRestore = () => {
            if (getCurrentChatId() !== id || !hasMainChatMessageListScrollRestore(id)) {
                scheduledRestoreChatId = null;
                return;
            }
            const chatContainer = isChatContainer(chatContainerArg)
                ? chatContainerArg
                : (typeof document === 'undefined' ? null : document.getElementById('chat'));
            const messageRows = getMainChatRenderableMessageRows(chatContainer);
            const anchorRow = messageRows.find(row => row.getAttribute('mesid') === restore.anchorMessageId);
            if (!isChatContainer(chatContainer) || messageRows.length === 0) {
                attempts += 1;
                if (attempts < 8) { scheduleFrame(applyRestore); return; }
                scheduledRestoreChatId = null;
                return;
            }
            if (!chatContainer.hasAttribute('data-reply-viewport-following')) {
                if (anchorRow) {
                    const chatRect = chatContainer.getBoundingClientRect();
                    const anchorViewportOffset = anchorRow.getBoundingClientRect().top - chatRect.top;
                    chatContainer.scrollTop = Math.max(chatContainer.scrollTop + anchorViewportOffset - restore.anchorViewportOffset, 0);
                } else chatContainer.scrollTop = restore.scrollTop;
            }
            deleteMainChatMessageListScrollSnapshot(id);
            pendingRestoreChatId = null;
            scheduledRestoreChatId = null;
        };
        scheduleFrame(applyRestore);
    };
    const getMainChatVisibleAnchorRow = (chatContainer: HTMLElement, messageRows: HTMLElement[]): HTMLElement | null => {
        const chatRect = chatContainer.getBoundingClientRect();
        const firstVisibleRow = messageRows.find(node => {
            const rowRect = node.getBoundingClientRect();
            return rowRect.bottom > chatRect.top && rowRect.top < chatRect.bottom;
        });
        return firstVisibleRow ?? messageRows[0] ?? null;
    };
    const persistMainChatMessageListScrollSnapshotBeforeClear = (chatId: unknown = getCurrentChatId(), chatContainerArg: unknown = null): void => {
        if (!isReactPanelEnabled()) return;
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        const chatContainer = isChatContainer(chatContainerArg)
            ? chatContainerArg
            : (typeof document === 'undefined' ? null : document.getElementById('chat'));
        if (!id || !isChatContainer(chatContainer)) return;
        const messageRows = getMainChatRenderableMessageRows(chatContainer);
        if (messageRows.length === 0) return;
        const anchorRow = getMainChatVisibleAnchorRow(chatContainer, messageRows);
        const anchorMessageId = anchorRow?.getAttribute('mesid') ?? '';
        const scrollOffset = chatContainer.scrollTop;
        if (!anchorRow || !anchorMessageId || !Number.isFinite(scrollOffset)) return;
        const chatRect = chatContainer.getBoundingClientRect();
        const anchorViewportOffset = anchorRow.getBoundingClientRect().top - chatRect.top;
        snapshots.set(id, {
            chatId: id, anchorMessageId, anchorViewportOffset, scrollOffset, measurements: [],
            firstRenderedMessageId: messageRows[0]?.getAttribute('mesid') ?? '',
            lastRenderedMessageId: messageRows.at(-1)?.getAttribute('mesid') ?? '',
            visibleMessageCount: messageRows.length,
            wasNearBottom: getMainChatDistanceFromEnd(chatContainer) <= scrollRestoreThresholdPx,
        });
    };
    const getMainChatReactVisibleWindow = (projectedChat: unknown): { visibleMessageIds: string[]; showMoreVisible: boolean } => {
        const totalMessageCount = Array.isArray(projectedChat) ? projectedChat.length : 0;
        if (totalMessageCount === 0) return { visibleMessageIds: [], showMoreVisible: false };
        const defaultStartIndex = Math.max(totalMessageCount - chatTruncation, 0);
        const currentId = getCurrentChatId();
        const savedStartIndex = typeof currentId === 'string' ? mainChatVisibleStartIndices.get(currentId) : undefined;
        const requestedStartIndex = typeof savedStartIndex === 'number' && Number.isInteger(savedStartIndex)
            ? savedStartIndex
            : defaultStartIndex;
        const startIndex = Math.min(Math.max(requestedStartIndex, 0), totalMessageCount);
        return {
            visibleMessageIds: Array.from({ length: totalMessageCount - startIndex }, (_value, offset) => String(startIndex + offset)),
            showMoreVisible: startIndex > 0,
        };
    };
    return {
        getMainChatMessageListScrollSnapshotStore: () => snapshots,
        mainChatVisibleStartIndices, deleteMainChatMessageListScrollSnapshot,
        queueMainChatMessageListScrollRestore, hasMainChatMessageListScrollRestore,
        getMainChatMessageListScrollRestoreSnapshot, getMainChatRenderableMessageRows,
        getMainChatDistanceFromEnd, scheduleMainChatMessageListScrollRestore,
        getMainChatVisibleAnchorRow, persistMainChatMessageListScrollSnapshotBeforeClear,
        getMainChatReactVisibleWindow,
    };
}
