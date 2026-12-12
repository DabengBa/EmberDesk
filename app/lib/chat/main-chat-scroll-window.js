export const MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX = 12;

// Owns main-chat scroll snapshots, scroll restoration and the visible-window contract.
export function createMainChatScrollWindow({
    getCurrentChatId,
    isReactPanelEnabled,
    requestAnimationFrame: scheduleFrame = globalThis.requestAnimationFrame.bind(globalThis),
    chatTruncation = 12,
    scrollRestoreThresholdPx = MAIN_CHAT_SCROLL_RESTORE_THRESHOLD_PX,
} = {}) {
    const snapshots = new Map();
    const mainChatVisibleStartIndices = new Map();
    let pendingRestoreChatId = null;
    let scheduledRestoreChatId = null;

    const deleteMainChatMessageListScrollSnapshot = chatId => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        if (id) snapshots.delete(id);
    };
    const queueMainChatMessageListScrollRestore = chatId => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        if (!isReactPanelEnabled() || !id) {
            pendingRestoreChatId = null;
            return;
        }
        pendingRestoreChatId = snapshots.has(id) ? id : null;
    };
    const hasMainChatMessageListScrollRestore = (chatId = getCurrentChatId()) => {
        const id = typeof chatId === 'string' ? chatId.trim() : '';
        return id !== '' && pendingRestoreChatId === id && snapshots.has(id);
    };
    const getMainChatMessageListScrollRestoreSnapshot = (chatId = getCurrentChatId()) => {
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
    const isChatContainer = value => typeof value === 'object'
        && value !== null
        && typeof value.querySelectorAll === 'function'
        && typeof value.getAttribute === 'function';
    const getMainChatRenderableMessageRows = chatContainer => {
        if (!isChatContainer(chatContainer)) return [];
        return Array.from(chatContainer.querySelectorAll('.mes[mesid]'))
            .filter(node => node.closest('#chat') === chatContainer);
    };
    const getMainChatDistanceFromEnd = chatContainer => Math.max(
        chatContainer.scrollHeight - (chatContainer.scrollTop + chatContainer.clientHeight), 0,
    );
    const scheduleMainChatMessageListScrollRestore = (chatId = getCurrentChatId(), chatContainerArg = null) => {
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
    const getMainChatVisibleAnchorRow = (chatContainer, messageRows) => {
        const chatRect = chatContainer.getBoundingClientRect();
        const firstVisibleRow = messageRows.find(node => {
            const rowRect = node.getBoundingClientRect();
            return rowRect.bottom > chatRect.top && rowRect.top < chatRect.bottom;
        });
        return firstVisibleRow ?? messageRows[0] ?? null;
    };
    const persistMainChatMessageListScrollSnapshotBeforeClear = (chatId = getCurrentChatId(), chatContainerArg = null) => {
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
        if (!anchorMessageId || !Number.isFinite(scrollOffset)) return;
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
    const getMainChatReactVisibleWindow = projectedChat => {
        const totalMessageCount = Array.isArray(projectedChat) ? projectedChat.length : 0;
        if (totalMessageCount === 0) return { visibleMessageIds: [], showMoreVisible: false };
        const defaultStartIndex = Math.max(totalMessageCount - chatTruncation, 0);
        const savedStartIndex = mainChatVisibleStartIndices.get(getCurrentChatId());
        const requestedStartIndex = Number.isInteger(savedStartIndex) ? savedStartIndex : defaultStartIndex;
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
