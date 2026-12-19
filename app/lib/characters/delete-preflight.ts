export interface DeleteCharacterClosePreflightDependencies {
    isGenerationInProgress: () => boolean;
    onGenerationBlocked?: () => void;
    waitForPendingChatSave: () => Promise<void> | void;
    clearCurrentChat: () => Promise<void> | void;
    resetSelectionState: () => void;
    selectCharactersView?: () => void;
    emitChatChanged?: () => Promise<void> | void;
}

/**
 * Performs the delete-only chat close preflight.
 * It preserves the save/generation safety gates and low-level cleanup,
 * but intentionally skips the heavier chat transition work before the
 * delete request.
 */
export async function runDeleteCharacterClosePreflight({
    isGenerationInProgress,
    onGenerationBlocked,
    waitForPendingChatSave,
    clearCurrentChat,
    resetSelectionState,
    selectCharactersView,
    emitChatChanged,
}: DeleteCharacterClosePreflightDependencies): Promise<boolean> {
    if (isGenerationInProgress()) {
        onGenerationBlocked?.();
        return false;
    }

    await waitForPendingChatSave();
    await clearCurrentChat();
    resetSelectionState();
    selectCharactersView?.();
    await emitChatChanged?.();
    return true;
}
