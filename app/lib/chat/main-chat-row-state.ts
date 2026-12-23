export interface MainChatMessageUiState {
    recoveryStatus?: string | null;
    recoveryStage?: 'primary' | 'fallback' | null;
    regenerationStatus?: string | null;
    replyRetryAvailable?: boolean;
    failureNoticeVisible?: boolean;
    actionsExpanded?: boolean;
    editing?: boolean;
    editText?: string;
    reasoningOpen?: boolean;
    reasoningEditing?: boolean;
    reasoningEditText?: string;
    lastInContext?: boolean;
    [key: string]: unknown;
}

function hasVisibleState(state: MainChatMessageUiState): boolean {
    return Boolean(state.recoveryStatus
        || state.failureNoticeVisible
        || state.actionsExpanded
        || state.editing
        || typeof state.reasoningOpen === 'boolean'
        || state.reasoningEditing
        || state.lastInContext);
}

function putState(states: Map<string, MainChatMessageUiState>, key: string, next: MainChatMessageUiState): void {
    if (hasVisibleState(next)) {
        states.set(key, next);
    } else {
        states.delete(key);
    }
}

// Owns the existing main-chat row UI state and its refresh notifications.
export function createMainChatRowState(scheduleMainChatMessageListPanelRefresh: () => void) {
    const mainChatMessageUiState = new Map<string, MainChatMessageUiState>();

    function getMainChatMessageUiStateById(): Record<string, MainChatMessageUiState> {
        return Object.fromEntries(
            Array.from(mainChatMessageUiState.entries(), ([messageId, state]) => [
                messageId,
                { ...state },
            ]),
        );
    }

    function setMainChatMessageUiState(messageId: number | string, patch: MainChatMessageUiState | null | undefined): void {
        const normalizedMessageId = Number(messageId);
        if (!Number.isInteger(normalizedMessageId) || normalizedMessageId < 0 || !patch || typeof patch !== 'object') {
            return;
        }

        const key = String(normalizedMessageId);
        const current = mainChatMessageUiState.get(key) ?? {};
        const next = { ...current, ...patch };
        putState(mainChatMessageUiState, key, next);
        scheduleMainChatMessageListPanelRefresh();
    }

    function setMainChatMessageUiFlag(flag: string, enabled: boolean, messageId: number | string | null = null): void {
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
            putState(mainChatMessageUiState, key, next);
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

    function clearMainChatMessageUiState(messageId: number | string): void {
        const key = String(Number(messageId));
        if (mainChatMessageUiState.delete(key)) {
            scheduleMainChatMessageListPanelRefresh();
        }
    }

    function setMainChatMessageActionsExpanded(messageId: number | string | null, expanded: boolean): void {
        if (expanded && messageId !== null) {
            setMainChatMessageUiFlag('actionsExpanded', false);
            setMainChatMessageUiState(messageId, { actionsExpanded: true });
            return;
        }

        setMainChatMessageUiFlag('actionsExpanded', false);
    }

    return { mainChatMessageUiState, getMainChatMessageUiStateById, setMainChatMessageUiState, setMainChatMessageUiFlag, clearMainChatMessageUiState, setMainChatMessageActionsExpanded };
}
