// Owns the existing main-chat row UI state and its refresh notifications.
export function createMainChatRowState(scheduleMainChatMessageListPanelRefresh) {
    const mainChatMessageUiState = new Map();

    function getMainChatMessageUiStateById() {
        return Object.fromEntries(
            Array.from(mainChatMessageUiState.entries(), ([messageId, state]) => [
                messageId,
                { ...state },
            ]),
        );
    }

    function setMainChatMessageUiState(messageId, patch) {
        const normalizedMessageId = Number(messageId);
        if (!Number.isInteger(normalizedMessageId) || normalizedMessageId < 0 || !patch || typeof patch !== 'object') {
            return;
        }

        const key = String(normalizedMessageId);
        const current = mainChatMessageUiState.get(key) ?? {};
        const next = { ...current, ...patch };
        const hasVisibleState = next.recoveryStatus
            || next.failureNoticeVisible
            || next.actionsExpanded
            || next.editing
            || typeof next.reasoningOpen === 'boolean'
            || next.reasoningEditing
            || next.lastInContext;
        if (!hasVisibleState) {
            mainChatMessageUiState.delete(key);
        } else {
            mainChatMessageUiState.set(key, next);
        }
        scheduleMainChatMessageListPanelRefresh();
    }

    function setMainChatMessageUiFlag(flag, enabled, messageId = null) {
        const normalizedMessageId = messageId === null || messageId === undefined
            ? null
            : Number(messageId);
        let changed = false;

        for (const [key, state] of mainChatMessageUiState.entries()) {
            if (normalizedMessageId !== null && key !== String(normalizedMessageId)) {
                continue;
            }

            if (enabled) {
                if (state[flag] === true) {
                    continue;
                }
                mainChatMessageUiState.set(key, { ...state, [flag]: true });
                changed = true;
                continue;
            }

            if (state[flag] !== true) {
                continue;
            }
            const next = { ...state };
            delete next[flag];
            const hasVisibleState = next.recoveryStatus
                || next.failureNoticeVisible
                || next.actionsExpanded
                || next.editing
                || typeof next.reasoningOpen === 'boolean'
                || next.reasoningEditing
                || next.lastInContext;
            if (hasVisibleState) {
                mainChatMessageUiState.set(key, next);
            } else {
                mainChatMessageUiState.delete(key);
            }
            changed = true;
        }

        if (enabled && normalizedMessageId !== null) {
            const key = String(normalizedMessageId);
            const state = mainChatMessageUiState.get(key);
            if (!state || state[flag] !== true) {
                mainChatMessageUiState.set(key, { ...state, [flag]: true });
                changed = true;
            }
        }

        if (changed) {
            scheduleMainChatMessageListPanelRefresh();
        }
    }

    function clearMainChatMessageUiState(messageId) {
        const key = String(Number(messageId));
        if (mainChatMessageUiState.delete(key)) {
            scheduleMainChatMessageListPanelRefresh();
        }
    }

    function setMainChatMessageActionsExpanded(messageId, expanded) {
        if (expanded) {
            setMainChatMessageUiFlag('actionsExpanded', false);
            setMainChatMessageUiState(messageId, { actionsExpanded: true });
            return;
        }

        setMainChatMessageUiFlag('actionsExpanded', false);
    }

    return { mainChatMessageUiState, getMainChatMessageUiStateById, setMainChatMessageUiState, setMainChatMessageUiFlag, clearMainChatMessageUiState, setMainChatMessageActionsExpanded };
}
